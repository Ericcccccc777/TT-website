# TMI profile badge

## 1. Purpose

Players can put their TMI leaderboard entry on their GitHub profile. The badge shows a display name, cumulative token count and worldwide rank. The player’s chosen companion sets the portrait and ink color. The nine marks next to ∞ show her growth stage.

The design uses the TMI lettering, the original character illustrations, a diagonal comic panel and a rank stamp. Existing badges keep their size and address, so people using their current public account can leave their profile untouched.

## 2. How it works

1. Sign in to TMI under Settings → Account & rank, set a display name, choose a companion and confirm “Join the leaderboard”.
2. In TMI, open Settings → Account & rank → Badge setup… and choose “Copy my leaderboard badge”. The app fills in the account’s public ID.
3. Paste the line into the README of the public GitHub repository named after your username. The badge links to the TMI leaderboard.
4. The image updates as the public entry changes. The shared cache lifetime is ten minutes. GitHub may keep a copy longer. New snippets use `https://www.tokenforest.com.au/badge/<public-id>.svg?v=tmi-1`. The fixed query value separates the TMI design from older proxy entries. Change it only when the artwork changes. The unversioned route uses the same renderer.

The guide uses the same live sample as the leaderboard. Its example player “Username” is fictional. The guide and image description are available in Chinese, English, Japanese and Korean.

## 3. Edge cases

- A private, missing or banned entry shows the same TMI group illustration without a name, rank or token count. A failed score or rank lookup shows that illustration too.
- An earlier public entry without a chosen companion shows the group illustration with its real name, total and rank. If the growth stage is unavailable, it is omitted.
- Equal scores share a rank. Only public scores strictly above a player’s score count toward their rank.
- A change of companion or nickname keeps the same badge link. A player who moved from a guest ID to a public TMI account should copy their current badge from TMI.
- Hiding the account’s rank also removes its details from the live badge. Previously cached copies can remain visible while the caches refresh.

## 4. Privacy

The badge reads only public leaderboard data. It never displays a login ID, email, balance, messages or code. Only the app knows which public ID to put in the player’s snippet. The guide cannot issue a personal badge.

## 5. Checks for future changes

Check all four portraits (Hajimi has no growth stage), the group illustration with and without stats, long multilingual names, tied scores, a failed rank lookup, and both light and dark profile backgrounds. Compare the guide’s menu labels with the current TMI app in each language.

## 6. Decision history

- Before the 0.1.7 rollout, both the production sample and an uncached neutral badge returned the original tree design. The Next.js deployment includes `app/badge/[userId]/route.ts` and `lib/badge/` with its embedded PNG sources. Check both sample URLs after deployment. The guide now shows the live sample and current account controls. The old tree app screenshots no longer describe those controls.
- The July 2026 version established the shared live example and the “Username” placeholder. Both remain in use.
