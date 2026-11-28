# Feature flags

Defined in `apps/mobile/lib/flags-core.ts`. The 1.0 store build uses the defaults below.
For a development build set `EXPO_PUBLIC_FLAGS`, e.g. `EXPO_PUBLIC_FLAGS="paywall,tutor"` (prefix `-` to turn a default-on flag off).

| Flag | 1.0 default | What it does |
| --- | --- | --- |
| `adaptive` | on | Path hints: offer the stage test after three lessons ≥95%, suggest review after weak ones. Offline, no new data. |
| `lessonReviews` | on | Up to two due review words appear as optional extra questions in a lesson. |
| `heartsGate` | off | At 0 hearts a new lesson asks the learner to practise or wait for regen. Off: hearts regenerate but never block. |
| `reminders` | off | Daily local reminder. Needs `expo-notifications` installed and an adapter registered (see `lib/reminders.ts`); 1.0 ships without the module so the iOS build gets no push entitlement. |
