-- The original RPC and ordinary spending remain compatible with 0.1.4.
-- Only the new RPC delivers gifts. The server owns all credit amounts.
begin;
set local lock_timeout = '3s';

alter table public.tmi_wallet_balances
    add column gift_balance bigint not null default 0 check (gift_balance >= 0);

-- available_tokens is entirely derived. Rebuild it in the same transaction,
-- also on PostgreSQL 16 where ALTER COLUMN SET EXPRESSION is unavailable.
alter table public.tmi_wallet_balances
    drop column available_tokens,
    add column available_tokens bigint generated always as
        (earned_tokens - spent_tokens + gift_balance) stored;

create function public.sync_tmi_wallet_v2(
    earned_tokens bigint, spent_tokens bigint, gift_spending jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    receipts jsonb;
    remaining bigint;
begin
    -- This validates the caller, score and ordinary spending. Its upsert also
    -- locks this wallet until commit, including when the totals did not change.
    perform public.sync_tmi_wallet($1, $2);
    if jsonb_typeof($3) is distinct from 'object' then
        raise exception 'invalid gift spending' using errcode = '22023';
    end if;

    -- An entry is an acknowledgement of a gift already stored on this device.
    -- Ignore retired IDs after withdrawal. Never consult another owner's gifts.
    if exists (
        select 1 from private.tmi_wallet_gifts g
         where g.user_id = owner_id and $3 ? g.id::text
           and case
             when jsonb_typeof($3 -> g.id::text) = 'number'
                  and ($3 ->> g.id::text) ~ '^[0-9]{1,16}$'
               then ($3 ->> g.id::text)::bigint > g.tokens
             else true
           end
    ) then
        raise exception 'invalid gift spending' using errcode = '22023';
    end if;

    update private.tmi_wallet_gifts g
       set spent = greatest(g.spent, ($3 ->> g.id::text)::bigint),
           acknowledged_at = coalesce(g.acknowledged_at, now())
     where g.user_id = owner_id and $3 ? g.id::text
       and (g.acknowledged_at is null or ($3 ->> g.id::text)::bigint > g.spent);

    select coalesce(jsonb_object_agg(g.id, jsonb_build_object('tokens', g.tokens, 'spent', g.spent)), '{}'),
           coalesce(sum(g.tokens - g.spent), 0)
      into receipts, remaining
      from private.tmi_wallet_gifts g where g.user_id = owner_id;

    update public.tmi_wallet_balances w set gift_balance = remaining, updated_at = now()
     where w.user_id = owner_id and w.gift_balance <> remaining;
    return jsonb_build_object('user_id', owner_id, 'gifts', receipts);
end;
$$;

revoke all on function public.sync_tmi_wallet_v2(bigint, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.sync_tmi_wallet_v2(bigint, bigint, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
