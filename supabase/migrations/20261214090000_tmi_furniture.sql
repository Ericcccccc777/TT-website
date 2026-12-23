-- Entitlements only. No layout, user content or model data crosses this boundary.
alter table private.tmi_accounts add column finishes jsonb not null default '{}'::jsonb;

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
       'finishes',a.finishes,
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

create or replace function private.tmi_house_buy(purchase_id uuid,item text,qty int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    who uuid:=private.tmi_member();
    did uuid;
    prior private.tmi_purchases;
    price bigint:=private.tmi_price($2);
    snap jsonb;
    plan text[];
    room text;
    target int;
    idx int;
    rates int[];
    unlocked text;
    prior_level int;
    changed int := 0;
begin
    if length($2) <= 86 then
        plan := regexp_match($2, '^furn1_([012])_([12])_(all|[1-9][0-9]?)_([0-2]{2,48})_([1-9][0-9]{0,8})$');
    end if;
    if (price is null and plan is null) or (plan is not null and $3 <> 1) or $1 is null or $3 is null or $3 not between 1 and 5
       or (($2 like 'house%' or left($2,7)='pocket_' or $2 in ('book','paper')) and $3<>1) then raise exception 'bad_item'; end if;
    perform 1 from private.tmi_accounts where owner_id=who for update;
    select id into did from private.tmi_devices where owner_id=who and uid=auth.uid() and active;
    if did is null then raise exception 'device_removed'; end if;
    select * into prior from private.tmi_purchases p where p.owner_id=who and p.purchase_id=$1;
    if found then
        if prior.item<>$2 or prior.qty<>$3 or prior.device_id<>did then raise exception 'purchase_conflict'; end if;
        return private.tmi_snapshot(who,auth.uid());
    end if;
    snap:=private.tmi_account_state();
    if $2 like 'house%' and exists(select 1 from private.tmi_purchases p where p.owner_id=who and p.item=$2)
       then return snap; end if;
    -- Ordinals in v1 are immutable. The prior vector and amount are preconditions,
    -- never a source of prices or grants. Missing paid rooms predate this catalog.
    if plan is not null then
        room := plan[1];
        target := plan[2]::int;
        idx := nullif(plan[3], 'all')::int;
        rates := case room
            when '0' then array[0,0]
            when '1' then array_fill(50,array[7]) || array_fill(100,array[11]) ||
                          array_fill(200,array[10]) || array_fill(500,array[5])
            when '2' then array_fill(50,array[12]) || array_fill(100,array[11]) ||
                          array_fill(200,array[10]) || array_fill(500,array[10]) || array_fill(1000,array[5])
        end;
        unlocked := snap->'finishes'->>room;
        if room = '0' then
            if idx is not null or target <> 1 then raise exception 'bad_item'; end if;
            unlocked := coalesce(unlocked, '00');
        elsif not (snap->'owned' @> jsonb_build_array(room::int)) then
            raise exception 'bad_item';
        end if;
        if unlocked is distinct from plan[4] or length(unlocked) <> cardinality(rates) then
            raise exception 'bad_item';
        end if;
        price := 0;
        for i in 1..cardinality(rates) loop
            prior_level := substr(unlocked,i,1)::int;
            if (idx is null or idx=i) and prior_level < target then
                price := price + rates[i] * 1000 * (case when target=1 then 1 when prior_level=1 then 3 else 4 end);
                unlocked := overlay(unlocked placing target::text from i for 1);
                changed := changed + 1;
            end if;
        end loop;
        if room='0' then price := 1000;
        elsif changed >= 2 then price := price*4/5;
        end if;
        if changed=0 or price <> plan[5]::bigint then raise exception 'bad_item'; end if;
    elsif $2 in ('house1','house2') then
        room := right($2,1);
        unlocked := repeat('0',case room when '1' then 33 else 48 end);
    end if;
    -- The account lock serializes all machines. An idempotent replay above
    -- succeeds even after the final slot was used. Never trust the client's clock.
    if left($2,7)='pocket_' and coalesce((snap->'gift_counts'->>substr($2,8))::int,0)>=(snap->>'gift_limit')::int
        then raise exception 'gift_limit'; end if;
    if (snap->>'available')::numeric<price*$3 then raise exception 'insufficient_funds'; end if;
    insert into private.tmi_purchases(owner_id,purchase_id,device_id,item,qty,cost,created_at)
        values(who,$1,did,$2,$3,price*$3,statement_timestamp());
    if room is not null then
        update private.tmi_accounts set finishes=jsonb_set(finishes,array[room],to_jsonb(unlocked)) where owner_id=who;
    end if;
    if left($2,7)='pocket_' then perform private.tmi_allowance(who,substr($2,8),price*$3); end if;
    return private.tmi_snapshot(who,auth.uid());
end $$;
