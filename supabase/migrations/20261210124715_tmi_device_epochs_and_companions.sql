-- TMI. Run transactionally after 0039. A logout frees an active seat only.
set local lock_timeout='3s';
select pg_advisory_xact_lock(hashtextextended('tmi/auth/device-ledger',0));

alter table private.tmi_accounts add column device_limit integer not null default 2
    check (device_limit between 2 and 32);
alter table private.tmi_devices
    add column history_slot boolean not null default false,
    add column board_floor bigint not null default 0 check (board_floor >= 0);

-- An opaque installation key survives a device-session rotation. The history
-- owner is never reassigned, including after deletion of the original account.
create table private.tmi_installations (
    installation uuid primary key,
    first_device uuid unique references private.tmi_devices(id) on delete set null,
    meter bigint not null default 0 check (meter between 0 and 9007199254740991),
    waiting bigint not null default 0 check (waiting between 0 and meter),
    waiting_spent bigint not null default 0 check (waiting_spent between 0 and meter),
    waiting_homes integer[] not null default '{}'
);
alter table private.tmi_installations enable row level security;
revoke all on private.tmi_installations from public,anon,authenticated,service_role;

-- Account deletion leaves just the anonymous anti-replay cursor. A null
-- owner on an existing installation is a tombstone, never a fresh import.
create function private.tmi_retire_installation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
    new.waiting:=0;
    new.waiting_spent:=0;
    new.waiting_homes:='{}';
    return new;
end $$;
revoke all on function private.tmi_retire_installation() from public,anon,authenticated,service_role;
create trigger tmi_history_retired before update of first_device on private.tmi_installations for each row
    when (old.first_device is not null and new.first_device is null) execute function private.tmi_retire_installation();

-- Ambiguous pre-release imports require reconciliation, never silently retire a device.
do $preflight$
begin
    if exists(select 1 from private.tmi_devices group by installation having count(*)>1)
       or exists(select 1 from private.tmi_devices where active group by owner_id having count(*)>2)
    then raise exception 'reconcile_existing_device_links'; end if;
end $preflight$;
insert into private.tmi_installations(installation,first_device,meter)
    select installation,id,earned from private.tmi_devices;
update private.tmi_devices set history_slot=true;
create unique index tmi_installation_active on private.tmi_devices(installation) where active;

-- Plan changes are an administrative operation. A client cannot change a plan
-- by editing its profile. A previously deferred import is settled on next login.
create function private.tmi_set_device_limit(player uuid, seats integer) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid;
begin
    select owner_id into strict who from private.tmi_accounts where public_id=player for update;
    if seats is null or seats not between 2 and 32
       or seats<(select count(*) from private.tmi_devices where owner_id=who and active)
       then raise exception 'device_limit'; end if;
    update private.tmi_accounts set device_limit=seats where owner_id=who and device_limit<>seats;
end $$;
revoke all on function private.tmi_set_device_limit(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function private.tmi_set_device_limit(uuid,integer) to service_role;
create trigger tmi_plan_changed after update of device_limit on private.tmi_accounts for each row
    when (old.device_limit<>new.device_limit) execute function private.tmi_changed();

-- Legacy guest gifts follow the same entitlement on refresh, realtime and
-- re-link. Official account grants use tmi_grant_credit independently.
create or replace function private.tmi_credit(who uuid,k uuid) returns void
language sql security definer set search_path='' as $$
    insert into private.tmi_credits(gift_id,owner_id,tokens)
        select g.id,who,g.tokens from private.tmi_wallet_gifts g
        join private.tmi_origins o on o.uid=g.user_id
        join private.tmi_devices d on d.id=o.device_id
        where o.owner_id=who and o.uid=k and d.history_slot
        on conflict(gift_id) do nothing;
$$;

-- Only this meter and verified redemption can credit usage. Direct leaderboard
-- submissions are evidence, never a second route to the spendable balance.
create or replace function private.tmi_capture() returns trigger language plpgsql security definer set search_path='' as $$
begin
    update private.tmi_devices d set shown=least(d.earned,greatest(0,l.score-d.board_floor)),
        withheld=l.held_tokens,last_sync=now()
      from public.leaderboard l where l.user_id=new.user_id and d.uid=new.user_id;
    return new;
end $$;

create function private.tmi_record_meter(me uuid, meter_doc jsonb, closing boolean)
returns void language plpgsql security definer set search_path='' as $$
declare d private.tmi_devices; old_meter bigint; reading bigint;
begin
    if jsonb_typeof(meter_doc) is distinct from 'object' or meter_doc-'total'<>'{}'::jsonb
       or jsonb_typeof(meter_doc->'total') is distinct from 'number'
       or meter_doc->>'total' !~ '^[0-9]{1,16}$'
       or (meter_doc->>'total')::bigint > 9007199254740991 then raise exception 'invalid_snapshot'; end if;
    reading:=(meter_doc->>'total')::bigint;
    select * into strict d from private.tmi_devices where id=me and active for update;
    select meter into strict old_meter from private.tmi_installations where installation=d.installation for update;
    if reading<=old_meter or (not closing and d.reported_at>clock_timestamp()-interval '55 seconds') then return; end if;
    update private.tmi_installations set meter=reading where installation=d.installation;
    update private.tmi_devices set earned=d.earned+(reading-old_meter),
       shown=least(d.earned+(reading-old_meter),greatest(0,coalesce(
         (select score from public.leaderboard where user_id=d.uid),0)-d.board_floor)),
       reported_at=clock_timestamp(),last_sync=now() where id=me;
end $$;
revoke all on function private.tmi_record_meter(uuid,jsonb,boolean) from public,anon,authenticated,service_role;

-- One replaceable, bounded contribution per role and installation. Never store
-- transcripts, recent tasks, raw reading material, or per-day event lists here.
create table private.tmi_companions (
    device_id uuid not null references private.tmi_devices on delete cascade,
    role_name text not null check (role_name in ('claude','codex','deepseek')),
    payload jsonb not null check (octet_length(payload::text)<=4096),
    changed_at timestamptz not null default now(),
    primary key(device_id,role_name)
);
alter table private.tmi_companions enable row level security;
revoke all on private.tmi_companions from public,anon,authenticated,service_role;

create function private.tmi_save_companion(me uuid, packet jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare role_key text:=packet->>'role'; body jsonb:=packet->'data'; val jsonb; k text; previous jsonb;
begin
    if jsonb_typeof(packet) is distinct from 'object' or packet-array['role','data']::text[]<>'{}'::jsonb
       or coalesce(role_key,'') not in ('claude','codex','deepseek')
       or jsonb_typeof(body) is distinct from 'object' or octet_length(body::text)>4096
       or body-array['peaks','notes','topic','miles','conclusion']::text[]<>'{}'::jsonb
       or jsonb_typeof(body->'peaks') is distinct from 'object'
       or jsonb_typeof(body->'notes') is distinct from 'array' or jsonb_array_length(body->'notes')>8
       or jsonb_typeof(body->'miles') is distinct from 'array' or jsonb_array_length(body->'miles')>16
       then raise exception 'invalid_snapshot'; end if;
    foreach k in array array['topic','conclusion'] loop
        if jsonb_typeof(body->k) is distinct from 'string' or char_length(body->>k)>160
           or body->>k ~ '[[:cntrl:]]' then raise exception 'invalid_snapshot'; end if;
    end loop;
    if exists(select 1 from jsonb_array_elements(body->'notes') n where jsonb_typeof(n)<>'string'
               or char_length(n#>>'{}') not between 1 and 96 or (n#>>'{}') ~ '[[:cntrl:]]')
       or exists(select 1 from jsonb_array_elements(body->'miles') m where jsonb_typeof(m)<>'string'
               or (m#>>'{}') !~ '^[a-z_]{1,24}$') then raise exception 'invalid_snapshot'; end if;
    select payload into previous from private.tmi_companions where device_id=me and role_name=role_key;
    for k,val in select * from jsonb_each(body->'peaks') loop
        if k not in ('context','talk','dense','affinity','mem','firm','goal','chapters','think','read','draw','days')
           or jsonb_typeof(val)<>'number' or val::text !~ '^[0-9]{1,10}$' then raise exception 'invalid_snapshot'; end if;
    end loop;
    for k,val in select * from jsonb_each(previous->'peaks') loop
        if coalesce((body->'peaks'->>k)::bigint,0)<val::text::bigint then
            body:=jsonb_set(body,array['peaks',k],val);
        end if;
    end loop;
    insert into private.tmi_companions as c(device_id,role_name,payload)
      values(me,role_key,body)
      on conflict(device_id,role_name) do update set payload=excluded.payload,changed_at=now()
      where c.payload is distinct from excluded.payload;
    if found then
        perform private.tmi_ping(x.uid) from private.tmi_devices x join private.tmi_devices d using(owner_id)
            where d.id=me and x.active and x.id<>me and x.uid is not null;
    end if;
end $$;
revoke all on function private.tmi_save_companion(uuid,jsonb) from public,anon,authenticated,service_role;

-- Read only the current account. Keep the sender's own counters separate so
-- receiving a snapshot cannot be reported as fresh local progress.
create function private.tmi_companion_state(who uuid, me uuid) returns jsonb
language sql stable security definer set search_path='' as $$
    with contributions as materialized (
        select c.*,row_number() over(partition by c.role_name order by c.changed_at desc,c.device_id) as pos
        from private.tmi_companions c join private.tmi_devices d on d.id=c.device_id
        where d.owner_id=who and c.device_id<>me
    ), figures as (
        select role_name,k,case when k in ('context','talk','think','read','draw') then sum(v::bigint)
                                 else max(v::bigint) end n
        from contributions cross join lateral jsonb_each_text(payload->'peaks') q(k,v)
        group by role_name,k
    )
    select jsonb_build_object(
      'mine',coalesce((select jsonb_object_agg(role_name,payload) from private.tmi_companions where device_id=me),'{}'),
      'peaks',coalesce((select jsonb_object_agg(role_name,metrics) from
          (select role_name,jsonb_object_agg(k,n) metrics from figures group by role_name) a),'{}'),
      'peers',coalesce((select jsonb_object_agg(role_name,notes) from
          (select role_name,jsonb_agg(payload-'peaks' order by pos) notes from contributions where pos<=8 group by role_name) b),'{}')
    );
$$;
revoke all on function private.tmi_companion_state(uuid,uuid) from public,anon,authenticated,service_role;


create or replace function private.tmi_snapshot(who uuid, device_uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
    with day_start as (
      select date_trunc('day',statement_timestamp(),'Asia/Singapore') start_at
    ), funds as (
      select coalesce((select sum(earned) from private.tmi_devices where owner_id=who),0)
                - coalesce((select sum(amount) from private.tmi_usage_corrections where owner_id=who),0) earned,
             coalesce((select sum(cost) from private.tmi_purchases where owner_id=who),0) spent,
             coalesce((select sum(tokens) from private.tmi_credits where owner_id=who),0) gifted
    )
    select jsonb_build_object(
       'gift_limit',3,'gift_reset',extract(epoch from ((select start_at from day_start)+interval '24 hours'))::bigint,
       'gift_counts',coalesce((select jsonb_object_agg(x.chan,x.n) from (
          select substr(p.item,8) chan,count(*) n from private.tmi_purchases p
            where p.owner_id=who and left(p.item,7)='pocket_' and p.created_at>=(select start_at from day_start)
            group by 1) x),'{}'::jsonb),
       'prices',(select jsonb_object_agg(item,private.tmi_price(item))
                    from unnest(array['house1','house2','house3','pocket_claude','pocket_codex','pocket_deepseek',
                      'coffee','milk','fruit','snack','catfood','longjing','puer','yinzhen','xiaozhong',
                      'matcha','gyokuro','hojicha','book','paper']) as item),
       'device_limit',a.device_limit,'history_used',(select count(*) from private.tmi_devices where owner_id=who and history_slot),
       'history_slot',d.history_slot,'original',coalesce(i.first_device=d.id,false),'meter',i.meter,
       'board_floor',d.board_floor,'attribution_safe',d.history_slot and not exists
       (select 1 from private.tmi_devices x where x.installation=d.installation and x.id<>d.id),
       'companions',private.tmi_companion_state(who,d.id),
       'contract',1,'username',a.username,'region',a.region,'main_chan',a.main_chan,'profile_version',a.profile_version,
       'rings',a.rings,'ring_stage',a.ring_stage,'pockets',a.pockets,'device_earned',d.earned,
       'account',a.public_id,'email',left(u.email,1)||'***@'||split_part(u.email,'@',2),
       'device',d.id,'installation',d.installation,'public',a.profile_device is not null,'profile',a.profile_device=d.id,
       'earned',f.earned,'spent',f.spent,'gifted',f.gifted,'available',greatest(0,f.earned+f.gifted-f.spent),
       'owned',coalesce((select jsonb_agg(right(item,1)::int order by item) from private.tmi_purchases
                           where owner_id=who and item like 'house%'),'[]'::jsonb),
       'devices',(select jsonb_agg(jsonb_build_object('id',x.id,'name',x.label,'platform',x.platform,
                        'synced',extract(epoch from x.last_sync)::bigint) order by (x.id=d.id) desc,x.id)
                  from private.tmi_devices x where x.owner_id=who and x.active and x.uid is not null))
    from funds f join private.tmi_accounts a on a.owner_id=who join auth.users u on u.id=who
    join private.tmi_devices d on d.owner_id=who and d.uid=device_uid and d.active
    join private.tmi_installations i on i.installation=d.installation;
$$;

create or replace function private.tmi_manage(action text,device_id uuid default null,device_name text default null,
    profile_delta jsonb default null, expected_rev bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare who uuid:=private.tmi_member(); me uuid;
begin
    perform 1 from private.tmi_accounts where owner_id=who for update;
    select id into me from private.tmi_devices where uid=auth.uid() and active and owner_id=who;
    if me is null then raise exception 'device_removed'; end if;
    if action='usage' then
        perform private.tmi_record_meter(me,profile_delta,false);
    elsif action='companion' then
        perform private.tmi_save_companion(me,profile_delta);
    elsif action='profile' then
        perform private.tmi_edit_profile(who,profile_delta,expected_rev);
    elsif action='growth' then
        if jsonb_typeof(profile_delta) is distinct from 'object'
           or profile_delta-array['who','stage']::text[] <> '{}'::jsonb
           or coalesce(profile_delta->>'who','') not in ('claude','codex','deepseek')
           or jsonb_typeof(profile_delta->'stage') is distinct from 'number'
           or profile_delta->>'stage' !~ '^[1-9]$' then raise exception 'invalid_profile'; end if;
        if (profile_delta->>'stage')::int>=4 and not exists(
            select 1 from private.tmi_purchases where owner_id=who and item in ('house1','house2','house3') and cost>0)
            then raise exception 'home_required'; end if;
        update private.tmi_accounts set rings=jsonb_set(rings,array[profile_delta->>'who'],profile_delta->'stage')
            where owner_id=who and (rings->>(profile_delta->>'who'))::int<(profile_delta->>'stage')::int;
    elsif action in ('publish','hide') then
        if action='publish' and profile_delta is not null then
            perform private.tmi_edit_profile(who,profile_delta,expected_rev);
        end if;
        if action='publish' and exists(select 1 from private.tmi_accounts where owner_id=who and username='')
           then raise exception 'invalid_profile'; end if;
        update private.tmi_accounts set profile_device=case when action='publish' then me end where owner_id=who;
    elsif action='rename' then
        update private.tmi_devices set label=btrim(device_name) where id=device_id and owner_id=who and active;
        if not found then raise exception 'unknown_device'; end if;
    elsif action='signout' then
        -- Explicit self sign-out keeps the last opted-in public profile.
        -- Remote removal below withdraws it if the source device is removed.
        if device_id is distinct from me then raise exception 'unknown_device'; end if;
        if profile_delta is not null then perform private.tmi_record_meter(me,profile_delta,true); end if;
        update public.leaderboard l set score=d.earned+d.board_floor
          from private.tmi_devices d where d.id=me and l.user_id=d.uid and l.raw_score<d.earned+d.board_floor;
        delete from private.tmi_tickets where uid=auth.uid();
        update private.tmi_devices set active=false where id=me and owner_id=who;
        return jsonb_build_object('removed',true,'meter',
            (select i.meter from private.tmi_installations i join private.tmi_devices x using(installation) where x.id=me),
            'device_earned',
            (select earned from private.tmi_devices where id=me and owner_id=who));
    elsif action='remove' then
        delete from private.tmi_tickets t using private.tmi_devices d
            where d.id=device_id and d.owner_id=who and t.uid=d.uid;
        update private.tmi_devices set active=false where id=device_id and owner_id=who and active;
        if not found then raise exception 'unknown_device'; end if;
        update private.tmi_accounts set profile_device=null
          where owner_id=who and profile_device=device_id;
        if me=device_id then return jsonb_build_object('removed',true); end if;
    else raise exception 'invalid_action'; end if;
    return private.tmi_snapshot(who,auth.uid());
end $$;

create or replace function private.tmi_redeem(ticket text, installation_id uuid, device_name text, os_name text,
    total bigint, local_spent bigint, houses int[], gift_spending jsonb, initial_profile jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    who uuid := private.tmi_live_email();
    k uuid := private.tmi_take_ticket(ticket);
    d private.tmi_devices;
    prior private.tmi_origins;
    tier int;
    cost_house bigint;
    old_spend bigint;
    earned_now bigint;
    shown_now bigint;
    held_now bigint;
    carried bigint:=0;
    snap jsonb;
    inst private.tmi_installations;
    fresh_account boolean;
    first_visit boolean;
    was_active boolean:=false;
    seat_limit integer;
    guest_raw bigint;
    reading bigint;
begin
    if total is null or total not between 0 and 9007199254740991 or local_spent is null
       or local_spent not between 0 and total or houses is null or cardinality(houses)>3
       or exists(select 1 from unnest(houses) h where h is null or h not in (1,2,3))
       or cardinality(houses)<>(select count(distinct h) from unnest(houses) h)
       or jsonb_typeof(gift_spending) is distinct from 'object' then raise exception 'invalid_snapshot'; end if;
    if installation_id is null then raise exception 'invalid_snapshot'; end if;
    insert into private.tmi_accounts(owner_id) values(who) on conflict do nothing;
    fresh_account:=found;
    select device_limit into strict seat_limit from private.tmi_accounts where owner_id=who for update;
    select * into prior from private.tmi_origins where uid=k;
    if found and prior.owner_id is distinct from who then raise exception 'other_account'; end if;
    -- Serialize two email identities racing for the same installation, as well
    -- as two computers racing for the last seat on the same email account.
    if prior.uid is not null then
        select installation into strict installation_id from private.tmi_devices where id=prior.device_id;
    end if;
    insert into private.tmi_installations(installation) values(installation_id) on conflict do nothing;
    first_visit:=found;
    select * into strict inst from private.tmi_installations where installation=installation_id for update;
    if exists(select 1 from private.tmi_devices where installation=installation_id and active and owner_id<>who)
        then raise exception 'installation_busy'; end if;
    select * into d from private.tmi_devices where owner_id=who and installation=installation_id for update;
    if not coalesce(d.active,false) and
       (select count(*) from private.tmi_devices where owner_id=who and active)>=seat_limit
       then raise exception 'device_limit'; end if;
    if d.id is null then
        insert into private.tmi_devices(owner_id,installation,uid,label,platform)
            values(who,installation_id,k,btrim(device_name),os_name) returning * into d;
        if first_visit then inst.first_device:=d.id; end if;
    else
        was_active:=d.active;
        if d.uid is distinct from k then carried:=d.withheld; end if;
        update private.tmi_devices set uid=k,active=true,label=btrim(device_name),platform=os_name,
             reported_at=null,last_sync=now() where id=d.id returning * into d;
    end if;
    if fresh_account and inst.first_device=d.id then perform private.tmi_edit_profile(who,initial_profile,1); end if;
    if inst.first_device=d.id and not d.history_slot and
       (select count(*) from private.tmi_devices where owner_id=who and history_slot)<seat_limit then
        update private.tmi_devices set history_slot=true where id=d.id returning * into d;
    end if;
    select coalesce((select raw_score from public.leaderboard where user_id=k),0) into guest_raw;
    -- A previously bound machine never trusts a different guest uid's score
    -- as a second copy of its lifetime counter.
    -- A leaderboard-only submission is never proof of more spendable usage.
    reading:=greatest(total,inst.meter);
    if was_active then
        d.earned:=d.earned+(reading-inst.meter);
    elsif inst.first_device is not null then
        inst.waiting:=inst.waiting+(reading-inst.meter);
    end if;
    if d.history_slot and inst.first_device=d.id then
        d.earned:=d.earned+inst.waiting;
        inst.waiting:=0;
    end if;
    -- Spending and home receipts must follow a deferred import too. Otherwise
    -- discarding a local save before upgrading could resurrect spent credit.
    if inst.first_device=d.id then
        local_spent:=greatest(local_spent,inst.waiting_spent,
            coalesce((select spent_tokens from public.tmi_wallet_balances where user_id=k),0));
        houses:=array(select distinct unnest(houses||inst.waiting_homes));
        inst.waiting_spent:=case when d.history_slot then 0 else local_spent end;
        inst.waiting_homes:=case when d.history_slot then '{}'::integer[] else houses end;
    end if;
    update private.tmi_installations set first_device=inst.first_device,meter=reading,waiting=inst.waiting,
        waiting_spent=inst.waiting_spent,waiting_homes=inst.waiting_homes
        where installation=installation_id;
    -- A guest score may precede eligibility. Keep the moderation record but
    -- exclude the unassigned prefix from the public projection as well.
    d.board_floor:=greatest(guest_raw-d.earned,0);
    update private.tmi_devices set earned=d.earned,board_floor=d.board_floor where id=d.id;
    insert into private.tmi_origins values(k,who,d.id) on conflict(uid) do nothing;

    -- First sync is private from the very first statement. Keep 0016/0033 in
    -- the write path, never reset held tokens or replace a valid nickname.
    insert into public.leaderboard(user_id,username,score)
        values(k,'Anonymous#'||left(encode(extensions.digest(k::text,'sha1'),'hex'),4),(d.earned+d.board_floor))
        on conflict(user_id) do update set score=greatest(d.earned+d.board_floor,leaderboard.raw_score)
          where leaderboard.raw_score<(d.earned+d.board_floor);
    select raw_score,score,held_tokens into strict earned_now,shown_now,held_now
        from public.leaderboard where user_id=k for update;
    -- Replacing an expired anonymous session must not undo a moderation decision.
    -- Keep a releasable history record, subtracting any hold already on this uid.
    if carried>held_now then
        insert into public.leaderboard_history
            (user_id,old_score,new_score,delta,true_delta,reason,quarantined,hold_reasons)
        values(k,earned_now,earned_now,0,carried-held_now,'carry',true,array['previous_device_hold']);
        perform set_config('tokenforest.admin_adjust','1',true);
        update public.leaderboard set held_tokens=carried,score=greatest(raw_score-carried,0)
            where user_id=k returning score,held_tokens into shown_now,held_now;
        perform set_config('tokenforest.admin_adjust','0',true);
    end if;
    update private.tmi_devices set shown=least(d.earned,greatest(0,shown_now-d.board_floor)),
        withheld=held_now where id=d.id;
    -- A deferred grant remains tied to its original uid. Remember its spent
    -- portion now so an upgrade or replacement credential cannot restore it.
    if inst.first_device=d.id then
        if exists(select 1 from private.tmi_wallet_gifts g where g.user_id=k and gift_spending ? g.id::text
              and case when (gift_spending->>g.id::text) ~ '^[0-9]{1,16}$'
                       then (gift_spending->>g.id::text)::bigint>g.tokens else true end)
           then raise exception 'invalid_snapshot'; end if;
        update private.tmi_wallet_gifts g set spent=greatest(g.spent,(gift_spending->>g.id::text)::bigint),
            acknowledged_at=coalesce(g.acknowledged_at,now()) where g.user_id=k;
    end if;
    if d.history_slot and inst.first_device=d.id then
        insert into public.tmi_wallet_balances as w(user_id,earned_tokens,spent_tokens)
            values(k,earned_now,local_spent) on conflict(user_id) do update set
            earned_tokens=greatest(w.earned_tokens,excluded.earned_tokens),
            spent_tokens=greatest(w.spent_tokens,excluded.spent_tokens) returning spent_tokens into old_spend;
        perform private.tmi_credit(who,o.uid) from private.tmi_origins o where o.device_id=d.id;
        -- Previously spent gifts may have paid for a local home. Keep that
        -- component across a credential replacement, without reissuing the gift.
        update private.tmi_devices set legacy_gifts=greatest(legacy_gifts,coalesce(
            (select sum(g.spent) from private.tmi_wallet_gifts g join private.tmi_origins o on o.uid=g.user_id where o.device_id=d.id),0))
            where id=d.id returning legacy_gifts into d.legacy_gifts;
        old_spend:=old_spend+d.legacy_gifts;
        foreach tier in array houses loop
            cost_house:=private.tmi_price('house'||tier);
            old_spend:=old_spend-cost_house;
            insert into private.tmi_purchases(owner_id,purchase_id,device_id,item,qty,cost)
                values(who,gen_random_uuid(),d.id,'house'||tier,1,cost_house) on conflict do nothing;
        end loop;
        if old_spend<0 then raise exception 'invalid_snapshot'; end if;
        if old_spend>d.legacy then
            insert into private.tmi_purchases(owner_id,purchase_id,device_id,item,qty,cost)
                values(who,gen_random_uuid(),d.id,'legacy',1,old_spend-d.legacy);
            update private.tmi_devices set legacy=old_spend where id=d.id;
        end if;
    end if;
    snap:=private.tmi_snapshot(who,k);
    if (snap->>'spent')::numeric>(snap->>'earned')::numeric+(snap->>'gifted')::numeric then
        raise exception 'invalid_snapshot';
    end if;
    return snap;
end $$;

create or replace function private.tmi_models() returns table (
    user_id uuid, provider text, model text, tokens bigint, usd numeric, estimated numeric, unpriced numeric
) language sql stable security definer set search_path='' as $$
    with per_device as (
      select coalesce(a.public_id,m.user_id) player,m.provider,m.model,m.tokens,
           (m.input*p.input + m.output*p.output + m.cache_read*p.cache_read
            + m.cache_write_5m*p.cache_write_5m + m.cache_write_1h*p.cache_write_1h)
              / 1000000.0 * private.hold_ratio(m.user_id) amount,p.exact
        from public.leaderboard_models m
        left join private.tmi_devices d on d.uid=m.user_id
        left join private.tmi_accounts a using(owner_id)
        left join lateral private.resolve_price(m.model) p on true
       where (private.tmi_guest(m.user_id) and not public.is_banned(m.user_id))
          or (d.history_slot and d.board_floor=0 and private.tmi_published(a.owner_id))
    )
    select x.player,x.provider,x.model,sum(x.tokens)::bigint,coalesce(sum(x.amount),0),
           coalesce(sum(x.amount) filter (where not x.exact),0),
           coalesce(sum(x.tokens) filter(where x.amount is null),0)
    from per_device x group by x.player,x.provider,x.model;
$$;
-- Usage and player reads never run pricing for unrelated models. Vendor
-- resolution uses only visible models, including account-only contributions.
create or replace function private.tmi_usage(player_id uuid default null) returns table(
    user_id uuid, provider text, model text, tokens bigint
) language sql stable security definer set search_path='' as $$
    with visible as (
        select coalesce(a.public_id,m.user_id) player, m.provider,m.model,m.tokens
          from public.leaderboard_models m
          join public.leaderboard l on l.user_id=m.user_id
          left join private.tmi_devices d on d.uid=m.user_id
          left join private.tmi_accounts a using(owner_id)
         where (player_id is null or coalesce(a.public_id,l.id)=player_id)
           and ((private.tmi_guest(m.user_id) and not public.is_banned(m.user_id))
                or (d.history_slot and d.board_floor=0 and private.tmi_published(a.owner_id)))
    ), vendors as materialized (
        select v.model, (select p.provider from public.model_prices p
                           where private.price_key(p.model)=private.price_key(v.model)
                           order by p.model limit 1) as resolved
        from (select distinct x.model from visible x) v
    )
    select x.player,coalesce(v.resolved,x.provider),x.model,sum(x.tokens)::bigint
      from visible x join vendors v on v.model=x.model group by 1,2,3;
$$;

-- Keep the existing five-minute public evidence stream separate from wallet
-- deltas. Notify sibling devices only when credited usage really changed.
create trigger tmi_counter_changed after update of earned on private.tmi_devices for each row
    when (old.earned<>new.earned) execute function private.tmi_changed();
create index tmi_installation_devices on private.tmi_devices(installation);
notify pgrst,'reload schema';
