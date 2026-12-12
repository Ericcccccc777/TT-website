-- Verified deletion releases corrected usage per installation. Sign-out, remote
-- removal, and out-of-band Auth cleanup never create a claim. No account identifier
-- or private profile survives in the pool. Old null-origin tombstones stay closed.
set local lock_timeout = '3s';
select pg_advisory_xact_lock(hashtextextended('tmi/auth/device-ledger',0));
do $preflight$
begin
    if (select md5(prosrc) from pg_proc where oid='private.tmi_redeem(text,uuid,text,text,bigint,bigint,integer[],jsonb,jsonb)'::regprocedure)
           is distinct from '5113da4dfc42fbf27cce828e7ae5c2fa'
       or (select md5(prosrc) from pg_proc where oid='private.tmi_delete_account(text)'::regprocedure)
           is distinct from '262bcf9d7bc05163ea9a8254f19bc67c'
       or (select md5(prosrc) from pg_proc where oid='private.tmi_snapshot(uuid,uuid)'::regprocedure)
           is distinct from 'bf56d25336875d443f2339690880ad44'
       or (select md5(prosrc) from pg_proc where oid='private.tmi_record_meter(uuid,jsonb,boolean)'::regprocedure)
           is distinct from '167d83cf0630edfdb45bfb9cad33e6ee'
       then raise exception 'TMI ledger has changed. Rebase deletion migration.'; end if;
end $preflight$;

alter table private.tmi_installations
    add column released bigint not null default 0,
    add column released_spent bigint not null default 0,
    add column released_held bigint not null default 0,
    add column transferred boolean not null default false,
    add column spent_floor bigint check(spent_floor between 0 and meter),
    add column retired_homes integer[] not null default '{}',
    add column imported_homes integer[] not null default '{}',
    add constraint tmi_released_bounds check(
        released between 0 and meter and released_spent between 0 and released
        and released_held between 0 and released);

-- Mark only guest receipts. A new profile must not receive an old house or
-- be charged twice when the local guest snapshot still includes an import.
-- Before this migration, legacy excluded house costs. Reconstruct only the
-- local paid tiers from the difference, never from cloud house ownership.
update private.tmi_installations i set imported_homes = array(
    select tier from generate_series(1,3) tier
    where mod(x.home_cost / private.tmi_price('house'||tier), 10) = 1
)
from (
    select d.id, greatest(0,coalesce(max(w.spent_tokens),0)+d.legacy_gifts-d.legacy) home_cost
    from private.tmi_devices d join private.tmi_origins o on o.device_id=d.id
    join public.tmi_wallet_balances w on w.user_id=o.uid where d.history_slot group by d.id
) x where i.first_device=x.id and x.home_cost>0;

-- Under the owner's lock, distribute actual debits across the contributing
-- installations. Cumulative integer division conserves every token, including
-- cross-device purchases. Gift credit, homes and raw activity never transfer.
create function private.tmi_release_usage(who uuid) returns void
language plpgsql security definer set search_path='' as $$
declare
    part record;
    budget numeric;
    spent numeric;
    previous numeric:=0;
    allocated numeric:=0;
    next_debit numeric;
begin
    select coalesce(sum(earned),0) - coalesce((select sum(amount) from private.tmi_usage_corrections
        where owner_id=who),0) into budget from private.tmi_devices where owner_id=who;
    select least(budget,coalesce(sum(cost),0)) into spent from private.tmi_purchases where owner_id=who;
    for part in
        select d.id, d.installation, d.withheld, d.earned-coalesce(
            (select sum(c.amount) from private.tmi_usage_corrections c
             where c.owner_id=who and c.device_id=d.id),0)::bigint as net,
            coalesce((select max(w.spent_tokens) from private.tmi_origins o
                    join public.tmi_wallet_balances w on w.user_id=o.uid
                    where o.owner_id=who and o.device_id=d.id),0) as local_spent
        from private.tmi_devices d where d.owner_id=who order by d.installation
    loop
        previous:=previous+part.net;
        next_debit:=case when budget>0 then div(previous*spent,budget) else 0 end;
        update private.tmi_installations i set
            released=i.released+part.net+case when i.first_device=part.id then i.waiting else 0 end,
            released_spent=i.released_spent+(next_debit-allocated)::bigint+
                case when i.first_device=part.id then least(i.waiting,i.waiting_spent) else 0 end,
            released_held=i.released_held+least(part.net,part.withheld),
            transferred=true,
            spent_floor=case when i.first_device=part.id then
                least(i.meter,coalesce(i.spent_floor,0)+greatest(part.local_spent,i.waiting_spent))
                else i.spent_floor end,
            retired_homes=case when i.first_device=part.id then
                array(select distinct unnest(i.retired_homes||i.imported_homes||i.waiting_homes))
                else i.retired_homes end,
            imported_homes=case when i.first_device=part.id then '{}'::integer[] else i.imported_homes end
        where i.installation=part.installation;
        allocated:=next_debit;
    end loop;
end $$;
revoke all on function private.tmi_release_usage(uuid) from public,anon,authenticated,service_role;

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
       'inheritance_pending',i.released>0,'history_slot',d.history_slot,'original',i.spent_floor is null and coalesce(i.first_device=d.id,false),'meter',i.meter,
       'board_floor',d.board_floor,'attribution_safe',d.history_slot and i.spent_floor is null and not i.transferred and not exists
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
    snap:=private.tmi_snapshot(who,k);
    if (snap->>'spent')::numeric>(snap->>'earned')::numeric+(snap->>'gifted')::numeric then
        raise exception 'invalid_snapshot';
    end if;
    return snap;
end $$;

create function private.tmi_delete_account(ticket text, final_total bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare who uuid:=private.tmi_live_email(); k uuid:=private.tmi_take_ticket(ticket); uids uuid[]; me uuid; last_meter bigint;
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
    perform private.tmi_release_usage(who);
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

-- Keep installed clients compatible. Both paths consume a fresh email
-- session and a one-time ticket for a device of that same account.
create or replace function private.tmi_delete_account(ticket text) returns jsonb
language sql security definer set search_path='' as $$
    select private.tmi_delete_account(ticket,null::bigint);
$$;
create function public.tmi_delete_account(ticket text, final_total bigint) returns jsonb
language sql security invoker set search_path='' as $$
    select private.tmi_delete_account(ticket,final_total);
$$;
revoke all on function private.tmi_delete_account(text,bigint), public.tmi_delete_account(text,bigint)
    from public,anon,authenticated,service_role;
grant execute on function private.tmi_delete_account(text,bigint), public.tmi_delete_account(text,bigint)
    to authenticated;
notify pgrst, 'reload schema';
