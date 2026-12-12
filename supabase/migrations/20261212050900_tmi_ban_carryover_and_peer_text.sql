-- TMI. Run transactionally after 20261210163442.
-- 1. Deleting a banned account no longer clears the ban. Verified deletion moves
--    it onto the pools it releases and onto a one-way digest of the address. A
--    binding that claims such a pool, or the same address signing up again, gets
--    the ban back on its device identity, so every public projection still
--    excludes it. Deletion itself stays available. Removing that ban in ranger
--    also drops what the same address still carries. Sign-out and removal carry
--    nothing. Unbanned deletions inherit as before.
-- 2. Character text reaches other devices only from devices still signed in.
--    Counters keep every device's history. A device that leaves the account
--    also withdraws its text from the server.
set local lock_timeout='3s';
select pg_advisory_xact_lock(hashtextextended('tmi/auth/device-ledger',0));
-- Accept the 20261210163442 bodies, or this migration's own on a re-run.
do $preflight$
begin
    if coalesce((select md5(prosrc) from pg_proc where oid='private.tmi_redeem(text,uuid,text,text,bigint,bigint,integer[],jsonb,jsonb)'::regprocedure),'')
           not in ('9322fb30fee31b66cb27b43f6d4ebcf1','9dde225cad62335ff04af723b177d1e7')
       or coalesce((select md5(prosrc) from pg_proc where oid='private.tmi_delete_account(text,bigint)'::regprocedure),'')
           not in ('ed278df5067bdec798d8df490e917322','6de1930118456b581d5a2ef15cf097ef')
       or coalesce((select md5(prosrc) from pg_proc where oid='private.tmi_companion_state(uuid,uuid)'::regprocedure),'')
           not in ('0df16b82440002ecc9b3370448df0636','a93c782e2bc4e618e53b6d3cb42b0abf')
       or to_regprocedure('private.tmi_release_usage(uuid)') is null
       then raise exception 'TMI ledger has changed. Rebase the ban carryover migration.'; end if;
end $preflight$;

-- The address digest is the only account identifier a deleted, banned account
-- leaves behind. A pool row is consumed by the claim that inherits it. Ranger's
-- unban removes every row of that person.
create table if not exists private.tmi_ban_carryover (
    id uuid primary key default gen_random_uuid(),
    person bytea not null check (octet_length(person)=32),
    installation uuid,
    reason text,
    banned_at timestamptz not null,
    carried_at timestamptz not null default now()
);
create unique index if not exists tmi_ban_carryover_pool on private.tmi_ban_carryover(installation,person)
    where installation is not null;
create unique index if not exists tmi_ban_carryover_address on private.tmi_ban_carryover(person)
    where installation is null;
create index if not exists tmi_ban_carryover_person on private.tmi_ban_carryover(person);
alter table private.tmi_ban_carryover enable row level security;
revoke all on private.tmi_ban_carryover from public,anon,authenticated,service_role;

create or replace function private.tmi_ban_person(address text) returns bytea
language sql immutable set search_path='' as $$
    select extensions.digest('tmi/ban-carryover/v1:'||lower(btrim(address)),'sha256')
     where nullif(btrim(address),'') is not null;
$$;

-- Called by verified deletion only, under the account and installation locks.
-- A ban on any identity of the account counts. pools holds each pool before release.
create or replace function private.tmi_carry_ban(who uuid, pools jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare mark bytea; why text; since timestamptz;
begin
    select b.reason,b.created_at into why,since from public.leaderboard_bans b
     where b.user_id=who or b.user_id in (select o.uid from private.tmi_origins o where o.owner_id=who)
     order by b.created_at,b.user_id limit 1;
    if not found then return; end if;
    select coalesce(private.tmi_ban_person(u.email),
                    extensions.digest('tmi/ban-carryover/v1:'||u.id::text,'sha256'))
      into strict mark from auth.users u where u.id=who;
    insert into private.tmi_ban_carryover as c(person,installation,reason,banned_at)
        select mark,i.installation,why,since from private.tmi_installations i
         where i.installation in (select d.installation from private.tmi_devices d where d.owner_id=who)
           and i.released>coalesce((pools->>i.installation::text)::bigint,0)
        on conflict(installation,person) where installation is not null
        do update set reason=excluded.reason,banned_at=excluded.banned_at,carried_at=now();
    insert into private.tmi_ban_carryover as c(person,installation,reason,banned_at)
        values(mark,null,why,since)
        on conflict(person) where installation is null
        do update set reason=excluded.reason,banned_at=excluded.banned_at,carried_at=now();
end $$;

-- Called by redemption under the account and installation locks. The claimed
-- pool and the address are consumed together. One carried row per account, so
-- lifting it in ranger restores the account in one step.
create or replace function private.tmi_resume_ban(who uuid, k uuid, claimed uuid) returns void
language plpgsql security definer set search_path='' as $$
declare mark bytea; why text; since timestamptz;
begin
    select private.tmi_ban_person(u.email) into mark from auth.users u where u.id=who;
    with taken as (
        delete from private.tmi_ban_carryover c
         where c.installation=claimed or (c.installation is null and c.person=mark)
        returning c.reason,c.banned_at
    ) select t.reason,t.banned_at into why,since from taken t order by t.banned_at limit 1;
    if not found then return; end if;
    if exists(select 1 from public.leaderboard_bans b where b.banned_by='tmi:carryover'
              and (b.user_id=k or b.user_id in (select o.uid from private.tmi_origins o where o.owner_id=who)))
        then return; end if;
    insert into public.leaderboard_bans(user_id,reason,banned_by) values(k,why,'tmi:carryover')
        on conflict(user_id) do nothing;
end $$;

-- Ranger unbans with a direct DELETE while the identity still exists. That also
-- drops what the same address carried. A cascade from deleting the identity is
-- not an unban: verified deletion has already carried the ban by then.
create or replace function private.tmi_ban_lifted() returns trigger
language plpgsql security definer set search_path='' as $$
begin
    if exists(select 1 from auth.users where id=old.user_id) then
        delete from private.tmi_ban_carryover where person=(
            select private.tmi_ban_person(u.email) from auth.users u
             where u.id=coalesce((select o.owner_id from private.tmi_origins o where o.uid=old.user_id),old.user_id));
    end if;
    return null;
end $$;
drop trigger if exists tmi_ban_lifted on public.leaderboard_bans;
create trigger tmi_ban_lifted after delete on public.leaderboard_bans for each row
    execute function private.tmi_ban_lifted();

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
    inherited boolean:=false;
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
    -- Only a verified deletion opens an existing installation for a new binding.
    if inst.first_device is null and inst.spent_floor is not null then inst.first_device:=d.id; end if;
    -- Importing anonymous counts must not open the original local save or
    -- copy the prior identity, model attribution, character memories or profile.
    if fresh_account and inst.first_device=d.id and inst.spent_floor is null then
        perform private.tmi_edit_profile(who,initial_profile,1);
    end if;
    if (inst.first_device=d.id or inst.released>0) and not d.history_slot and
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
    -- A pool can include usage from a different, deleted account on this
    -- machine. Never take the still-live original owner's waiting balance.
    if d.history_slot and inst.released>0 then
        inherited:=true;
        d.earned:=d.earned+inst.released;
        carried:=greatest(carried,d.withheld)+inst.released_held;
        if inst.released_spent>0 then
            insert into private.tmi_purchases(owner_id,purchase_id,device_id,item,qty,cost)
            values(who,gen_random_uuid(),d.id,'inherited_spend',1,inst.released_spent);
        end if;
        inst.released:=0;
        inst.released_spent:=0;
        inst.released_held:=0;
    end if;
    -- Spending and home receipts must follow a deferred import too. Otherwise
    -- discarding a local save before upgrading could resurrect spent credit.
    if inst.first_device=d.id then
        local_spent:=greatest(local_spent-coalesce(inst.spent_floor,0),inst.waiting_spent,
            coalesce((select spent_tokens from public.tmi_wallet_balances where user_id=k),0));
        houses:=array(select distinct tier_id from unnest(houses||inst.waiting_homes) tier_id
                      where not tier_id=any(inst.retired_homes));
        if d.history_slot then
            inst.imported_homes:=array(select distinct unnest(inst.imported_homes||houses));
        end if;
        inst.waiting_spent:=case when d.history_slot then 0 else local_spent end;
        inst.waiting_homes:=case when d.history_slot then '{}'::integer[] else houses end;
    end if;
    update private.tmi_installations set first_device=inst.first_device,meter=reading,waiting=inst.waiting,
        waiting_spent=inst.waiting_spent,waiting_homes=inst.waiting_homes,
        released=inst.released,released_spent=inst.released_spent,released_held=inst.released_held,
        imported_homes=inst.imported_homes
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
    -- A claimed pool or a returning address brings back the ban a deletion carried.
    perform private.tmi_resume_ban(who,k,case when inherited then installation_id end);
    snap:=private.tmi_snapshot(who,k);
    if (snap->>'spent')::numeric>(snap->>'earned')::numeric+(snap->>'gifted')::numeric then
        raise exception 'invalid_snapshot';
    end if;
    return snap;
end $$;

create or replace function private.tmi_delete_account(ticket text, final_total bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare who uuid:=private.tmi_live_email(); k uuid:=private.tmi_take_ticket(ticket); uids uuid[]; me uuid; last_meter bigint;
    pools jsonb;
begin
    perform 1 from private.tmi_accounts where owner_id=who for update;
    select id into me from private.tmi_devices where uid=k and active and owner_id=who;
    if not found then raise exception 'other_account'; end if;
    -- Lock every installation in the same order, including the final meter's row.
    perform 1 from private.tmi_installations i join private.tmi_devices d using(installation)
        where d.owner_id=who order by i.installation for update of i;
    if final_total is not null then
        perform private.tmi_record_meter(me,jsonb_build_object('total',final_total),true);
    end if;
    select i.meter into strict last_meter from private.tmi_installations i
        join private.tmi_devices d using(installation) where d.id=me;
    select array_agg(uid) into uids from private.tmi_origins where owner_id=who;
    if exists(select 1 from auth.users where id=any(uids) and not is_anonymous) then
        raise exception 'identity_changed'; end if;
    -- A ban follows only the usage this deletion releases, never an older pool.
    select coalesce(jsonb_object_agg(i.installation,i.released),'{}'::jsonb) into pools
        from private.tmi_installations i
        where i.installation in (select d.installation from private.tmi_devices d where d.owner_id=who);
    perform private.tmi_release_usage(who);
    -- Carry it before the identities below take their bans with them.
    perform private.tmi_carry_ban(who,pools);
    -- 0028's cleanup triggers must run while each Storage owner exists.
    delete from public.leaderboard where user_id=any(uids);
    delete from public.leaderboard_history where user_id=any(uids);
    if exists(select 1 from storage.objects where bucket_id='project-images'
            and split_part(name,'.',1)=any(uids::text[])) then
        raise exception 'image_cleanup_required';
    end if;
    delete from auth.users where id=any(uids) and is_anonymous;
    delete from private.tmi_accounts where owner_id=who;
    delete from auth.users where id=who and not exists(select 1 from private.tmi_prior_users where uid=who);
    return jsonb_build_object('deleted',true,'meter',last_meter);
end $$;

-- Text only from devices still signed in. Counters still sum every contribution.
create or replace function private.tmi_companion_state(who uuid, me uuid) returns jsonb
language sql stable security definer set search_path='' as $$
    with contributions as materialized (
        select c.role_name,c.payload,c.changed_at,c.device_id,d.active and d.uid is not null as online
        from private.tmi_companions c join private.tmi_devices d on d.id=c.device_id
        where d.owner_id=who and c.device_id<>me
    ), figures as (
        select role_name,k,case when k in ('context','talk','think','read','draw') then sum(v::bigint)
                                 else max(v::bigint) end n
        from contributions cross join lateral jsonb_each_text(payload->'peaks') q(k,v)
        group by role_name,k
    ), texts as (
        select role_name,payload-'peaks' as material,
               row_number() over(partition by role_name order by changed_at desc,device_id) as pos
        from contributions where online
    )
    select jsonb_build_object(
      'mine',coalesce((select jsonb_object_agg(role_name,payload) from private.tmi_companions where device_id=me),'{}'),
      'peaks',coalesce((select jsonb_object_agg(role_name,metrics) from
          (select role_name,jsonb_object_agg(k,n) metrics from figures group by role_name) a),'{}'),
      'peers',coalesce((select jsonb_object_agg(role_name,notes) from
          (select role_name,jsonb_agg(material order by pos) notes from texts where pos<=8 group by role_name) b),'{}')
    );
$$;

-- Leaving withdraws the text, keeping the counters, so a later sign-in can never
-- show stale text again before the device has uploaded its current choice.
create or replace function private.tmi_withdraw_text() returns trigger
language plpgsql security definer set search_path='' as $$
begin
    update private.tmi_companions c set changed_at=now(),
        payload=jsonb_build_object('peaks',c.payload->'peaks','notes','[]'::jsonb,'topic','',
                                   'miles','[]'::jsonb,'conclusion','')
     where c.device_id=new.id
       and c.payload-'peaks' is distinct from '{"notes":[],"topic":"","miles":[],"conclusion":""}'::jsonb;
    return null;
end $$;
drop trigger if exists tmi_text_withdrawn on private.tmi_devices;
create trigger tmi_text_withdrawn after update of active,uid on private.tmi_devices for each row
    when (old.active and old.uid is not null and not (new.active and new.uid is not null))
    execute function private.tmi_withdraw_text();
update private.tmi_companions c set changed_at=now(),
    payload=jsonb_build_object('peaks',c.payload->'peaks','notes','[]'::jsonb,'topic','',
                               'miles','[]'::jsonb,'conclusion','')
  from private.tmi_devices d
 where d.id=c.device_id and not (d.active and d.uid is not null)
   and c.payload-'peaks' is distinct from '{"notes":[],"topic":"","miles":[],"conclusion":""}'::jsonb;

revoke all on function private.tmi_ban_person(text), private.tmi_carry_ban(uuid,jsonb),
    private.tmi_resume_ban(uuid,uuid,uuid), private.tmi_ban_lifted(), private.tmi_withdraw_text(),
    private.tmi_companion_state(uuid,uuid) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
