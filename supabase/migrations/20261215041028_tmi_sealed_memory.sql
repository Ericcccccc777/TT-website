-- Email recovery pilot. Additive, no bulk enrolment or rewrite of legacy summaries.
-- Run in one transaction. Requires Supabase Vault. No existing account RPC is replaced.
set local lock_timeout='3s';
set local statement_timeout='60s';
create table private.tmi_memory_accounts (
    owner_id uuid primary key references private.tmi_accounts(owner_id) on delete cascade,
    epoch bigint not null default 1 check (epoch>0),
    auto_start boolean not null default true,
    secret_id uuid unique,
    verifier text not null default '',
    check ((secret_id is null and verifier='') or
           (secret_id is not null and verifier ~ '^[a-f0-9]{64}$' and auto_start))
);
create table private.tmi_memory_devices (
    device_id uuid primary key references private.tmi_devices(id) on delete cascade,
    owner_id uuid not null references private.tmi_memory_accounts(owner_id) on delete cascade,
    serial bigint not null check (serial>0),
    session_id uuid,
    approved_at timestamptz,
    check ((session_id is null)=(approved_at is null))
);
create index tmi_memory_members on private.tmi_memory_devices(owner_id);
create table private.tmi_memory_boxes (
    owner_id uuid primary key references private.tmi_memory_accounts(owner_id) on delete cascade,
    revision bigint not null check (revision between 1 and 9007199254740991),
    legacy boolean not null default false check (not legacy or revision=1),
    changed_at timestamptz not null default clock_timestamp(),
    ciphertext text not null check (octet_length(ciphertext) between 40 and 4194304)
);
alter table private.tmi_memory_accounts enable row level security;
alter table private.tmi_memory_devices enable row level security;
alter table private.tmi_memory_boxes enable row level security;
revoke all on private.tmi_memory_accounts,private.tmi_memory_devices,private.tmi_memory_boxes
    from public,anon,authenticated,service_role;

-- No key material in account snapshots, notifications, logs or migration history.
create function private.tmi_memory_retire_key() returns trigger
language plpgsql security definer set search_path='' as $$
begin
    if old.secret_id is not null and (tg_op='DELETE' or new.secret_id is distinct from old.secret_id) then
        delete from vault.secrets where id=old.secret_id;
    end if;
    return null;
end $$;
revoke all on function private.tmi_memory_retire_key() from public,anon,authenticated,service_role;
create trigger tmi_memory_retire_key after delete or update of secret_id on private.tmi_memory_accounts
    for each row execute function private.tmi_memory_retire_key();

create function private.tmi_memory_leave() returns trigger
language plpgsql security definer set search_path='' as $$
begin
    update private.tmi_memory_devices set session_id=null,approved_at=null,serial=serial+1
        where device_id=old.id;
    return null;
end $$;
revoke all on function private.tmi_memory_leave() from public,anon,authenticated,service_role;
create trigger tmi_memory_leave after update of active,uid,owner_id on private.tmi_devices for each row
    when (old.active is distinct from new.active or old.uid is distinct from new.uid
          or old.owner_id is distinct from new.owner_id) execute function private.tmi_memory_leave();

-- Header is separate from the normal wallet and device snapshot. Clients cannot choose an owner.
create function private.tmi_memory_header(o uuid, d uuid, sid uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
    select jsonb_build_object('version',3,'account',a.public_id,'device',d,
        'epoch',m.epoch,'tag',m.verifier,'auto',m.auto_start,
        'revision',coalesce(b.revision,0),'serial',coalesce(g.serial,0),'legacy',coalesce(b.legacy,false),
        'saved_at',coalesce(floor(extract(epoch from b.changed_at))::bigint,0),
        'enabled',coalesce(g.session_id=sid,false),
        'has_members',exists(select 1 from private.tmi_memory_devices x
            join private.tmi_devices dev on dev.id=x.device_id and dev.owner_id=x.owner_id and dev.active
            join auth.sessions s on s.id=x.session_id and s.user_id=dev.uid where x.owner_id=o))
    from private.tmi_memory_accounts m join private.tmi_accounts a using(owner_id)
    left join private.tmi_memory_boxes b using(owner_id)
    left join private.tmi_memory_devices g on g.owner_id=o and g.device_id=d
    where m.owner_id=o;
$$;
revoke all on function private.tmi_memory_header(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function private.tmi_memory_sync(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
    o uuid:=private.tmi_member(); sid uuid:=(auth.jwt()->>'session_id')::uuid;
    d uuid; h jsonb; value text; raw_key text; key_id uuid; marker text; rev bigint; member boolean;
    prior jsonb;
begin
    if action is null or action not in ('status','join','get','put','withdraw','wipe')
       or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>4195328 then
        raise exception 'invalid_snapshot';
    end if;
    if action='status' then
        if payload<>'{}'::jsonb then raise exception 'invalid_snapshot'; end if;
        select id into strict d from private.tmi_devices where owner_id=o and active and uid=auth.uid();
        return coalesce(private.tmi_memory_header(o,d,sid),'{}'::jsonb);
    end if;
    perform 1 from private.tmi_accounts where owner_id=o for update;
    select id into d from private.tmi_devices where owner_id=o and active and uid=auth.uid() for update;
    if d is null then raise exception 'device_removed'; end if;
    select secret_id into key_id from private.tmi_memory_accounts where owner_id=o for update;
    if not found then raise exception 'memory_changed'; end if;
    h:=private.tmi_memory_header(o,d,sid);
    rev:=(h->>'revision')::bigint;
    member:=(h->>'enabled')::boolean;
    if payload-array['box','proof']::text[] is distinct from jsonb_build_object(
        'version',3,'account',h->'account','device',d,'epoch',h->'epoch','serial',h->'serial',
        'tag',h->'tag','rev',rev) then raise exception 'memory_changed'; end if;
    if action<>'put' and payload ?| array['box','proof'] then raise exception 'invalid_snapshot'; end if;

    if action='join' then
        if member then raise exception 'memory_changed'; end if;
        if key_id is null then
            if rev<>0 then raise exception 'memory_changed'; end if;
            raw_key:=encode(extensions.gen_random_bytes(32),'hex');
            marker:=encode(extensions.digest(extensions.digest(convert_to('TMI/write/v3/','UTF8')||
                      decode(raw_key,'hex'),'sha256'),'sha256'),'hex');
            key_id:=vault.create_secret(raw_key);
            update private.tmi_memory_accounts set secret_id=key_id,verifier=marker,auto_start=true where owner_id=o;
        end if;
        insert into private.tmi_memory_devices as m(device_id,owner_id,session_id,serial,approved_at)
            values(d,o,sid,1,clock_timestamp())
            on conflict(device_id) do update set owner_id=o,session_id=sid,serial=m.serial+1,approved_at=clock_timestamp();
    elsif action='wipe' then
        if key_id is null or (not member and (h->>'has_members')::boolean) then raise exception 'memory_changed'; end if;
        update private.tmi_memory_devices set session_id=null,approved_at=null,serial=serial+1 where owner_id=o;
        delete from private.tmi_memory_boxes where owner_id=o;
        update private.tmi_memory_accounts set secret_id=null,verifier='',epoch=epoch+1,auto_start=false where owner_id=o;
    elsif not member or key_id is null then
        raise exception 'memory_changed';
    elsif action='withdraw' then
        update private.tmi_memory_devices set session_id=null,approved_at=null,serial=serial+1 where device_id=d;
    elsif action='get' then
        perform set_config('response.headers','[{"Cache-Control":"no-store, private"}]',true);
        select decrypted_secret into strict raw_key from vault.decrypted_secrets where id=key_id;
        if raw_key is null or raw_key !~ '^[a-f0-9]{64}$' then raise exception 'memory_changed'; end if;
        -- Only the approved, already-hosted legacy snapshot has this format.
        -- Normal saves are always authenticated on the client and never decrypted here.
        if (h->>'legacy')::boolean then
            select extensions.pgp_sym_decrypt(decode(ciphertext,'base64'),raw_key)::jsonb into strict prior
                from private.tmi_memory_boxes where owner_id=o and legacy;
            if prior->'account' is distinct from h->'account' or prior->'epoch' is distinct from h->'epoch'
               or jsonb_typeof(prior->'roles') is distinct from 'array' then raise exception 'memory_changed'; end if;
            return jsonb_build_object('rev',rev,'key',raw_key,'legacy',prior->'roles');
        end if;
        return jsonb_build_object('rev',rev,'key',raw_key,'box',
            (select ciphertext from private.tmi_memory_boxes where owner_id=o));
    else
        value:=payload->>'box';
        if jsonb_typeof(payload->'box') is distinct from 'string' or octet_length(value) not between 40 and 4194304
           or length(value)%4<>0 or value !~ '^[a-zA-Z0-9+/]+={0,2}$'
           or jsonb_typeof(payload->'proof') is distinct from 'string'
           or payload->>'proof' !~ '^[a-f0-9]{64}$' then raise exception 'invalid_snapshot'; end if;
        if encode(extensions.digest(decode(payload->>'proof','hex'),'sha256'),'hex')<>h->>'tag' then
            raise exception 'memory_changed';
        end if;
        insert into private.tmi_memory_boxes(owner_id,revision,ciphertext) values(o,rev+1,value)
            on conflict(owner_id) do update set revision=excluded.revision,
                ciphertext=excluded.ciphertext,legacy=false,changed_at=clock_timestamp();
    end if;
    perform private.tmi_ping(x.uid) from private.tmi_devices x
        where x.owner_id=o and x.active and x.id<>d and x.uid is not null;
    return private.tmi_memory_header(o,d,sid);
end $$;
create function public.tmi_memory_sync(action text,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$select private.tmi_memory_sync($1,$2);$$;
revoke all on function private.tmi_memory_sync(text,jsonb),public.tmi_memory_sync(text,jsonb)
    from public,anon,authenticated,service_role;
grant execute on function private.tmi_memory_sync(text,jsonb),public.tmi_memory_sync(text,jsonb) to authenticated;

-- Recovery when *all* sign-in seats are on inaccessible machines. A failed
-- redemption rolls back tmi_live_email(). Spend that fresh OTP to show only
-- this owner's active seats. A replacement requires a second fresh OTP.
create function private.tmi_recovery_seats() returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=private.tmi_live_email(); seats integer;
begin
    select device_limit into seats from private.tmi_accounts where owner_id=who;
    if not exists(select 1 from private.tmi_memory_accounts where owner_id=who) or seats is null or (select count(*) from private.tmi_devices where owner_id=who and active)<seats then
        return '[]'::jsonb;
    end if;
    return (select jsonb_agg(jsonb_build_object('id',id,'name',label,'platform',platform,
            'serial',coalesce((select serial from private.tmi_memory_devices where device_id=d.id),0),'synced',floor(extract(epoch from last_sync))::bigint) order by last_sync,id)
        from private.tmi_devices d where owner_id=who and active);
end $$;
create function public.tmi_recovery_seats() returns jsonb
language sql security invoker set search_path='' as $$select private.tmi_recovery_seats();$$;
revoke all on function private.tmi_recovery_seats(), public.tmi_recovery_seats() from public,anon,authenticated,service_role;
grant execute on function private.tmi_recovery_seats(), public.tmi_recovery_seats() to authenticated;

-- Reuse the full original ticket, verified-email, ledger and identity checks.
-- A rejection rolls back retirement. If space opened meanwhile remove nobody.
create function private.tmi_recover_device(ticket text, installation_id uuid, device_name text, os_name text,
    total bigint, local_spent bigint, houses int[], gift_spending jsonb, initial_profile jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
    target jsonb:=initial_profile->'replace_seat';
    profile jsonb:=initial_profile-'replace_seat';
    who uuid:=auth.uid(); old_id uuid; seats integer;
begin
    if jsonb_typeof(target) is distinct from 'object'
       or not exists(select 1 from private.tmi_memory_accounts where owner_id=who) then
        raise exception 'device_limit';
    end if;
    begin
        return private.tmi_redeem(ticket,installation_id,device_name,os_name,total,local_spent,houses,gift_spending,profile);
    exception when raise_exception then
        if sqlerrm<>'device_limit' then raise; end if;
    end;
    select device_limit into strict seats from private.tmi_accounts where owner_id=who for update;
    if (select count(*) from private.tmi_devices where owner_id=who and active)>=seats then
        select id into old_id from private.tmi_devices d where owner_id=who and active
            and id::text=target->>'id' and to_jsonb(coalesce((select serial from private.tmi_memory_devices where device_id=d.id),0))=target->'serial' and label=target->>'name'
            and installation<>installation_id for update;
        if old_id is null then raise exception 'device_limit'; end if;
        delete from private.tmi_tickets t using private.tmi_devices d where d.id=old_id and d.uid=t.uid;
        update private.tmi_devices set active=false where id=old_id;
        update private.tmi_accounts set profile_device=null where owner_id=who and profile_device=old_id;
    end if;
    return private.tmi_redeem(ticket,installation_id,device_name,os_name,total,local_spent,houses,gift_spending,profile);
end $$;
create function public.tmi_recover_device(ticket text, installation_id uuid, device_name text, os_name text,
    total bigint, local_spent bigint, houses int[], gift_spending jsonb, initial_profile jsonb)
returns jsonb language sql security invoker set search_path='' as $$
    select private.tmi_recover_device($1,$2,$3,$4,$5,$6,$7,$8,$9);
$$;
revoke all on function private.tmi_recover_device(text,uuid,text,text,bigint,bigint,int[],jsonb,jsonb),
    public.tmi_recover_device(text,uuid,text,text,bigint,bigint,int[],jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.tmi_recover_device(text,uuid,text,text,bigint,bigint,int[],jsonb,jsonb),
    public.tmi_recover_device(text,uuid,text,text,bigint,bigint,int[],jsonb,jsonb) to authenticated;
