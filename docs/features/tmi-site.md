# Feature: TMI site at /tmi

## Status: AS-BUILT 2026-11-28 · updated 2026-12-28 for TMI v0.1.7

## 1. What this feature is for

TMI (Token-Made Intelligence) is the desktop app that replaced the tree game: AI characters who live in the corner of the screen. It has its own website, separate from this Next.js site. That website now lives at https://www.tokenforest.com.au/tmi/ so it can be visited before it gets a domain of its own. Typing `/TMI` also works: Netlify keeps page paths in lowercase and answers `/TMI/…` with a 301 to `/tmi/…`, so the site itself links to the lowercase paths.

## 2. Happy path

### 2.1 A visitor opens /tmi (or /TMI)

`/tmi/` serves TMI's language picker (`/TMI` lands there through Netlify's 301). It sends the visitor to `/tmi/zh/` or `/tmi/en/`: the language they picked last time on that site, otherwise their browser language, otherwise English.

### 2.2 A visitor browses the TMI site

Every page of the TMI site is reachable under `/tmi/<lang>/…`: home, characters, features, house, friends, updates, comics, account, leaderboard, download, FAQ, about, privacy, security, terms. The leaderboard pages read the same Supabase database as this site, read-only, with the public anon key.

The account page (`/tmi/<lang>/account/`, added for v0.1.5) explains the optional email account: the three sign-in steps in the app, what syncs and what stays on the computer, two computers at once, balance and gifts, joining the leaderboard, signing out and deleting. While the build runs with `--no-comics`, the comics page still exists but is left out of the top bar, the footer and the sitemap, and carries `noindex`.

#### TMI 0.1.7 public beta

- The Chinese and English editions share a comic layout. The home page has a draggable companion, task panels, a local Moni demonstration, memory art and a room slider. The four companion pages include Hajimi at `characters/hajimi/`.
- The house and friends pages use day and night scenes and local interactions. The account walkthrough simulates email verification. The leaderboard illustrates usage as a stack of pages, with the public rankings and player profiles below it.
- The static site and the [badge route](badge.md) ship together. Current and earlier badge URLs render TMI artwork. New copies append `?v=tmi-1` to refresh README previews.
- The download page uses the GitHub release tag and the measured file sizes of the two public installers. Only the studio, small apartment and one-bedroom home are available.
- Privacy notice 1.4, the security policy and the English 1.1-beta licence come from the 0.1.7 release candidate. The reading guide is separate from the original documents.
- Run `node --test tools/test_acts.mjs tools/test_public_pages.mjs` in the static source. Run `node tools/check_links.mjs <output parent> /tmi` for the generated files. Test the Next.js badge with and without the design query.

#### TMI 0.1.6 walkthrough (previous release)

- Pick a companion on the home page or from the desktop pet menu. Selection, visibility and language stay in browser storage. The walking sheet and individual poses share an image-content version. If the sheet dimensions disagree with the frame grid, the pet walks using individual poses.
- The five illustrated scenes lead to task-based feature groups, three room layouts and Friends. The invitation walkthrough, pixel board and Moni timetable work locally. The site does not capture a screen, send invitations, open a room or spend Tokens.
- `/tmi/<lang>/friends/` explains approval, separate doors and personal visits. `/tmi/<lang>/updates/` links to the new features. Account, ranking and download pages distinguish public and private information and support the current desktop flow.
- The privacy notice is v1.3, effective with TMI v0.1.6. The security policy mirrors the candidate. The app's English licence is still the 1.1-beta draft. Each page displays a separate guide above the shared source. Review the licence’s data transfer and update wording before publication.
- Local smoke checks cover old walking sheets, touch and desktop widths, both languages, hash navigation, the two installer filenames, verification commands and links between notices. Check the public GitHub release before a single combined site deployment. Keep unrelated database changes separate.

### 2.3 The TMI desktop app links here

The app's privacy, security, terms and leaderboard links open `/tmi/zh/…` or `/tmi/en/…` (Japanese and Korean fall back to English until the TMI site has those languages). The [README badge](badge.md) uses `/badge/<id>.svg?v=tmi-1`. Older links without the query keep working. The Next.js route draws the TMI portrait, the ∞ stage when available and a rank stamp. Deploy the route and its artwork together. Updating the static pages alone leaves the previous renderer in place.

### 2.4 Registered accounts on the leaderboard

Migration `20261210144830_tmi_registered_rankings.sql` restricts public rankings, badges, player endpoints and model aggregates to verified email accounts with a name and explicit publication consent. New guest rows remain private for upgrades and gift reconciliation. Never fall back to device rows when the public views return no results.

Migration `20261212050933_tmi_legacy_guest_rankings.sql` brings back the guests who were on the board when it first ran (snapshot in `private.tmi_legacy_guests`; later guests never join). They show 0.1.4's public row, keyed by their leaderboard row id rather than the auth uid, with `main_chan` and `ring_stage` null and no project image. A guest that links to an account counts only through that account. The TMI site labels a row "Earlier guest entry" when the response carries `main_chan` and it is null; accounts always have one. Badge URLs keyed by a guest's old auth uid no longer resolve and get the neutral badge.

### 2.5 Usage after verified TMI deletion

Migration `20261210163442_tmi_deleted_usage_inheritance.sql` settles the calling installation's final meter and releases usage only after verified account deletion. Each installation retains anonymous counts, prior debits, moderation holds and receipt markers. The next verified login on that installation with a history slot can claim them once. A transaction locks the account, then the installation rows in order. A rollback leaves the account and its usage intact. Signing out and removing a device preserve ownership. Credits, homes, private profiles and publication consent never transfer. The website continues to display only consenting registered accounts. No anonymous claim is visible in public views.

## 3. Edge-case behavior

### 3.1 Path without a trailing slash

#### Behavior

- `/tmi/zh/faq` and `/tmi/zh/faq/` show the same page. On Netlify the slash form is a static page; on `next start` Next.js first redirects the slash form to the bare form, then a rewrite maps it to `public/tmi/zh/faq/index.html`.

### 3.2 A path that is not a TMI page

#### Behavior

- `/tmi/zh/no-such-page` gets this site's normal 404.

### 3.3 Locale middleware

#### Behavior

- The next-intl middleware never runs on `/tmi…` or `/TMI…`, so it does not redirect TMI pages to `/en/tmi/…`. Both spellings are in the matcher because it is case-sensitive.

## 4. How it is built

- Source: the `tOkeN-Website` folder next to this repo on the maintainer's machine (not a git repo yet).
- Sync art, app text and the privacy and security text first: `../Token-Forest/.venv/bin/python -I tools/sync_from_app.py --app ../TMI` in `tOkeN-Website` (add `--text-only` when only text changed). Without `--app ../TMI` it copies the pre-split `../Token-Forest` tree.
- Build: `node build.mjs --base /tmi --site-url https://www.tokenforest.com.au/tmi --no-comics --out <dir>/tmi`. `--base` prefixes every in-site path (pages, images, scripts, styles) with `/tmi`. `--no-comics` leaves the daily news comics out: the owner has not decided to publish them yet, so the comics page says there are none. Drop the flag once they are approved.
- Copy the output into `public/tmi/`, leaving out `_redirects`, `_headers` and `robots.txt` (Netlify only reads those at the site root, and this site has its own).
- `next.config.ts` `rewrites()` maps page paths to their `index.html`. Public files are matched first, so assets are served directly.
- ESLint and Stylelint skip `public/tmi/**`: it is generated output from another project.
- Cache headers for `/tmi/img/*`, `/tmi/comics/*` and `/tmi/fonts/*` are in `netlify.toml`.

## Account projections

The email-account rollout uses migrations 0036–0038 together. Public profiles and recent rankings use leaderboard_public. Badges and the value-board lookup use tmi_rankings. Per-player model summaries use tmi_models. Linked accounts default to private. The public ID is independent of the Auth IDs. A ban on a linked identity suppresses the account. Project text still uses the existing moderation checks. Images named after device IDs are omitted. Ranger remains a privileged device-level view.

Apply the schema before publishing the site clients. Keep the existing Supabase project and Singapore region. Verify guest badges, hidden accounts, one published row per account, model aggregation and old wallet compatibility. Email delivery and templates are configured separately in Supabase Auth.

The site uses `main_chan` and `ring_stage` from the public views for the chosen companion and her highest stage. The profile previews all nine stages for companions with a growth track. Hajimi (`gemini`) uses `hajimi.webp` on the board and profile. Omit the stage, even if a stale row has a value. Her README badge follows the same rule. Private accounts, balances, allowance records and activity counts stay off the site. When the old schema omits these fields, the site keeps the legacy avatar and hides the stage. Test both schemas before shipping.

Migration 20261210124715 splits installation counters from public scores. The default is two concurrent devices and two historical imports. Never derive a public score by adding installation meters or by including wallet grants. Display only the moderated account projection. Companion notes, goals, counters, installation IDs and plan limits are private. Check both language versions of the privacy and security pages when changing the sync contract.

## 5. Out of scope

- The legacy Token Forest downloads and leaderboard layout stay in place. The README badge and its guide are shared with TMI.
- A separate domain or Netlify site for TMI.
