# Ranger — implementation notes

## Route & rendering

- `app/ranger/page.tsx` — locale-free route (NOT under `[locale]`), so it is
  excluded from the next-intl middleware matcher (`middleware.ts`) to avoid a
  `/ranger → /en/ranger` redirect.
- `export const dynamic = "force-dynamic"` (session-dependent, never cached) and
  `metadata.robots = { index: false, follow: false }` (never indexed).

## Auth (admin gate)

- Credential store: **Supabase Auth email+password**. Sessions via
  `@supabase/ssr` cookie client (`lib/ranger/auth.ts::getRangerServerClient`).
- Authorization: `isAuthorizedAdmin(user)` requires ALL of — non-anonymous
  session, **confirmed email** (`email_confirmed_at`), and email on the
  allow-list. The confirmed-email check means admin access does not silently
  depend on the Supabase "Confirm email" project setting.
- Allow-list: `RANGER_ADMIN_EMAILS` (comma-separated, case-insensitive),
  default `poieticstudio777@gmail.com`. Not a secret; the gate is "valid
  confirmed session whose email is on the list".
- Every privileged action (`banAction`, `unbanAction`) **re-verifies**
  `getAdminUser()` before any write — not just the page render.

## TMI device lookup

An authenticated Ranger administrator can paste a TMI public player UUID or a player URL containing an id query parameter. The server extracts a UUID, calls tmi_admin_devices once and links each active or removed device UID to its existing detail page. No URL is fetched. Empty searches skip the RPC entirely. Raw device usage, the reviewed public score and withheld usage are separate fields. Ledger corrections are recorded separately in private.tmi_usage_corrections. The lookup is read-only and available only after the administrator check.

## Ban model ("hide only")

- Keyed on `leaderboard.user_id` = the stable Supabase auth user id.
- `supabase/migrations/0005_leaderboard_bans.sql`:
  - `leaderboard_bans(user_id PK → auth.users, reason, banned_by, created_at)`,
    RLS enabled with **no** anon/authenticated policy = deny-all (only
    `service_role` reads/writes it).
  - `is_banned(uuid)` `SECURITY DEFINER` (so the public SELECT policy can consult
    the deny-all bans table), `set search_path = ''`.
  - `leaderboard` public SELECT policy → `using (not public.is_banned(user_id))`
    → banned rows invisible to anon AND to the banned user's own session.
  - `get_leaderboard_stats()` excludes banned rows.
  - Also declares the out-of-band `tree` / `region` columns (`if not exists`) so
    the schema rebuilds from migrations alone.
- The row is NOT deleted — the desktop app keeps owning/syncing it; it is only
  filtered from public reads. `banAction`/`unbanAction` (service_role) upsert /
  delete a bans row, then `revalidatePath("/ranger")` + revalidate the public
  ISR surfaces (`/[locale]/leaderboard`, `/[locale]/dashboard`, `/[locale]`) so
  the change shows immediately rather than after the 60s ISR window.

## Trusted accounts (0033) — state invariants

- `private.leaderboard_trusted(user_id PK, decided_by, decided_at)`: RLS on with
  no policies, privileges revoked from anon/authenticated — only `service_role`
  and SECURITY DEFINER code read it. No FK to `leaderboard`: withdrawing deletes
  the row, and trust must survive a rejoin.
- `private.is_trusted(uuid)`: SECURITY DEFINER, EXECUTE revoked from public.
- Both automatic-hold paths consult it **after** computing `v_why` and clear it
  for trusted accounts: `capture_leaderboard_history_update` (every sync) and
  `capture_leaderboard_history_insert` (re-entry, i.e. `relaunder`). These are
  the only two places that decide holds; 0016's backfill was one-off. The history
  row is still written, with `quarantined = false` and no reasons.
- `trust_leaderboard_account(uuid, text)` first takes
  `LOCK TABLE public.leaderboard IN SHARE ROW EXCLUSIVE MODE`, then upserts the
  trust row, snapshots the held reasons, and releases each held event through
  0016's `release_leaderboard_event` (sticky `decided_by`). The lock is what makes
  "trusted ⇒ nothing held" true at commit: a sync already writing commits first
  and is included in the release; a sync arriving later waits, then sees the
  trust. It locks the table rather than the row because a withdrawn player has no
  row, and rejoining is an INSERT. Re-running is idempotent and releases anything
  still held.
- `untrust_leaderboard_account(uuid)` takes the same lock and deletes the row. It
  does not re-hold released gains.
- Invariant: for a trusted account, `held_tokens` is only what a human held by
  hand after trusting (normally 0), so `score = raw_score`.
- `score = raw_score − held_tokens` is unchanged, so `private.recent_gain` (0032)
  needs no change: releasing raises `score`, and the cap rises with it.
- Drift guard: 0033 rewrites both intake functions wholesale, so it first compares
  `md5(prosrc)` of the live functions against exactly two fingerprints each — the
  0016 body and the 0033-patched body — and otherwise aborts, changing nothing.
  A hand edit made in the SQL Editor has to be merged into the repo first.

## Env required to activate

- `SUPABASE_SERVICE_ROLE_KEY` — **server-only secret** (never `NEXT_PUBLIC_`,
  never committed). Used by `lib/supabase/admin-client.ts` only.
- Optional `RANGER_ADMIN_EMAILS`.
- Migration `0005` must be applied.

## Security review — accepted / deferred (from the adversarial review)

- **Re-mint bypass (accepted, v1):** the desktop app authenticates anonymously,
  so a full reinstall mints a new `user_id` and evades a `user_id` ban. Catching
  it needs a device fingerprint (desktop-app + privacy-policy change). Documented
  in `ranger.md`.
- **Anon can select `user_id` via a direct PostgREST query (LOW, pre-existing):**
  the base `grant select on leaderboard to anon` (0001/0002) exposes all columns;
  the website itself never returns `user_id`. Hardening (column grants / a view)
  is orthogonal to this feature and left as a follow-up.
- **`is_banned(uuid)` is EXECUTE-granted to anon (LOW):** required for the RLS
  policy; lets a caller probe ban status for a known uuid. Inherent to the design.
- **No session-refresh middleware (LOW):** `/ranger` is excluded from middleware,
  so the admin re-logs in when the access token expires. Acceptable for an
  occasional admin tool.

## Files

`app/ranger/{page,actions}.tsx` · `components/ranger/login-form.tsx` ·
`lib/ranger/{auth,data,types}.ts` · `lib/supabase/admin-client.ts` ·
`supabase/migrations/0005_leaderboard_bans.sql` ·
`supabase/migrations/0033_leaderboard_trusted.sql` · `middleware.ts` (matcher).
