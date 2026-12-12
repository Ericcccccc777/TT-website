-- TMI v0.1.4. The public leaderboard and old clients keep their existing API.
begin;

create table public.tmi_wallet_balances (
    user_id uuid primary key references public.leaderboard(user_id) on delete cascade,
    earned_tokens bigint not null check (earned_tokens >= 0),
    spent_tokens bigint not null check (spent_tokens between 0 and earned_tokens),
    available_tokens bigint generated always as (earned_tokens - spent_tokens) stored,
    updated_at timestamptz not null default now()
);
alter table public.tmi_wallet_balances enable row level security;
revoke all on public.tmi_wallet_balances from public, anon, authenticated;
grant select on public.tmi_wallet_balances to authenticated;
grant select on public.tmi_wallet_balances to service_role;
create policy read_own_wallet on public.tmi_wallet_balances for select to authenticated
    using (user_id = (select auth.uid()));

create function public.sync_tmi_wallet(earned_tokens bigint, spent_tokens bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
begin
    if owner_id is null or $1 is null or $2 is null or $2 < 0 or $1 < $2 then
        raise exception 'invalid wallet snapshot' using errcode = '22023';
    end if;
    -- The public score must already contain this usage. Replays of an older
    -- purchase or receipt can never create credit or undo recorded spending.
    if not exists (select 1 from public.leaderboard l where l.user_id = owner_id and l.raw_score >= $1) then
        raise exception 'score snapshot required' using errcode = '23514';
    end if;
    insert into public.tmi_wallet_balances as w (user_id, earned_tokens, spent_tokens)
        values (owner_id, $1, $2)
    on conflict (user_id) do update set
        earned_tokens = greatest(w.earned_tokens, excluded.earned_tokens),
        spent_tokens = greatest(w.spent_tokens, excluded.spent_tokens),
        updated_at = now()
    where excluded.earned_tokens > w.earned_tokens or excluded.spent_tokens > w.spent_tokens;
end;
$$;
revoke all on function public.sync_tmi_wallet(bigint, bigint) from public, anon, authenticated;
grant execute on function public.sync_tmi_wallet(bigint, bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
