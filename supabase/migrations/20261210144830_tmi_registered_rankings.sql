-- Public views, player RPCs, badges and aggregates share the same opt-in boundary.
-- Legacy device rows remain private: upgrades still need their receipts, origins,
-- evidence and gift balances. Direct table access cannot bypass the projection.
set local lock_timeout='3s';
alter policy leaderboard_select_public on public.leaderboard
    using ((select auth.uid())=user_id and not public.is_banned(user_id));
alter policy leaderboard_models_select_public on public.leaderboard_models
    using ((select auth.uid())=user_id and not public.is_banned(user_id));

create or replace function private.tmi_published(who uuid) returns boolean language sql stable security definer set search_path='' as $$
    select exists (select 1 from private.tmi_accounts a join auth.users u on u.id=a.owner_id
                   where a.owner_id=who and a.profile_device is not null and nullif(btrim(a.username),'') is not null
                     and u.is_anonymous is false and u.email_confirmed_at is not null and nullif(u.email,'') is not null)
       and not exists(select 1 from private.tmi_origins o where o.owner_id=who and public.is_banned(o.uid));
$$;

create or replace function private.tmi_rankings(player_id uuid default null) returns table (
    id uuid, user_id uuid, username text, score bigint, stage_index smallint, tree text, region text,
    trees jsonb, created_at timestamptz, updated_at timestamptz, project_name text,
    project_desc text, project_url text, project_image text, recent_score bigint, main_chan text, ring_stage int
) language sql stable security definer set search_path='' as $$
    with people as (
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

create or replace function private.tmi_models() returns table (
    user_id uuid, provider text, model text, tokens bigint, usd numeric, estimated numeric, unpriced numeric
) language sql stable security definer set search_path='' as $$
    with per_device as (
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

create or replace function private.tmi_usage(player_id uuid default null) returns table(
    user_id uuid, provider text, model text, tokens bigint
) language sql stable security definer set search_path='' as $$
    with visible as (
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

notify pgrst,'reload schema';
