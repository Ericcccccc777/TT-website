-- Migration: 0033_leaderboard_trusted
--
-- 「信任账号」:管理员确认是真人在用的账号,同步上来的增量不再被 0016 自动扣留;
-- 把一个账号标成信任的那一刻,顺带把它已经被扣着的增量全部放回公开分。
--
-- ── 为什么要这个 ────────────────────────────────────────────────────────────────
-- 0016 的 peak / rate 两条线是 2026-08 按当时 20 个账号标定的:诚实账号最高每小时
-- 3.37 亿,所以划在每小时 4 亿、每 5 分钟 7500 万。两个月后开发者自己的账号(多会话
-- 并行 + 大量 cache 读)早就越过了这两条线 —— 2026-10-25 用本机日志按同样的规则重放:
-- 8 月以来 897 次同步里 101 次会被扣、约 320 亿 token,每次同步速率的 p90 已到每小时
-- 4.3 亿、最高 19 亿,最大的 5 分钟桶 p99 1.4 亿、最高 2.48 亿。线上实际扣了约 250 亿
-- (原始分 1121.8 亿,公开分 872.3 亿)。
--
-- 诚实的重度用户和 0016 记录的那次授权作弊(每小时最高 8.6 亿)在速率上已经分不开了。
-- 全站放宽阈值等于把 peak / rate 两条规则一起作废;所以不动阈值,改成由人担保:
-- 管理员确认过的账号免扣,其他账号照旧按 0016 判。
--
-- ── 怎么接进去 ──────────────────────────────────────────────────────────────────
-- 0016 只有两个地方会决定扣不扣:capture_leaderboard_history_update(每次同步)和
-- capture_leaderboard_history_insert(删了行又重新加入)。两处都在算出扣留理由之后
-- 加一句:账号在信任名单上,就把理由清空。history 照常写,所以 ranger 页上每次同步
-- 都还在,只是不再标成扣留。0016 那次性的回填早就跑完了,没有别的地方会重新判。
--
-- 这两个函数要整段重写。线上如果在 SQL Editor 里手工改过它们,直接覆盖会把那个改动
-- 冲掉,所以下面先比对线上函数体的 md5:只认两个指纹 —— 0016 的原样、本迁移打过补丁的
-- 样子(重跑时)。别的一律整段报错退出,什么都不改;只认关键字的话,一个留着那一行、
-- 别处又手工改过的版本会被重跑悄悄冲掉(Codex 审查)。
--
-- ── 管理员怎么用 ────────────────────────────────────────────────────────────────
--   select * from public.trust_leaderboard_account('<user_id>', '<署名>');
--       加进名单 + 放回这个账号所有还被扣着的增量;返回放回了几笔、多少 token、
--       当初按什么理由扣的(放回以后这些事件就标成「已裁决」,理由只剩 history 里能查)
--   select public.untrust_leaderboard_account('<user_id>');
--       移出名单。已经放回的不会重新扣(要扣就在 ranger 页逐条点「扣留」),之后的同步
--       重新按 0016 判。
-- 两个函数都先锁住 public.leaderboard(只挡写、不挡读,一两秒),和正在跑的同步排好先后。
-- 三者关系(score = raw_score − held_tokens)没有变:信任只决定一笔增量进不进 held_tokens,
-- 放回走的是 0016 现成的 release。所以近 30 天榜的封顶(0032 的 private.recent_gain)
-- 不用改 —— 放回让 score 回升,封顶跟着回来。
-- 两个函数都只给 service_role(和 SQL Editor 里的 postgres)。名单放在 private 模式,
-- PostgREST 不暴露它,匿名用户查不到谁被信任了。
--
-- ⚠️ 需在 Supabase SQL Editor 手动执行。幂等,可重复跑。假设 0001–0032 已应用。
-- SQL Editor 整段一个事务、不显示 NOTICE:任何一步报错全部回滚,结果看最后那条 select。

-- ── 0. 先确认线上的两个入口还是仓库里 0016 的样子 ─────────────────────────────────
do $guard$
declare
  f      record;
  v_ok   text[];
begin
  for f in
    select p.proname, md5(p.prosrc) as h
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('capture_leaderboard_history_update', 'capture_leaderboard_history_insert')
  loop
    -- {0016 原样, 0033 补丁版} 函数体的 md5(在本机按 0001–0032 建库后取的)
    v_ok := case f.proname
              when 'capture_leaderboard_history_update'
                then array['90abd825c0ce70450e375802363b92a6', 'f9fbc293d1a1564e05b5ce0f032d97af']
              else array['fb3548a975ff173f7641cc95a8692ce3', '3e4cad2c257cc94a630d9c258505716f']
            end;
    if not (f.h = any (v_ok)) then
      raise exception '线上的 public.% 既不是仓库里 0016 的原样、也不是 0033 打过补丁的样子(可能在 SQL Editor 里手工改过)。为了不把那个改动冲掉,本迁移什么都没改。请把 select prosrc from pg_proc where proname = ''%'' 的结果交给维护者合并后再跑。',
        f.proname, f.proname;
    end if;
  end loop;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('capture_leaderboard_history_update', 'capture_leaderboard_history_insert')) <> 2 then
    raise exception '找不到 0016 的两个入库触发器函数 —— 先跑 0016 再跑本迁移';
  end if;
end
$guard$;

-- ── 1. 名单 ────────────────────────────────────────────────────────────────────
-- 不挂外键到 leaderboard:玩家退出排行榜会删行,重新加入时信任应该还在。
create schema if not exists private;

create table if not exists private.leaderboard_trusted (
  user_id    uuid primary key,
  decided_by text not null,
  decided_at timestamptz not null default now()
);

alter table private.leaderboard_trusted enable row level security;   -- 没有 policy = 只有绕过 RLS 的角色能碰
revoke all on private.leaderboard_trusted from public, anon, authenticated;
grant select, insert, update, delete on private.leaderboard_trusted to service_role;

create or replace function private.is_trusted(p_user_id uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select exists (select 1 from private.leaderboard_trusted t where t.user_id = p_user_id);
$$;

revoke all on function private.is_trusted(uuid) from public;
grant execute on function private.is_trusted(uuid) to service_role;

-- ── 2. 两个入口:算出理由之后,信任账号一律清空 ────────────────────────────────────
-- 函数体是 0016 的原样,只在 v_why 算完之后多了四行(搜「0033」)。
create or replace function public.capture_leaderboard_history_update()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_raw_new bigint := new.score;      -- the client wrote its own total here
  v_raw_old bigint := coalesce(old.raw_score, old.score, 0);
  v_delta   bigint;
  v_why     text[];
  v_prev_at timestamptz;
begin
  -- An admin adjustment writes `score` directly and must not be mistaken for a
  -- client sync. release/hold set this for the duration of their statement.
  if coalesce(current_setting('tokenforest.admin_adjust', true), '') = '1' then
    return new;
  end if;

  v_delta := v_raw_new - v_raw_old;

  if v_delta <> 0 then
    select h.at into v_prev_at
    from public.leaderboard_history h
    where h.user_id = new.user_id order by h.id desc limit 1;

    v_why := private.hold_reasons(
      new.bkt_max, new.bkt_n, new.bkt_sum, v_delta, false,
      case when v_prev_at is null then null
           else extract(epoch from (now() - v_prev_at)) end,
      private.window_load(new.user_id, new.bkt_n));
    -- 0033:管理员标过「信任」的账号照常记 history,但一分都不扣
    if private.is_trusted(new.user_id) then
      v_why := '{}'::text[];
    end if;

    insert into public.leaderboard_history
      (user_id, old_score, new_score, delta, true_delta, reason,
       bkt_n, bkt_max, bkt_sum, bkt_span, app_version,
       quarantined, hold_reasons)
    values
      (new.user_id, v_raw_old, v_raw_new, v_delta, v_delta, 'update',
       new.bkt_n, new.bkt_max, new.bkt_sum, new.bkt_span, new.app_version,
       array_length(v_why, 1) is not null,
       case when array_length(v_why, 1) is null then null else v_why end);

  end if;

  -- Base on OLD, never on NEW: the BEFORE INSERT trigger has already overwritten
  -- new.held_tokens on the upsert path, and its rebuilt value must not be added
  -- to on top of itself.
  new.held_tokens := coalesce(old.held_tokens, 0)
                   + case when array_length(v_why, 1) is not null and v_delta > 0
                          then v_delta else 0 end;
  new.raw_score := v_raw_new;
  new.score     := greatest(v_raw_new - new.held_tokens, 0);

  -- Consume the evidence (0010's reasoning, unchanged): the live row must never
  -- carry a summary at rest, or a later change that did not refresh it would get
  -- this one stapled to its delta.
  new.bkt_n := null;
  new.bkt_max := null;
  new.bkt_sum := null;
  new.bkt_span := null;

  return new;   -- BEFORE trigger: returning NULL would CANCEL the write.
end;
$$;

create or replace function public.capture_leaderboard_history_insert()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_prev    bigint;
  v_delta   bigint;
  v_why     text[];
  v_prev_at timestamptz;
begin
  select h.new_score into v_prev
  from public.leaderboard_history h
  where h.user_id = new.user_id
  order by h.id desc
  limit 1;

  select h.at into v_prev_at
  from public.leaderboard_history h
  where h.user_id = new.user_id order by h.id desc limit 1;

  v_delta := new.raw_score - coalesce(v_prev, 0);
  v_why := case when v_prev is null then '{}'::text[]
                else private.hold_reasons(
                  new.bkt_max, new.bkt_n, new.bkt_sum, v_delta, true,
                  case when v_prev_at is null then null
                       else extract(epoch from (now() - v_prev_at)) end,
                  private.window_load(new.user_id, new.bkt_n)) end;
  -- 0033:管理员标过「信任」的账号照常记 history,但一分都不扣
  if private.is_trusted(new.user_id) then
    v_why := '{}'::text[];
  end if;

  insert into public.leaderboard_history
    (user_id, old_score, new_score, delta, true_delta, reason,
     bkt_n, bkt_max, bkt_sum, bkt_span, app_version,
     quarantined, hold_reasons)
  values
    (new.user_id, v_prev, new.raw_score, new.raw_score, v_delta, 'insert',
     new.bkt_n, new.bkt_max, new.bkt_sum, new.bkt_span, new.app_version,
     array_length(v_why, 1) is not null,
     case when array_length(v_why, 1) is null then null else v_why end);

  -- Always run, not only when holding: the BEFORE INSERT trigger deliberately
  -- leaves `score` at the raw figure, and a re-entry may already carry rebuilt
  -- holds that must be applied even when this event itself is clean.
  -- The guard is mandatory — this UPDATE touches `score`, and without it the
  -- BEFORE UPDATE capture would read the reduced figure as a fresh client total,
  -- write a bogus negative event and subtract the hold twice.
  perform set_config('tokenforest.admin_adjust', '1', true);
  update public.leaderboard
     set held_tokens = held_tokens
                     + case when array_length(v_why, 1) is not null and v_delta > 0
                            then v_delta else 0 end,
         score = greatest(raw_score - (held_tokens
                     + case when array_length(v_why, 1) is not null and v_delta > 0
                            then v_delta else 0 end), 0)
   where user_id = new.user_id;
  perform set_config('tokenforest.admin_adjust', '0', true);

  return null;   -- AFTER trigger
end;
$$;

-- ── 3. 管理员的两个动作 ────────────────────────────────────────────────────────────
create or replace function public.trust_leaderboard_account(p_user_id uuid, p_admin text)
  returns table (released_events integer, released_tokens bigint, held_for jsonb,
                 first_held timestamptz, last_held timestamptz,
                 public_score bigint, raw_total bigint, still_held bigint)
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_n      integer := 0;
  v_tokens bigint := 0;
  v_why    jsonb;
  v_first  timestamptz;
  v_last   timestamptz;
  ev       record;
begin
  if p_user_id is null or coalesce(btrim(p_admin), '') = '' then
    raise exception 'trust_leaderboard_account 要给账号 user_id 和管理员署名';
  end if;

  -- 和同步排好先后(Codex 审查):不锁的话,一次正在跑的同步看不到还没提交的信任,照样扣下
  -- 一笔,而下面的放回清单已经列完了,这笔就漏了 —— 账号标了信任,却还扣着。
  -- SHARE ROW EXCLUSIVE 和写入用的 ROW EXCLUSIVE 互斥:已经在写的同步先提交,新的同步等
  -- 本事务提交、看得到信任再进来。锁整张表而不是这一行,是因为玩家眼下可能不在榜上
  -- (退出了),那时没有行可锁,而重新加入走的是 INSERT。管理员偶尔点一下,挡一两秒。
  lock table public.leaderboard in share row exclusive mode;

  insert into private.leaderboard_trusted (user_id, decided_by)
  values (p_user_id, p_admin)
  on conflict (user_id) do update
    set decided_by = excluded.decided_by, decided_at = now();

  -- 先记下当初为什么扣:放回以后这些事件标成已裁决,返回值里就是最后一次能一眼看到
  select coalesce(jsonb_object_agg(t.why, t.n), '{}'::jsonb)
    into v_why
  from (select x.why, count(*) as n
        from public.leaderboard_history h
        cross join lateral unnest(coalesce(h.hold_reasons, array['manual'])) as x(why)
        where h.user_id = p_user_id and h.quarantined
        group by x.why) t;

  select min(h.at), max(h.at) into v_first, v_last
  from public.leaderboard_history h
  where h.user_id = p_user_id and h.quarantined;

  -- 逐条走 0016 现成的放回:每条按自己的增量减 held_tokens,并标上署名
  for ev in
    select h.id, greatest(coalesce(h.true_delta, h.delta), 0) as d
    from public.leaderboard_history h
    where h.user_id = p_user_id and h.quarantined
    order by h.id
  loop
    perform public.release_leaderboard_event(ev.id, p_admin);
    v_n := v_n + 1;
    v_tokens := v_tokens + ev.d;
  end loop;

  return query
    select v_n, v_tokens, v_why, v_first, v_last, l.score, l.raw_score, l.held_tokens
    from public.leaderboard l
    where l.user_id = p_user_id;
  if not found then          -- 账号眼下不在榜上(退出了):名单照样记,分数列留空
    return query select v_n, v_tokens, v_why, v_first, v_last,
                        null::bigint, null::bigint, null::bigint;
  end if;
end;
$$;

create or replace function public.untrust_leaderboard_account(p_user_id uuid)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  -- 同上:本事务提交以后开始的同步一定重新按 0016 判
  lock table public.leaderboard in share row exclusive mode;
  delete from private.leaderboard_trusted where user_id = p_user_id;
  return found;
end;
$$;

revoke all on function public.trust_leaderboard_account(uuid, text) from public;
revoke all on function public.untrust_leaderboard_account(uuid) from public;
grant execute on function public.trust_leaderboard_account(uuid, text) to service_role;
grant execute on function public.untrust_leaderboard_account(uuid) to service_role;

notify pgrst, 'reload schema';

-- ── 结果(SQL Editor 只显示最后一条语句的结果) ──────────────────────────────────────
select
  (select count(*) from private.leaderboard_trusted)                       as "信任账号数",
  (select bool_and(position('private.is_trusted' in p.prosrc) > 0)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('capture_leaderboard_history_update',
                        'capture_leaderboard_history_insert'))            as "两个入口已接上",
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('trust_leaderboard_account', 'untrust_leaderboard_account')) as "管理函数数";
