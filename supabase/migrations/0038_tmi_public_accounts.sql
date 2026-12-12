-- Public projections. Never expose an account's auth uid, device identifiers,
-- private balances, installation IDs or old device-based image URLs.
begin;
set local lock_timeout='3s';
create function private.tmi_published(who uuid) returns boolean language sql stable security definer set search_path='' as $$
    select exists (select 1 from private.tmi_accounts a where a.owner_id=who and a.profile_device is not null)
       and not exists(select 1 from private.tmi_origins o where o.owner_id=who and public.is_banned(o.uid));
$$;
revoke all on function private.tmi_published(uuid) from public,anon,authenticated;

create function private.tmi_rankings(player_id uuid default null) returns table (
    id uuid, user_id uuid, username text, score bigint, stage_index smallint, tree text, region text,
    trees jsonb, created_at timestamptz, updated_at timestamptz, project_name text,
    project_desc text, project_url text, project_image text, recent_score bigint, main_chan text, ring_stage int
) language sql stable security definer set search_path='' as $$
    with people as (
       select l.id,l.user_id,l.username,l.score,l.stage_index,l.tree,l.region,l.trees,l.created_at,l.updated_at,
              l.project_name,l.project_desc,l.project_url,l.project_image,private.recent_gain(l.user_id) recent_score,
              private.project_visible(l.user_id) ok,null::text main_chan,null::int ring_stage
         from public.leaderboard l where (player_id is null or l.id=player_id) and private.tmi_guest(l.user_id) and not public.is_banned(l.user_id)
       union all
       select a.public_id,a.public_id,a.username,s.total,l.stage_index,l.tree,a.region,l.trees,a.created_at,s.latest,
              l.project_name,l.project_desc,l.project_url,null::text,s.recent,
              private.project_visible(l.user_id),a.main_chan,a.ring_stage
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

-- Fold devices before ranking by vendor or model. Weight each device's price
-- separately with 0017's hold ratio, without returning its identity or ratio.
create function private.tmi_models() returns table (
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
          or private.tmi_published(a.owner_id)
    )
    select x.player,x.provider,x.model,sum(x.tokens)::bigint,coalesce(sum(x.amount),0),
           coalesce(sum(x.amount) filter (where not x.exact),0),
           coalesce(sum(x.tokens) filter(where x.amount is null),0)
    from per_device x group by x.player,x.provider,x.model;
$$;
-- Usage and player reads never run pricing for unrelated models. Vendor
-- resolution uses only visible models, including account-only contributions.
create function private.tmi_usage(player_id uuid default null) returns table(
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
                or private.tmi_published(a.owner_id))
    ), vendors as materialized (
        select v.model, (select p.provider from public.model_prices p
                           where private.price_key(p.model)=private.price_key(v.model)
                           order by p.model limit 1) as resolved
        from (select distinct x.model from visible x) v
    )
    select x.player,coalesce(v.resolved,x.provider),x.model,sum(x.tokens)::bigint
      from visible x join vendors v on v.model=x.model group by 1,2,3;
$$;
revoke all on function private.tmi_rankings(uuid),private.tmi_models(),private.tmi_usage(uuid) from public;
grant execute on function private.tmi_rankings(uuid),private.tmi_models(),private.tmi_usage(uuid) to anon,authenticated,service_role;

create view public.tmi_rankings with (security_invoker=true) as select * from private.tmi_rankings();
create view public.tmi_models with (security_invoker=true) as
    select * from private.tmi_usage();
grant select on public.tmi_rankings,public.tmi_models to anon,authenticated,service_role;
create or replace view public.leaderboard_public with (security_invoker=true) as
    select id,username,score,stage_index,tree,region,trees,created_at,updated_at,
           project_name,project_desc,project_url,project_image,recent_score,main_chan,ring_stage from public.tmi_rankings;
create function public.tmi_player(player_id uuid) returns setof public.leaderboard_public
language sql security invoker stable strict set search_path='' as $$
    select id,username,score,stage_index,tree,region,trees,created_at,updated_at,
           project_name,project_desc,project_url,project_image,recent_score,main_chan,ring_stage
       from private.tmi_rankings($1);
$$;
create function public.tmi_player_models(player_id uuid) returns setof public.tmi_models
language sql security invoker stable strict set search_path='' as $$
    select * from private.tmi_usage($1);
$$;
revoke all on function public.tmi_player(uuid),public.tmi_player_models(uuid) from public;
grant execute on function public.tmi_player(uuid),public.tmi_player_models(uuid) to anon,authenticated,service_role;
create or replace function public.get_leaderboard_stats() returns table(total_trees bigint,total_tokens bigint)
language sql security invoker stable set search_path='' as $$
    select count(*),coalesce(sum(score),0)::bigint from private.tmi_rankings();
$$;
create or replace view public.leaderboard_value with (security_invoker=true) as
    select user_id,round(sum(usd),2) value_usd,round(sum(estimated),2) estimated_usd,sum(unpriced) unpriced_tokens
    from private.tmi_models() group by user_id;
create or replace view public.leaderboard_provider_usage with (security_invoker=true) as
    select m.provider,sum(m.tokens)::bigint tokens,
           count(distinct m.model)::int models,count(distinct m.user_id)::int players
      from public.tmi_models m group by 1;
create or replace view public.leaderboard_model_usage with (security_invoker=true) as
    select m.provider,m.model,sum(m.tokens)::bigint tokens,
           count(distinct m.user_id)::int players
      from public.tmi_models m group by 1,2;
create or replace view public.leaderboard_attribution with (security_invoker=true) as
    with t as (select user_id,sum(tokens) tokens from public.tmi_models group by user_id)
    select coalesce(sum(t.tokens),0)::bigint attributed_tokens,
           coalesce(sum(least(coalesce(t.tokens,0),l.score)),0)::bigint counted_tokens,
           coalesce(sum(l.score),0)::bigint lifetime_tokens,count(t.user_id)::int players_attributed,
           count(*)::int players_total from public.tmi_rankings l left join t using(user_id);
notify pgrst,'reload schema';
commit;
