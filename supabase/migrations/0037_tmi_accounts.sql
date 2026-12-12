-- TMI email accounts. Run together with 0038, before enabling the client.
-- No service key on a client. Only a live email OTP session can redeem a
-- single-use device ticket or delete its own account. No access by prev_uid.
begin;
set local lock_timeout = '3s';

-- The existing policies must still be simple per-owner checks. Never
-- overwrite a newer or stricter rule. Evaluate the caller once per statement.
do $owner_policies$
begin
    if (select count(*) from pg_policies p
        where p.schemaname='public' and p.tablename in ('leaderboard','leaderboard_models')
          and p.cmd in ('INSERT','UPDATE','DELETE')
          and p.policyname=p.tablename||'_'||lower(p.cmd)||'_own'
          and p.roles=array['authenticated']::name[]
          and p.qual is not distinct from (case when p.cmd<>'INSERT' then '(auth.uid() = user_id)' end)
          and p.with_check is not distinct from (case when p.cmd<>'DELETE' then '(auth.uid() = user_id)' end)
       )<>6 then raise exception 'Review modified leaderboard owner policies before deploying'; end if;
end $owner_policies$;
alter policy leaderboard_insert_own on public.leaderboard with check ((select auth.uid()) = user_id);
alter policy leaderboard_update_own on public.leaderboard
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy leaderboard_delete_own on public.leaderboard using ((select auth.uid()) = user_id);
alter policy leaderboard_models_insert_own on public.leaderboard_models with check ((select auth.uid()) = user_id);
alter policy leaderboard_models_update_own on public.leaderboard_models
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy leaderboard_models_delete_own on public.leaderboard_models using ((select auth.uid()) = user_id);

-- All three existing helpers use built-ins only. Preserve bodies, thresholds and grants.
alter function public.set_updated_at() set search_path='';
alter function private.price_key(text) set search_path='';
alter function private.hold_reasons(bigint,integer,bigint,bigint,boolean,double precision,double precision)
    set search_path='';

-- This project predates email accounts. Existing sign-ins and seeded profile
-- owners must never be destroyed by a TMI self-service account deletion.
create table private.tmi_prior_users (
    uid uuid primary key references auth.users on delete cascade
);
insert into private.tmi_prior_users select id from auth.users where is_anonymous is not true;
create table private.tmi_used_sessions (
    session_id uuid primary key references auth.sessions on delete cascade
);
create table private.tmi_accounts (
    owner_id uuid primary key references auth.users on delete cascade,
    public_id uuid not null unique default gen_random_uuid(),
    profile_device uuid, -- opt-in selects which device supplies project details
    username text not null default '',
    region text not null default '',
    main_chan text not null default 'claude' check(main_chan in ('claude','codex','deepseek')),
    profile_version bigint not null default 1,
    -- Each character keeps her own high-water mark. An unplayed one is
    -- explicitly at stage 1. Public views only receive the chosen character.
    rings jsonb not null default '{"claude":1,"codex":1,"deepseek":1}'::jsonb
        constraint tmi_three_stages check (
            jsonb_typeof(rings)='object'
            and rings ?& array['claude','codex','deepseek']
            and rings-array['claude','codex','deepseek']='{}'::jsonb
            and jsonb_typeof(rings->'claude')='number' and (rings->>'claude') ~ '^[1-9]$'
            and jsonb_typeof(rings->'codex')='number' and (rings->>'codex') ~ '^[1-9]$'
            and jsonb_typeof(rings->'deepseek')='number' and (rings->>'deepseek') ~ '^[1-9]$'),
    ring_stage int generated always as ((rings->>main_chan)::int) stored not null,
    pockets jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);
-- Keep the contribution of a retired installation. A replacement auth user
-- resumes that installation's high water mark, never adds a second copy.
create table private.tmi_devices (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references private.tmi_accounts on delete cascade,
    installation uuid not null,
    uid uuid unique references auth.users on delete set null,
    label text not null check (char_length(label) between 1 and 48 and label !~ '[[:cntrl:]]'),
    platform text not null check (platform in ('mac','windows','linux','ios','android')),
    active boolean not null default true,
    earned bigint not null default 0 check (earned >= 0),
    shown bigint not null default 0 check (shown >= 0),
    withheld bigint not null default 0 check (withheld >= 0),
    reported_at timestamptz,
    legacy bigint not null default 0 check (legacy >= 0),
    legacy_gifts bigint not null default 0 check (legacy_gifts >= 0),
    last_sync timestamptz not null default now(),
    unique (owner_id, installation),
    unique (owner_id, id)
);
-- Old credentials stay hidden, including after replacement or remote removal.
create table private.tmi_origins (
    uid uuid primary key references auth.users on delete cascade,
    owner_id uuid,
    device_id uuid,
    -- Out-of-band Auth deletion must not accidentally publish former private devices.
    foreign key (owner_id, device_id) references private.tmi_devices(owner_id,id) on delete set null
);
create index tmi_origins_owner on private.tmi_origins(owner_id,device_id);
create table private.tmi_tickets (
    digest bytea primary key,
    uid uuid not null unique references auth.users on delete cascade,
    session_id uuid not null references auth.sessions(id) on delete cascade,
    expires_at timestamptz not null
);
create index tmi_ticket_session on private.tmi_tickets(session_id);
create index tmi_ticket_expiry on private.tmi_tickets(expires_at);
create table private.tmi_purchases (
    owner_id uuid not null references private.tmi_accounts on delete cascade,
    purchase_id uuid not null,
    device_id uuid not null,
    item text not null,
    qty int not null check (qty between 1 and 5),
    cost bigint not null check (cost >= 0),
    created_at timestamptz not null default now(),
    primary key(owner_id,purchase_id)
);
create unique index tmi_one_house on private.tmi_purchases(owner_id,item) where item like 'house%';
create table private.tmi_credits (
    gift_id uuid primary key,
    owner_id uuid not null references private.tmi_accounts on delete cascade,
    tokens bigint not null check (tokens > 0),
    source text not null default 'legacy_gift',
    created_at timestamptz not null default now()
);
create index tmi_credits_owner on private.tmi_credits(owner_id);
create index tmi_cancelled_recent on private.tmi_purchases(owner_id,created_at) where item='cancelled';
create index tmi_pocket_day on private.tmi_purchases(owner_id,created_at,item) where left(item,7)='pocket_';
do $$
declare tbl text;
begin
    foreach tbl in array array['tmi_prior_users','tmi_used_sessions','tmi_accounts','tmi_devices','tmi_origins','tmi_tickets','tmi_purchases','tmi_credits'] loop
        execute format('alter table private.%I enable row level security',tbl);
        execute format('revoke all on private.%I from public, anon, authenticated, service_role',tbl);
    end loop;
end $$;

create function private.tmi_live_email() returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare who uuid := auth.uid();
begin
    if not exists (
        select 1 from auth.users u join auth.sessions s on s.user_id=u.id
        where u.id=who and u.email_confirmed_at is not null and not u.is_anonymous
          and s.id::text=auth.jwt()->>'session_id' and s.created_at > now()-interval '10 minutes'
          and (auth.jwt()->'amr') @> '[{"method":"otp"}]'::jsonb
    ) then raise exception 'reauth_required'; end if;
    insert into private.tmi_used_sessions(session_id) values((auth.jwt()->>'session_id')::uuid)
        on conflict do nothing;
    if not found then raise exception 'reauth_required'; end if;
    if exists(select 1 from public.leaderboard where user_id=who)
       or exists(select 1 from private.tmi_origins where uid=who) then
        raise exception 'other_account';
    end if;
    return who;
end $$;


-- JWT signature alone does not detect a revoked session until it expires.
-- A ticket must have been issued by a live anonymous session on this device.
create function private.tmi_live_device() returns boolean language sql stable security definer set search_path='' as $$
    select exists(select 1 from auth.users u join auth.sessions s on s.user_id=u.id
        where u.id=auth.uid() and u.is_anonymous and s.id::text=auth.jwt()->>'session_id');
$$;
revoke all on function private.tmi_live_device() from public,anon,authenticated,service_role;

create function private.tmi_member() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare who uuid;
begin
    if not private.tmi_live_device() then raise exception 'device_removed'; end if;
    select owner_id into who from private.tmi_devices where uid=auth.uid() and active;
    if who is null then raise exception 'device_removed'; end if;
    return who;
end $$;

create function private.tmi_price(item text) returns bigint language sql immutable set search_path = '' as $$
    select case $1 when 'pocket_claude' then 100000 when 'pocket_codex' then 100000 when 'pocket_deepseek' then 100000
      when 'house1' then 10000000 when 'house2' then 100000000 when 'house3' then 1000000000
      when 'coffee' then 300000 when 'milk' then 100000 when 'fruit' then 150000
      when 'snack' then 200000 when 'catfood' then 300000 when 'longjing' then 1200000
      when 'puer' then 800000 when 'yinzhen' then 1500000 when 'xiaozhong' then 600000
      when 'matcha' then 1000000 when 'gyokuro' then 2000000 when 'hojicha' then 500000
      when 'book' then 1000000 when 'paper' then 3000000 end::bigint;
$$;

create function private.tmi_snapshot(who uuid, device_uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
    with day_start as (
      select date_trunc('day',statement_timestamp(),'Asia/Singapore') start_at
    ), funds as (
      select coalesce((select sum(earned) from private.tmi_devices where owner_id=who),0) earned,
             coalesce((select sum(cost) from private.tmi_purchases where owner_id=who),0) spent,
             coalesce((select sum(tokens) from private.tmi_credits where owner_id=who),0) gifted
    )
    select jsonb_build_object(
       'gift_limit',3,'gift_reset',extract(epoch from ((select start_at from day_start)+interval '24 hours'))::bigint,
       'gift_counts',coalesce((select jsonb_object_agg(x.chan,x.n) from (
          select substr(p.item,8) chan,count(*) n from private.tmi_purchases p
            where p.owner_id=who and left(p.item,7)='pocket_' and p.created_at>=(select start_at from day_start)
            group by 1) x),'{}'::jsonb),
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

-- A device may see and update its own active row. Public reads always exclude
-- linked rows, even during a retry, a session replacement or an unlink.
create function private.tmi_guest(k uuid) returns boolean language sql stable security definer set search_path = '' as $$
    select not exists(select 1 from private.tmi_origins where uid=k);
$$;
create function private.tmi_can_write(k uuid) returns boolean language sql stable security definer set search_path = '' as $$
    -- An email session must never create a competing device row under its own uid.
    select (private.tmi_guest(k) and (k is distinct from auth.uid()
        or exists(select 1 from auth.users where id=k and is_anonymous)
        or (exists(select 1 from private.tmi_prior_users where uid=k)
            and not exists(select 1 from private.tmi_accounts where owner_id=k))))
        or (k=auth.uid() and private.tmi_live_device()
            and exists(select 1 from private.tmi_devices where uid=k and active));
$$;
revoke all on function private.tmi_guest(uuid),private.tmi_can_write(uuid) from public;
grant execute on function private.tmi_guest(uuid),private.tmi_can_write(uuid) to anon,authenticated,service_role;
create policy tmi_limit_rows on public.leaderboard as restrictive for all to anon,authenticated
    using (private.tmi_can_write(user_id)) with check (private.tmi_can_write(user_id));
create policy tmi_limit_models on public.leaderboard_models as restrictive for all to anon,authenticated
    using (private.tmi_can_write(user_id)) with check (private.tmi_can_write(user_id));
create policy tmi_protect_wallet on public.leaderboard as restrictive for delete to authenticated
    using (private.tmi_guest(user_id));

-- A pre-account client may still have a valid anonymous token. Restrict
-- its balance SELECT and both sync APIs after a link, even after sign-out.
-- Preserve the guest signatures and both implementations, including 0036's
-- call to the original sync contract. Only the checked bridge can invoke them.
create policy tmi_limit_guest_wallet on public.tmi_wallet_balances as restrictive
    for select to authenticated using (private.tmi_guest(user_id));
alter function public.sync_tmi_wallet(bigint,bigint) set schema private;
alter function public.sync_tmi_wallet_v2(bigint,bigint,jsonb) set schema private;
revoke all on function private.sync_tmi_wallet(bigint,bigint),
    private.sync_tmi_wallet_v2(bigint,bigint,jsonb) from public,anon,authenticated,service_role;

create function private.tmi_legacy_wallet(earned bigint,spent bigint,receipts jsonb,with_gifts boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k uuid := auth.uid();
begin
    if k is null then raise exception 'invalid wallet snapshot' using errcode='22023'; end if;
    -- Serialize a late guest acknowledgement with the device's first link.
    perform 1 from public.leaderboard l where l.user_id=k for update;
    if not private.tmi_guest(k) then raise exception 'device_removed'; end if;
    if with_gifts then return private.sync_tmi_wallet_v2(earned,spent,receipts); end if;
    perform private.sync_tmi_wallet(earned,spent);
    return null;
end $$;
create function public.sync_tmi_wallet(earned_tokens bigint,spent_tokens bigint) returns void
language plpgsql security invoker set search_path='' as $$
begin perform private.tmi_legacy_wallet($1,$2,null,false); end $$;
create function public.sync_tmi_wallet_v2(earned_tokens bigint,spent_tokens bigint,gift_spending jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
    select private.tmi_legacy_wallet($1,$2,$3,true);
$$;
revoke all on function private.tmi_legacy_wallet(bigint,bigint,jsonb,boolean),
    public.sync_tmi_wallet(bigint,bigint), public.sync_tmi_wallet_v2(bigint,bigint,jsonb)
    from public,anon,authenticated,service_role;
grant execute on function private.tmi_legacy_wallet(bigint,bigint,jsonb,boolean),
    public.sync_tmi_wallet(bigint,bigint), public.sync_tmi_wallet_v2(bigint,bigint,jsonb) to authenticated;

-- Preserve 0033's per-device trust. A new or retired installation cannot
-- grant a moderation exemption to other devices on the same account.
create function private.tmi_admin_devices(player_id uuid)
returns table (device_id uuid, device_uid uuid, active boolean, earned bigint, shown bigint, withheld bigint)
language sql stable security definer set search_path='' as $$
    select d.id,d.uid,d.active,d.earned,d.shown,d.withheld from private.tmi_devices d
    join private.tmi_accounts a using(owner_id) where a.public_id=$1 order by d.id;
$$;
create function public.tmi_admin_devices(player_id uuid)
returns table (device_id uuid, device_uid uuid, active boolean, earned bigint, shown bigint, withheld bigint)
language sql stable security invoker set search_path='' as $$
    select * from private.tmi_admin_devices($1);
$$;
revoke all on function private.tmi_admin_devices(uuid),public.tmi_admin_devices(uuid) from public,anon,authenticated;
grant execute on function private.tmi_admin_devices(uuid),public.tmi_admin_devices(uuid) to service_role;

create function private.tmi_capture() returns trigger language plpgsql security definer set search_path = '' as $$
begin
    -- The history trigger can already have reduced the row in a nested UPDATE.
    -- Retired devices still contribute and must reflect subsequent moderation.
    update private.tmi_devices d set earned=greatest(d.earned,l.raw_score),
        shown=l.score, withheld=l.held_tokens, last_sync=now()
      from public.leaderboard l where l.user_id=new.user_id and d.uid=new.user_id;
    return new;
end $$;
create trigger tmi_capture after insert or update of score,held_tokens on public.leaderboard
    for each row execute function private.tmi_capture();

create function private.tmi_create_ticket() returns text language plpgsql security definer set search_path = '' as $$
declare secret text := encode(extensions.gen_random_bytes(32),'hex');
begin
    if not private.tmi_live_device() then raise exception 'device_removed'; end if;
    delete from private.tmi_tickets where expires_at<=now();
    insert into private.tmi_tickets values (extensions.digest(secret,'sha256'),auth.uid(),
            (auth.jwt()->>'session_id')::uuid,now()+interval '10 minutes')
        on conflict(uid) do update set digest=excluded.digest, session_id=excluded.session_id,
            expires_at=excluded.expires_at;
    return secret;
end $$;

create function private.tmi_take_ticket(ticket text) returns uuid language plpgsql security definer set search_path = '' as $$
declare k uuid;
begin
    delete from private.tmi_tickets where digest=extensions.digest(ticket,'sha256') and expires_at>now() returning uid into k;
    if k is null or not exists(select 1 from auth.users where id=k and is_anonymous) then
        raise exception 'invalid_ticket';
    end if;
    return k;
end $$;

create function private.tmi_credit(who uuid,k uuid) returns void language sql security definer set search_path = '' as $$
    insert into private.tmi_credits(gift_id,owner_id,tokens)
        select id,who,tokens from private.tmi_wallet_gifts where user_id=k
        on conflict(gift_id) do nothing;
$$;

-- Admin-only, idempotent grant. Use the account's opaque public ID and a
-- stable business event ID. Never adjust usage or leaderboard rows for credit.
create function private.tmi_grant_credit(public_id uuid,event_id uuid,amount bigint,source text)
returns boolean language plpgsql security definer set search_path='' as $$
declare who uuid;
begin
    if $3 is null or $3 not between 1 and 9007199254740991 or $4 is null or $4 not in ('official','reward','support')
       then raise exception 'invalid_credit'; end if;
    select a.owner_id into strict who from private.tmi_accounts a where a.public_id=$1 for update;
    insert into private.tmi_credits(gift_id,owner_id,tokens,source) values($2,who,$3,$4)
        on conflict(gift_id) do nothing;
    if found then return true; end if;
    if not exists(select 1 from private.tmi_credits c where c.gift_id=$2 and c.owner_id=who and c.tokens=$3 and c.source=$4)
       then raise exception 'credit_conflict'; end if;
    return false;
end $$;
revoke all on function private.tmi_grant_credit(uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function private.tmi_grant_credit(uuid,uuid,bigint,text) to service_role;

-- Only the first device seeds the account. Later edits are field patches
-- with optimistic locking. A lost response may be replayed safely.
create function private.tmi_edit_profile(who uuid, patch jsonb, rev bigint)
returns void language plpgsql security definer set search_path='' as $$
declare a private.tmi_accounts; n text; r text; c text;
begin
    select * into strict a from private.tmi_accounts where owner_id=who for update;
    if jsonb_typeof(patch) is distinct from 'object' or octet_length(patch::text)>1024
       or patch-array['username','region','main_chan']::text[] <> '{}'::jsonb
       or exists(select 1 from jsonb_each(patch) where jsonb_typeof(value)<>'string')
       then raise exception 'invalid_profile'; end if;
    n:=btrim(coalesce(patch->>'username',a.username));
    r:=coalesce(patch->>'region',a.region);
    c:=coalesce(patch->>'main_chan',a.main_chan);
    if public.username_rejection(n) is not null or (n='' and a.profile_device is not null)
       or (r<>'' and r !~ '^[A-Z]{2}$') or c not in ('claude','codex','deepseek')
       then raise exception 'invalid_profile'; end if;
    if (n,r,c)=(a.username,a.region,a.main_chan) then return; end if;
    if a.profile_version is distinct from rev then raise exception 'profile_conflict'; end if;
    update private.tmi_accounts set username=n,region=r,main_chan=c,profile_version=profile_version+1 where owner_id=who;
end $$;
revoke all on function private.tmi_edit_profile(uuid,jsonb,bigint) from public,anon,authenticated,service_role;

-- A broadcast is only an invalidation. It carries no profile, balances,
-- session credentials or order IDs. Only the device JWT can join its topic.
create function private.tmi_listen() returns boolean language sql stable security definer set search_path='' as $$
    select private.tmi_live_device() and private.tmi_can_write(auth.uid());
$$;
revoke all on function private.tmi_listen() from public,anon,authenticated,service_role;
grant execute on function private.tmi_listen() to authenticated;
create policy tmi_device_signals on realtime.messages for select to authenticated using (
    extension='broadcast' and (select realtime.topic())='tmi:'||(select auth.uid())::text
    and topic=(select realtime.topic()) and (select private.tmi_listen())
);
create function private.tmi_ping(k uuid) returns void language plpgsql security definer set search_path='' as $$
begin
    if k is not null then perform realtime.send('{"v":1}'::jsonb,'changed','tmi:'||k::text,true); end if;
exception when others then
    -- Delivery is best effort. Rollback of the outer transaction also rolls back
    -- successful sends. A notification outage must never roll back a payment.
    return;
end $$;
create function private.tmi_changed() returns trigger language plpgsql security definer set search_path='' as $$
declare who uuid;
begin
    if tg_table_name='tmi_wallet_gifts' then
        select owner_id into who from private.tmi_origins where uid=new.user_id;
        if who is null then perform private.tmi_ping(new.user_id);
        else perform private.tmi_credit(who,new.user_id); end if;
        return null;
    end if;
    who:=new.owner_id;
    if tg_table_name='tmi_devices' and tg_op='UPDATE' then
        if old.active and (not new.active or old.uid is distinct from new.uid) then
            perform private.tmi_ping(old.uid);
        end if;
    end if;
    -- A writer already receives the committed snapshot. Administrative grants
    -- have no device uid and still invalidate every signed-in device.
    perform private.tmi_ping(uid) from private.tmi_devices
      where owner_id=who and active and uid is not null and uid is distinct from auth.uid();
    return null;
end $$;
revoke all on function private.tmi_ping(uuid), private.tmi_changed() from public,anon,authenticated,service_role;
create trigger tmi_new_gift after insert on private.tmi_wallet_gifts for each row execute function private.tmi_changed();
create trigger tmi_new_credit after insert on private.tmi_credits for each row execute function private.tmi_changed();
create trigger tmi_paid after insert on private.tmi_purchases for each row when (new.cost>0) execute function private.tmi_changed();
create trigger tmi_device_joined after insert on private.tmi_devices for each row execute function private.tmi_changed();
create trigger tmi_device_changed after update on private.tmi_devices for each row
    when ((old.active,old.uid,old.label) is distinct from (new.active,new.uid,new.label))
    execute function private.tmi_changed();
create trigger tmi_profile_changed after update on private.tmi_accounts for each row
    when ((old.profile_version,old.profile_device,old.rings) is distinct from (new.profile_version,new.profile_device,new.rings))
    execute function private.tmi_changed();

-- The character's purse can only be funded by a confirmed purchase.
-- No model gets spending authority over the player's wallet. One decision
-- per transfer, paid in full from the purse, recorded in the same transaction.
create function private.tmi_allowance(who uuid, chan text, amount bigint) returns void
language plpgsql security definer set search_path='' as $$
declare p jsonb; saved bigint; choice text; price bigint; reserve bigint; received bigint; bought int;
    stocks jsonb; special text; target text; gifts bigint; bonus integer; next_bonus integer;
begin
    select pockets->chan into p from private.tmi_accounts where owner_id=who for update;
    stocks:=coalesce(p->'items','{}'::jsonb);
    saved:=coalesce((p->>'saved')::bigint,0)+amount;
    received:=coalesce((p->>'received')::bigint,0)+amount;
    bought:=coalesce((p->>'bought')::int,0);
    gifts:=coalesce((p->>'gifts')::bigint,0)+1;
    select count(*) filter (where g<=gifts),min(g) filter (where g>gifts)
        into bonus,next_bonus from unnest(array[1,2,4,7,11,17,25,36,50,70]) g;
    -- Their next choice depends on what they have already bought.
    -- The third purchase breaks the routine. Never read a prompt or spend
    -- from the user's available balance to make up a shortfall.
    choice:=case chan when 'claude' then 'book' when 'codex' then 'coffee' else 'fruit' end;
    reserve:=case chan when 'claude' then 200000 when 'codex' then 100000 else 0 end;
    special:=case chan when 'claude' then 'longjing' when 'codex' then 'milk' else 'snack' end;
    if bought%3=2 then choice:=special; end if;
    price:=private.tmi_price(choice);
    if saved>=price+reserve then
        saved:=saved-price; bought:=bought+1;
        stocks:=jsonb_set(stocks,array[choice],to_jsonb(coalesce((stocks->>choice)::int,0)+1));
    else choice:='save'; end if;
    target:=case when bought%3=2 then special when chan='claude' then 'book'
                 when chan='codex' then 'coffee' else 'fruit' end;
    update private.tmi_accounts set pockets=jsonb_set(pockets,array[chan],jsonb_build_object(
        'saved',saved,'received',received,'spent',received-saved,'bought',bought,'last',choice,'items',stocks,
        'next',target,'need',greatest(0,private.tmi_price(target)+reserve-saved),
        'gifts',gifts,'to_bonus',coalesce(next_bonus-gifts,0),'affection',bonus)) where owner_id=who;
end $$;
revoke all on function private.tmi_allowance(uuid,text,bigint) from public,anon,authenticated,service_role;

create function private.tmi_redeem(ticket text, installation_id uuid, device_name text, os_name text,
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
begin
    if total is null or total not between 0 and 9007199254740991 or local_spent is null
       or local_spent not between 0 and total or houses is null or cardinality(houses)>3
       or exists(select 1 from unnest(houses) h where h is null or h not in (1,2,3))
       or cardinality(houses)<>(select count(distinct h) from unnest(houses) h)
       or jsonb_typeof(gift_spending) is distinct from 'object' then raise exception 'invalid_snapshot'; end if;
    insert into private.tmi_accounts(owner_id) values(who) on conflict do nothing;
    if found then perform private.tmi_edit_profile(who,initial_profile,1); end if;
    perform 1 from private.tmi_accounts where owner_id=who for update;
    select * into prior from private.tmi_origins where uid=k;
    if found and prior.owner_id is distinct from who then raise exception 'other_account'; end if;
    select * into d from private.tmi_devices where owner_id=who and
        (case when prior.uid is not null then id=prior.device_id else installation=installation_id end) for update;
    if not found then
        if (select count(*) from private.tmi_devices where owner_id=who and active)>=32 then
            raise exception 'device_limit';
        end if;
        insert into private.tmi_devices(owner_id,installation,uid,label,platform)
            values(who,installation_id,k,btrim(device_name),os_name) returning * into d;
    else
        if d.uid is distinct from k then carried:=d.withheld; end if;
        if not d.active and (select count(*) from private.tmi_devices where owner_id=who and active)>=32 then
            raise exception 'device_limit';
        end if;
        update private.tmi_devices set uid=k, active=true, label=btrim(device_name), platform=os_name,last_sync=now()
            where id=d.id returning * into d;
    end if;
    insert into private.tmi_origins values(k,who,d.id) on conflict(uid) do nothing;
    -- First sync is private from the very first statement. Keep 0016/0033 in
    -- the write path, never reset held tokens or replace a valid nickname.
    insert into public.leaderboard(user_id,username,score)
        values(k,'Anonymous#'||left(encode(extensions.digest(k::text,'sha1'),'hex'),4),greatest(total,d.earned))
        on conflict(user_id) do update set score=greatest(total,d.earned,leaderboard.raw_score)
          where leaderboard.raw_score<greatest(total,d.earned);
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
    update private.tmi_devices set earned=greatest(earned,earned_now),shown=shown_now,withheld=held_now where id=d.id;
    insert into public.tmi_wallet_balances as w(user_id,earned_tokens,spent_tokens)
        values(k,earned_now,local_spent) on conflict(user_id) do update set
        earned_tokens=greatest(w.earned_tokens,excluded.earned_tokens),
        spent_tokens=greatest(w.spent_tokens,excluded.spent_tokens) returning spent_tokens into old_spend;
    if exists(select 1 from private.tmi_wallet_gifts g where g.user_id=k and gift_spending ? g.id::text
          and case when (gift_spending->>g.id::text) ~ '^[0-9]{1,16}$'
                   then (gift_spending->>g.id::text)::bigint>g.tokens else true end)
       then raise exception 'invalid_snapshot'; end if;
    update private.tmi_wallet_gifts g set spent=greatest(g.spent,(gift_spending->>g.id::text)::bigint),
        acknowledged_at=coalesce(g.acknowledged_at,now()) where g.user_id=k;
    perform private.tmi_credit(who,k);
    -- Previously spent gifts may have paid for a local home. Keep that
    -- component across a credential replacement, without reissuing the gift.
    update private.tmi_devices set legacy_gifts=greatest(legacy_gifts,coalesce(
        (select sum(spent) from private.tmi_wallet_gifts where user_id=k),0))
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
    snap:=private.tmi_snapshot(who,k);
    if (snap->>'spent')::numeric>(snap->>'earned')::numeric+(snap->>'gifted')::numeric then
        raise exception 'invalid_snapshot';
    end if;
    return snap;
end $$;

create function private.tmi_account_state() returns jsonb language plpgsql security definer set search_path = '' as $$
declare who uuid:=private.tmi_member();
begin
    perform private.tmi_credit(who,auth.uid());
    return private.tmi_snapshot(who,auth.uid());
end $$;

create function private.tmi_house_buy(purchase_id uuid,item text,qty int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    who uuid:=private.tmi_member();
    did uuid;
    prior private.tmi_purchases;
    price bigint:=private.tmi_price($2);
    snap jsonb;
begin
    if price is null or $1 is null or $3 is null or $3 not between 1 and 5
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
    -- The account lock serializes all machines. An idempotent replay above
    -- succeeds even after the final slot was used. Never trust the client's clock.
    if left($2,7)='pocket_' and coalesce((snap->'gift_counts'->>substr($2,8))::int,0)>=(snap->>'gift_limit')::int
        then raise exception 'gift_limit'; end if;
    if (snap->>'available')::numeric<price*$3 then raise exception 'insufficient_funds'; end if;
    insert into private.tmi_purchases(owner_id,purchase_id,device_id,item,qty,cost,created_at)
        values(who,$1,did,$2,$3,price*$3,statement_timestamp());
    if left($2,7)='pocket_' then perform private.tmi_allowance(who,substr($2,8),price*$3); end if;
    return private.tmi_snapshot(who,auth.uid());
end $$;


-- Resolve a lost response without ever charging a request that did not land.
-- Serialize with house_buy. A zero-cost tombstone also rejects a late POST.
create function private.tmi_resolve_order(purchase_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=private.tmi_member(); me uuid; paid boolean;
begin
    perform 1 from private.tmi_accounts where owner_id=who for update;
    select id into me from private.tmi_devices where uid=auth.uid() and active and owner_id=who;
    if me is null then raise exception 'device_removed'; end if;
    if $1 is null then raise exception 'purchase_conflict'; end if;
    if not exists(select 1 from private.tmi_purchases p where p.owner_id=who and p.purchase_id=$1) then
        if (select count(*) from private.tmi_purchases p where p.owner_id=who and p.item='cancelled'
                and p.created_at>=now()-interval '1 hour')>=60 then raise exception 'rate'; end if;
        insert into private.tmi_purchases(owner_id,purchase_id,device_id,item,qty,cost)
            values(who,$1,me,'cancelled',1,0);
    end if;
    select p.cost>0 and p.device_id=me into paid from private.tmi_purchases p
        where p.owner_id=who and p.purchase_id=$1;
    return jsonb_build_object('paid',paid,'state',private.tmi_snapshot(who,auth.uid()));
end $$;

create function private.tmi_manage(action text,device_id uuid default null,device_name text default null,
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

-- An atomic, re-authenticated self-delete. Never accept an account ID or list
-- of users from the caller. Clear non-FK history and remove anonymous auth
-- identities in the same transaction so their old rows cannot become public.
create function private.tmi_delete_account(ticket text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare who uuid:=private.tmi_live_email(); k uuid:=private.tmi_take_ticket(ticket); uids uuid[];
begin
    perform 1 from private.tmi_accounts where owner_id=who for update;
    if not exists(select 1 from private.tmi_devices where uid=k and active and owner_id=who) then
        raise exception 'other_account'; end if;
    select array_agg(uid) into uids from private.tmi_origins where owner_id=who;
    if exists(select 1 from auth.users where id=any(uids) and not is_anonymous) then
        raise exception 'identity_changed'; end if;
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
    return jsonb_build_object('deleted',true);
end $$;

revoke all on function private.tmi_live_email(), private.tmi_member(), private.tmi_price(text),
    private.tmi_snapshot(uuid,uuid), private.tmi_capture(), private.tmi_take_ticket(text), private.tmi_credit(uuid,uuid)
    from public,anon,authenticated,service_role;

-- The Data API exposes invoker entry points only. The restricted helpers
-- recheck the signed identity and session, independent of the caller's role.
create function public.tmi_create_ticket() returns text
language sql security invoker set search_path='' as $$
    select private.tmi_create_ticket();
$$;
create function public.tmi_redeem(ticket text, installation_id uuid, device_name text, os_name text,
    total bigint, local_spent bigint, houses int[], gift_spending jsonb, initial_profile jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$
    select private.tmi_redeem($1,$2,$3,$4,$5,$6,$7,$8,$9);
$$;
create function public.tmi_account_state() returns jsonb
language sql security invoker set search_path='' as $$
    select private.tmi_account_state();
$$;
create function public.tmi_house_buy(purchase_id uuid,item text,qty int) returns jsonb
language sql security invoker set search_path='' as $$
    select private.tmi_house_buy($1,$2,$3);
$$;
create function public.tmi_resolve_order(purchase_id uuid) returns jsonb
language sql security invoker set search_path='' as $$
    select private.tmi_resolve_order($1);
$$;
create function public.tmi_manage(action text,device_id uuid default null,device_name text default null,
    profile_delta jsonb default null, expected_rev bigint default null) returns jsonb
language sql security invoker set search_path='' as $$
    select private.tmi_manage($1,$2,$3,$4,$5);
$$;
create function public.tmi_delete_account(ticket text) returns jsonb
language sql security invoker set search_path='' as $$
    select private.tmi_delete_account($1);
$$;
revoke all on function private.tmi_create_ticket(),
    private.tmi_redeem(text,uuid,text,text,bigint,bigint,int[],jsonb,jsonb),
    private.tmi_account_state(),
    private.tmi_house_buy(uuid,text,int),
    private.tmi_resolve_order(uuid),
    private.tmi_manage(text,uuid,text,jsonb,bigint),
    private.tmi_delete_account(text) from public,anon,authenticated,service_role;
revoke all on function public.tmi_create_ticket(),
    public.tmi_redeem(text,uuid,text,text,bigint,bigint,int[],jsonb,jsonb),
    public.tmi_account_state(),
    public.tmi_house_buy(uuid,text,int),
    public.tmi_resolve_order(uuid),
    public.tmi_manage(text,uuid,text,jsonb,bigint),
    public.tmi_delete_account(text) from public,anon,authenticated,service_role;
grant execute on function private.tmi_create_ticket(),
    private.tmi_redeem(text,uuid,text,text,bigint,bigint,int[],jsonb,jsonb),
    private.tmi_account_state(),
    private.tmi_house_buy(uuid,text,int),
    private.tmi_resolve_order(uuid),
    private.tmi_manage(text,uuid,text,jsonb,bigint),
    private.tmi_delete_account(text) to authenticated;
grant execute on function public.tmi_create_ticket(),
    public.tmi_redeem(text,uuid,text,text,bigint,bigint,int[],jsonb,jsonb),
    public.tmi_account_state(),
    public.tmi_house_buy(uuid,text,int),
    public.tmi_resolve_order(uuid),
    public.tmi_manage(text,uuid,text,jsonb,bigint),
    public.tmi_delete_account(text) to authenticated;
notify pgrst,'reload schema';
commit;
