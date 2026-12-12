-- TMI. Run transactionally after 20261210144830, and after 20261212010000 if present.
-- Old guests return to the public board, new guests stay out. A guest row that
-- is in public.leaderboard when this first runs, and is not linked to any
-- account, joins private.tmi_legacy_guests. Rows created later never join, so a
-- re-run cannot let new guests in either. A listed guest shows 0.1.4's public
-- row: its current score (holds already taken out), the capped 30-day gain, its
-- tree, and project text behind private.project_visible. Banned guests stay
-- hidden. Every surface keys a guest by its leaderboard row id, never the auth
-- uid. The project image is withheld for the same reason: its object name is
-- the auth uid. Once a guest identity is linked to an account it only counts
-- through that account, published or not. Account rows are unchanged.
set local lock_timeout='3s';
select pg_advisory_xact_lock(hashtextextended('tmi/auth/device-ledger',0));
-- Accept the 20261210144830 bodies, or this migration's own on a re-run.
do $preflight$
begin
    if coalesce((select md5(prosrc) from pg_proc where oid='private.tmi_rankings(uuid)'::regprocedure),'')
           not in ('fb2a66339e1d9ebd64d9b1483a832634','281e76d7c70a08c61ff5f895cf405a17')
       or coalesce((select md5(prosrc) from pg_proc where oid='private.tmi_models()'::regprocedure),'')
           not in ('a93dcdd976fb695a48e4e8947599bd3c','79a78fd18ce543d60199ab4bd820a328')
       or coalesce((select md5(prosrc) from pg_proc where oid='private.tmi_usage(uuid)'::regprocedure),'')
           not in ('eaa4384691077fff4730957f2a33061b','3c65ebe9af0525502c70a6aac47845ae')
       then raise exception 'TMI public projection has changed. Rebase the legacy guest migration.'; end if;
end $preflight$;

-- The snapshot is taken once, by the run that creates the table.
do $snapshot$
begin
    if to_regclass('private.tmi_legacy_guests') is null then
        create table private.tmi_legacy_guests (
            user_id uuid primary key references auth.users(id) on delete cascade
        );
        insert into private.tmi_legacy_guests(user_id)
            select l.user_id from public.leaderboard l
             where not exists(select 1 from private.tmi_origins o where o.uid=l.user_id);
    end if;
end $snapshot$;
alter table private.tmi_legacy_guests enable row level security;
revoke all on private.tmi_legacy_guests from public,anon,authenticated,service_role;

-- Guests first, with 0.1.4's columns. The account half is 20261210144830's, unchanged.
create or replace function private.tmi_rankings(player_id uuid default null) returns table (
    id uuid, user_id uuid, username text, score bigint, stage_index smallint, tree text, region text,
    trees jsonb, created_at timestamptz, updated_at timestamptz, project_name text,
    project_desc text, project_url text, project_image text, recent_score bigint, main_chan text, ring_stage int
) language sql stable security definer set search_path='' as $$
    with people as (
       select l.id,l.id as user_id,l.username,l.score,l.stage_index,l.tree,l.region,l.trees,l.created_at,l.updated_at,
              l.project_name,l.project_desc,l.project_url,null::text as project_image,private.recent_gain(l.user_id) as recent_score,
              private.project_visible(l.user_id) as ok,null::text as main_chan,null::int as ring_stage
         from private.tmi_legacy_guests g join public.leaderboard l on l.user_id=g.user_id
        where (player_id is null or l.id=player_id) and private.tmi_guest(l.user_id) and not public.is_banned(l.user_id)
       union all
       select a.public_id as id,a.public_id as user_id,a.username,s.total as score,l.stage_index,l.tree,a.region,l.trees,a.created_at,s.latest as updated_at,
              l.project_name,l.project_desc,l.project_url,null::text as project_image,s.recent as recent_score,
              private.project_visible(l.user_id) as ok,a.main_chan,a.ring_stage
         from private.tmi_accounts a
         join private.tmi_devices d on d.id=a.profile_device and d.owner_id=a.owner_id
         join public.leaderboard l on l.user_id=d.uid
         cross join lateral (
             select sum(x.shown)::bigint total, max(x.last_sync) latest,
                    sum(least(x.shown,private.recent_gain(x.uid)))::bigint recent
               from private.tmi_devices x where x.owner_id=a.owner_id
         ) s where (player_id is null or a.public_id=player_id) and private.tmi_published(a.owner_id)
    )
    select p.id,p.user_id,p.username,p.score,p.stage_index,p.tree,p.region,p.trees,p.created_at,p.updated_at,
           case when v.ok then p.project_name end, case when v.ok then p.project_desc end,
           case when v.ok then p.project_url end, case when v.ok then p.project_image end,p.recent_score,p.main_chan,p.ring_stage
      from people p cross join lateral (select p.ok and nullif(btrim(p.project_name),'') is not null ok) v;
$$;

-- Value per player. A guest's price is scaled by its own hold ratio, as in 0017.
create or replace function private.tmi_models() returns table (
    user_id uuid, provider text, model text, tokens bigint, usd numeric, estimated numeric, unpriced numeric
) language sql stable security definer set search_path='' as $$
    with per_device as (
      select l.id player,m.provider,m.model,m.tokens,
           (m.input*p.input + m.output*p.output + m.cache_read*p.cache_read
            + m.cache_write_5m*p.cache_write_5m + m.cache_write_1h*p.cache_write_1h)
              / 1000000.0 * private.hold_ratio(m.user_id) amount,p.exact
        from private.tmi_legacy_guests g
        join public.leaderboard l on l.user_id=g.user_id
        join public.leaderboard_models m on m.user_id=l.user_id
        left join lateral private.resolve_price(m.model) p on true
       where private.tmi_guest(l.user_id) and not public.is_banned(l.user_id)
      union all
      select a.public_id player,m.provider,m.model,m.tokens,
           (m.input*p.input + m.output*p.output + m.cache_read*p.cache_read
            + m.cache_write_5m*p.cache_write_5m + m.cache_write_1h*p.cache_write_1h)
              / 1000000.0 * private.hold_ratio(m.user_id) amount,p.exact
        from public.leaderboard_models m
        join private.tmi_devices d on d.uid=m.user_id
        join private.tmi_accounts a using(owner_id)
        left join lateral private.resolve_price(m.model) p on true
       where d.history_slot and d.board_floor=0 and private.tmi_published(a.owner_id)
    )
    select x.player,x.provider,x.model,sum(x.tokens)::bigint,coalesce(sum(x.amount),0),
           coalesce(sum(x.amount) filter (where not x.exact),0),
           coalesce(sum(x.tokens) filter(where x.amount is null),0)
    from per_device x group by x.player,x.provider,x.model;
$$;

-- Raw tokens per player, unscaled as in 0021. Guests match a player page by row id.
create or replace function private.tmi_usage(player_id uuid default null) returns table(
    user_id uuid, provider text, model text, tokens bigint
) language sql stable security definer set search_path='' as $$
    with visible as (
        select l.id player,m.provider,m.model,m.tokens
          from private.tmi_legacy_guests g
          join public.leaderboard l on l.user_id=g.user_id
          join public.leaderboard_models m on m.user_id=l.user_id
         where (player_id is null or l.id=player_id)
           and private.tmi_guest(l.user_id) and not public.is_banned(l.user_id)
        union all
        select a.public_id player, m.provider,m.model,m.tokens
          from public.leaderboard_models m
          join private.tmi_devices d on d.uid=m.user_id
          join private.tmi_accounts a using(owner_id)
         where (player_id is null or a.public_id=player_id)
           and d.history_slot and d.board_floor=0 and private.tmi_published(a.owner_id)
    ), vendors as materialized (
        select v.model, (select p.provider from public.model_prices p
                           where private.price_key(p.model)=private.price_key(v.model)
                           order by p.model limit 1) as resolved
        from (select distinct x.model from visible x) v
    )
    select x.player,coalesce(v.resolved,x.provider),x.model,sum(x.tokens)::bigint
      from visible x join vendors v on v.model=x.model group by 1,2,3;
$$;

-- Same grants as 0038. The views, stats and player RPCs read these three.
revoke all on function private.tmi_rankings(uuid),private.tmi_models(),private.tmi_usage(uuid) from public,anon,authenticated,service_role;
grant execute on function private.tmi_rankings(uuid),private.tmi_models(),private.tmi_usage(uuid) to anon,authenticated,service_role;
notify pgrst,'reload schema';
