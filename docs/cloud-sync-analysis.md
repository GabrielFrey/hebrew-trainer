# Cloud sync options (analysis only)

Status: recommendation, not implemented. The store build is offline-first. Progress is one JSON document, `biti_session_v1`, in SQLite `biti.db` table `kv` (`apps/mobile/lib/storage.native.ts`). The token stays in SecureStore. `remoteEnabled()` is true only when `EXPO_PUBLIC_API_URL` is set, or in a dev build (`apps/mobile/lib/api.ts`). A release build with no API URL never calls the network.

The blob (`apps/mobile/lib/session.ts`, `LocalSession`) holds `done` (lesson slug → accuracy), attempts, badges, FSRS cards (`srs`), daily XP, daily lessons, streak, heart clock, recent accuracies, and error-pattern counts. FSRS state on device is `{ s, d, reps, lapses, last }` (`apps/mobile/lib/fsrs.ts`). The in-repo API still stores the older ladder (`step`, `due_day`) on `srs_cards` and does not store stability (`apps/api/biti/models.py`).

## What has to stay true

- The phone keeps working with no network. Sync is a replica, not the source of truth while offline.
- A conflict must not throw away a review. FSRS cards are a function of the review log. Merge by appending reviews (card id, rating, day, client key), then recompute stability on each device with the same `review()` function. Last-write-wins on `s` / `d` is the wrong merge: two phones can both be right.
- `done[slug]` merges by maximum accuracy. Streak merges by union of studied days, then recompute the count. XP and hearts are the easy place to double-count; give each award a client key, which the API already does for some XP events.
- Lesson content stays in the app bundle. Sync is progress only.

## Option A — iCloud / CloudKit

iOS only. Expo SDK 58 has no CloudKit module, so this is a custom native module or a third-party library, plus an Android dead end (no sync, or a second backend).

CloudKit records are limited to 1 MB. One `biti_session_v1` document is the whole learner. A few hundred FSRS cards fit. The curriculum has 2,060 items; if each becomes a card the JSON approaches that cap, and a second device's attempt log makes it worse. The practical shape is one record per card plus a small progress record, not one blob. Key-value storage (`NSUbiquitousKeyValueStore`) is also 1 MB total and is a worse fit.

Conflict handling is CKRecord change tags, which we would still have to turn into the append-only review merge above. There is no shared Android/web story. Sign in with Apple is not required for CloudKit's private database (the iCloud account is the identity), which avoids an account-deletion flow only on iOS. A learner who also uses Android has no progress there.

App Store: private-database sync does not by itself require Sign in with Apple. The privacy nutrition label must disclose that progress is stored in the user's iCloud. No new server bill. Maintenance is the native module and the record schema.

## Option B — Supabase (Postgres, Auth, RLS)

Fits the offline-first client. The device keeps SQLite. A signed-in session uploads the review log and the scalar progress when the network is up.

Auth: email is a poor fit for this app. Sign in with Apple is required if any other social login (Google) is offered (App Store guideline 4.8). Account deletion must be in the app (guideline 5.1.1(v)). Privacy manifest and nutrition labels must list account identifiers and learning progress. RLS policies are `auth.uid() = user_id` on `progress`, `review_log`, and `srs_cards`.

Schema (new, not the current blob): `review_log(user_id, card_id, rating, day, client_key primary key)`, `lesson_done(user_id, slug, accuracy)`, `study_day(user_id, day)`. Clients recompute FSRS from the log. That is the same algorithm already in `fsrs.ts`, so the server does not need to be the scheduler.

Cost shape: Supabase free tier covers a small beta (database, auth, and a few GB). A paid project is on the order of the published Pro plan (about $25/month as of late 2026) once backups and support matter. There is no per-learner compute beyond that at this size. Maintenance is the Auth dashboard, RLS, and the client sync queue. No Keycloak, Celery, or a VPS.

The work is a new client module next to `storage.native.ts` and `local-api.ts`: sign-in, push/pull, and the merge. It does not replace the on-device lesson player.

## Option C — the FastAPI already in the repo

`apps/api` already has users, attempts, lesson completion, and a two-device test (`apps/api/tests/test_two_device.py`). Auth is Keycloak plus a demo JWT (`docs/adr/0002-auth.md`), not Sign in with Apple. SRS is the 1/3/7/14/30 ladder (`docs/adr/0007-srs.md`), while the phone is FSRS-4.5. The store build does not point at this API.

Using it means: host Postgres, Keycloak (or replace auth), and the API; add Sign in with Apple and account deletion; add an append-only FSRS review log and stop treating `srs_cards.step` as the schedule; teach the phone to sync the SQLite blob to those tables. Two schedulers in one product will drift. The two-device test only covers lesson completion and XP, not FSRS.

Ongoing cost is a small VM or a platform (database, auth, TLS), plus whoever patches Keycloak and the API. That is more surface than Supabase for the same learner-facing result.

## Recommendation

Use Supabase for the first cross-device sync. Keep SQLite as the offline source of truth, and sync an append-only review log plus max-accuracy lesson rows. Recompute FSRS locally after the merge.

CloudKit drops every non-iOS learner and fights the 1 MB record cap. The in-repo API is the right place if Biti later wants editorial tools and a tutor on the same server, but today its auth and SRS do not match the phone. Pointing the store build at it without those two changes would fork progress.

Nothing in this document is built. The phone stays local-only until a sync project starts.
