# Feature flags

Defined in `apps/mobile/lib/flags-core.ts`. The 1.0 store build uses the defaults below.
For a development build set `EXPO_PUBLIC_FLAGS`, e.g. `EXPO_PUBLIC_FLAGS="paywall,tutor"` (prefix `-` to turn a default-on flag off).

| Flag | 1.0 default | What it does |
| --- | --- | --- |
| `adaptive` | on | Path hints: offer the stage test after three lessons ≥95%, suggest review after weak ones. Offline, no new data. |
| `lessonReviews` | on | Up to two due review words appear as optional extra questions in a lesson. |
| `lessonEngineV2` | on | Lessons play as 10–14 challenges built only from verified vocabulary and exercises. Off (`EXPO_PUBLIC_FLAGS="-lessonEngineV2"`): the previous short exercise list. No TTS. Listening appears only when a bundled recording exists. |
| `synthSample` | on | The sample answer of a picture-description step can be read aloud by the device voice (`expo-speech`, `he-IL`). Nothing else is synthesised. Off (`EXPO_PUBLIC_FLAGS="-synthSample"`): the speaker shows only when a human recording exists. |
| `pronunciation` | off | A phrase of 3–4 words to say aloud near the end of every lesson from Bet on (its own, or one from an earlier lesson): an extra step, never graded; a large Biti listens, nods at recognised words, is glad when understood and sad when not (never at silence); "I can't speak now" goes on and leaves it out of lessons for 15 minutes. Practice gets a Pronunciation card (only where the phone can listen) with up to five phrases from finished lessons, ungraded too. On iOS the phone listens after a tap (Apple recognition through `expo-speech-recognition`, on the device only, no audio file, nothing sent) and marks the words it understood; elsewhere the phrase is only read aloud. Not for the 1.0 build: the module and its two permission texts land in the binary even with the flag off. Lessons already at 20 steps do not get it. Off: lessons are exactly as before. |
| `heartsGate` | off | At 0 hearts a new lesson asks the learner to practise or wait for regen. Off: hearts regenerate but never block. |
| `reminders` | on | Daily local reminder at 19:00 until the learner picks another time. The system permission dialog opens only from the card after the third finished lesson, or from the Profile switch. It is not requested at launch. An evening streak nudge is scheduled only when permission was already granted (`lib/reminders-core.ts`, `lib/notifications.ts`). `expo-notifications` is linked with `enableRemoteNotifications: false`, so there is no push token and nothing is sent off the device. |
| `recordedAudio` | on | Speaker buttons on the teach card, the big prompt and dialogue lines, only for items that have a **bundled** native-speaker clip whose sha256 matches the file. The index and `BUNDLED_AUDIO` are empty, so the button stays hidden. No remote stream and no TTS. Native playback uses `expo-audio` with the microphone permission turned off. See `docs/audio.md`. |
| `paywall` | off | Biti Plus: `/plus` screen, a "Plus" chip on B1+ stages (Vocabulary II/III, Idioms, Literary), `plus_required` on starting such a lesson, a Plus row in Profile. Uses `StubEntitlementProvider`: no products, no prices, purchase always answers "not available". See `docs/monetization.md`. |
| `tutor` | off | "Explain" button after a wrong answer, calling `POST /tutor/item` on the Biti API. Needs `EXPO_PUBLIC_API_URL` too, so the offline 1.0 build never calls it. The server endpoint is itself off unless `BITI_TUTOR_ITEMS_ENABLED=true`, and uses an LLM only when `BITI_LLM_BASE_URL` and `BITI_LLM_API_KEY` are set on the server (otherwise a static explanation). The server caches one reply per item and mistake, allows `BITI_LLM_REQUESTS_PER_HOUR` calls per user (default 30), and stops calling the model once `BITI_LLM_DAILY_TOKEN_BUDGET` is spent (default 80 000; the reply falls back to the static explanation). The cap is in-process, not shared across workers. No keys live in the app. |

## On-device intelligence (no flag needed, no network)

- **FSRS-4.5 scheduling** for every learned word (`lib/fsrs.ts`), 90 % target retention.
- **Error-pattern personalisation**: typed mistakes are classified (missing letter, similar letters, final forms…) and Practice offers drills on the weakest patterns.
- **Adaptive difficulty** (`adaptive` flag, on): stage-test offer after strong lessons, review nudge after weak ones; distractors are picked by look-alike score.
