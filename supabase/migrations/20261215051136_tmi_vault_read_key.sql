-- Supabase Vault also exposes key_id. The old local variable shadowed that column,
-- so every granted device failed to read its own save. Keep grants and all checks intact.
set local lock_timeout='3s';
set local statement_timeout='30s';
create or replace function private.tmi_memory_sync(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
    o uuid:=private.tmi_member(); sid uuid:=(auth.jwt()->>'session_id')::uuid;
    d uuid; h jsonb; value text; raw_key text; v_secret_id uuid; marker text; rev bigint; member boolean;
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
    select secret_id into v_secret_id from private.tmi_memory_accounts where owner_id=o for update;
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
        if v_secret_id is null then
            if rev<>0 then raise exception 'memory_changed'; end if;
            raw_key:=encode(extensions.gen_random_bytes(32),'hex');
            marker:=encode(extensions.digest(extensions.digest(convert_to('TMI/write/v3/','UTF8')||
                      decode(raw_key,'hex'),'sha256'),'sha256'),'hex');
            v_secret_id:=vault.create_secret(raw_key);
            update private.tmi_memory_accounts set secret_id=v_secret_id,verifier=marker,auto_start=true where owner_id=o;
        end if;
        insert into private.tmi_memory_devices as m(device_id,owner_id,session_id,serial,approved_at)
            values(d,o,sid,1,clock_timestamp())
            on conflict(device_id) do update set owner_id=o,session_id=sid,serial=m.serial+1,approved_at=clock_timestamp();
    elsif action='wipe' then
        if v_secret_id is null or (not member and (h->>'has_members')::boolean) then raise exception 'memory_changed'; end if;
        update private.tmi_memory_devices set session_id=null,approved_at=null,serial=serial+1 where owner_id=o;
        delete from private.tmi_memory_boxes where owner_id=o;
        update private.tmi_memory_accounts set secret_id=null,verifier='',epoch=epoch+1,auto_start=false where owner_id=o;
    elsif not member or v_secret_id is null then
        raise exception 'memory_changed';
    elsif action='withdraw' then
        update private.tmi_memory_devices set session_id=null,approved_at=null,serial=serial+1 where device_id=d;
    elsif action='get' then
        perform set_config('response.headers','[{"Cache-Control":"no-store, private"}]',true);
        select vs.decrypted_secret into strict raw_key
            from vault.decrypted_secrets as vs where vs.id=v_secret_id;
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
