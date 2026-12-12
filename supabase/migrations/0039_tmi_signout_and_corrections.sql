-- TMI 0039. Apply after the single 0036-0038 migration.
set local lock_timeout='3s';
select pg_advisory_xact_lock(hashtextextended('tmi/auth/0039',0));
do $check$
begin
    if (select md5(prosrc) from pg_proc where oid='private.tmi_manage(text,uuid,text,jsonb,bigint)'::regprocedure)
            is distinct from '51c9c080795ab95b1c620316051d279a'
       or (select md5(prosrc) from pg_proc where oid='private.tmi_snapshot(uuid,uuid)'::regprocedure)
            is distinct from '07f8e41f8b53cbdaae61308514caaa98'
    then raise exception 'TMI account functions changed. Rebase 0039 before deployment.'; end if;
end $check$;

-- Corrections refer to a stable device id so re-linking can never restore an
-- over-count. The raw evidence and public moderation history remain intact.
create table private.tmi_usage_corrections (
    event_id uuid primary key,
    owner_id uuid not null,
    device_id uuid not null,
    amount bigint not null check(amount between 1 and 9007199254740991),
    reason text not null check(char_length(btrim(reason)) between 1 and 160),
    created_at timestamptz not null default now(),
    foreign key(owner_id,device_id) references private.tmi_devices(owner_id,id) on delete cascade
);
alter table private.tmi_usage_corrections enable row level security;
revoke all on private.tmi_usage_corrections from public,anon,authenticated,service_role;
create index tmi_corrections_device on private.tmi_usage_corrections(owner_id,device_id);
create trigger tmi_corrected after insert on private.tmi_usage_corrections
    for each row execute function private.tmi_changed();

create function private.tmi_correct_usage(player uuid, device uuid, event uuid, deduction bigint, why text)
returns boolean language plpgsql security definer set search_path='' as $$
declare who uuid; prior private.tmi_usage_corrections; remaining bigint; funds numeric;
begin
    select owner_id into strict who from private.tmi_accounts where public_id=player for update;
    select * into prior from private.tmi_usage_corrections where event_id=event;
    if found then
        if (prior.owner_id,prior.device_id,prior.amount,prior.reason) is distinct from (who,device,deduction,why)
            then raise exception 'correction_conflict'; end if;
        return false;
    end if;
    select earned-coalesce((select sum(amount) from private.tmi_usage_corrections
             where owner_id=who and device_id=device),0) into strict remaining
        from private.tmi_devices where owner_id=who and id=device;
    select sum(earned) - coalesce((select sum(amount) from private.tmi_usage_corrections where owner_id=who),0)
        + coalesce((select sum(tokens) from private.tmi_credits where owner_id=who),0)
        - coalesce((select sum(cost) from private.tmi_purchases where owner_id=who),0)
        into funds from private.tmi_devices where owner_id=who;
    if deduction is null or deduction<=0 or deduction>least(remaining,funds)
        then raise exception 'invalid_correction'; end if;
    insert into private.tmi_usage_corrections(event_id,owner_id,device_id,amount,reason)
        values(event,who,device,deduction,why);
    return true;
end $$;
revoke all on function private.tmi_correct_usage(uuid,uuid,uuid,bigint,text) from public,anon,authenticated,service_role;
grant execute on function private.tmi_correct_usage(uuid,uuid,uuid,bigint,text) to service_role;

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
    join private.tmi_devices d on d.owner_id=who and d.uid=device_uid and d.active;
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
        -- Private counter only. A partial five-minute evidence bucket must never
        -- be resubmitted to the public anti-cheat pipeline on each account tick.
        if jsonb_typeof(profile_delta) is distinct from 'object'
           or profile_delta-'total'<>'{}'::jsonb
           or jsonb_typeof(profile_delta->'total') is distinct from 'number'
           or profile_delta->>'total' !~ '^[0-9]{1,16}$'
           or (profile_delta->>'total')::bigint > 9007199254740991 then
            raise exception 'invalid_snapshot';
        end if;
        update private.tmi_devices set earned=(profile_delta->>'total')::bigint,
                reported_at=clock_timestamp(),last_sync=now()
          where id=me and earned<(profile_delta->>'total')::bigint
            and (reported_at is null or reported_at<=clock_timestamp()-interval '55 seconds');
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
        delete from private.tmi_tickets where uid=auth.uid();
        update private.tmi_devices set active=false where id=me and owner_id=who;
        return jsonb_build_object('removed',true,'device_earned',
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

notify pgrst,'reload schema';
