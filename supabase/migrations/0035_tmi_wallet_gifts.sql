-- Only administrators can issue a gift. A gift belongs to one private wallet,
-- even when a different installation later uses the same display name.
begin;

-- The queue can already contain pending gifts when a deployment catches up.
create schema if not exists private;
create table if not exists private.tmi_wallet_gifts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.tmi_wallet_balances(user_id) on delete cascade,
    tokens bigint not null check (tokens > 0 and tokens <= 9007199254740991),
    spent bigint not null default 0 check (spent between 0 and tokens),
    issued_at timestamptz not null default now(),
    acknowledged_at timestamptz
);
create index if not exists tmi_wallet_gifts_owner on private.tmi_wallet_gifts(user_id);
alter table private.tmi_wallet_gifts enable row level security;
revoke all on private.tmi_wallet_gifts from public, anon, authenticated, service_role;

commit;
