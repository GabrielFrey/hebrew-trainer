# Pronunciation spike (phase 0): Apple on-device speech recognition for he-IL

One question: does Apple speech recognition for Hebrew run fully on the owner's iPhones, with no audio leaving the
device? No product feature here. The branch is not merged into the release branch before 1.0: the native module and
the `NSSpeechRecognitionUsageDescription` / `NSMicrophoneUsageDescription` strings land in the binary even with the
flag off, and App Review would ask why.

## What is in the branch

| Piece | Where |
| --- | --- |
| `expo-speech-recognition` 58.2.0 (MIT, jamsch/expo-speech-recognition, the SDK 58 line) | `apps/mobile/package.json` |
| Config plugin with draft permission texts; Android `RECORD_AUDIO` blocked (iOS first) | `apps/mobile/app.json` |
| Localised permission texts, 6 locales (Hebrew in `content/review/NATIVE_REVIEW.md`) | `apps/mobile/locales/*.json` |
| Flag `pronunciation`, default off | `apps/mobile/lib/flags-core.ts` |
| Dev screen (English only, never reached with the flag off) | `apps/mobile/app/dev/pronunciation-spike.tsx` |
| Entry: "Pronunciation spike (dev)" under the version line in Profile, only with the flag | `apps/mobile/app/(tabs)/profile.tsx` |
| 38 phrases of 3–7 words + 6 single words, from lesson content only | `docs/pronunciation-spike-phrases.md`, `apps/mobile/lib/pronunciation-spike-phrases.ts`, generator `scripts/pronunciation_spike_phrases.mjs` (`--check`) |

The dev screen passes `requiresOnDeviceRecognition: true` on every start, no `contextualStrings`, no punctuation,
no recording file. It shows the platform and iOS version, recogniser availability, supported locales, permissions
(microphone and speech recognition, each asked on its own), an on-device probe per locale (he-IL, en-US), and per
recording: partial results, final transcript, confidence, alternatives, word segments, latency from the end of the
audio to the final result, and the audio session after the run. "Share log" sends text only, through the system share
sheet, and only when you tap it.

## What the package can and cannot do (read from its source, 58.2.0)

- **Only the classic `SFSpeechRecognizer`.** No `SpeechAnalyzer` / `SpeechTranscriber` (iOS 26).
- **No server fallback when asked.** With `requiresOnDeviceRecognition: true` it sets the same flag on the request and
  refuses to start (`service-not-allowed`, "on-device recognition unavailable") if the recogniser for that locale
  cannot run on the device. Apple documents that such a request never goes to the network.
- **`supportsOnDeviceRecognition()` checks only the device's default locale**, not he-IL. So the screen checks
  he-IL by actually starting with that locale on-device (probe): `start` means it works, an error means it does not.
- **No "which mode ran" flag.** The mode is the one requested; airplane mode in the protocol is the proof.
- **`getSupportedLocales()` on iOS returns the same list for "installed" and "supported"**: it does not say whether
  the Hebrew model is downloaded.
- **Word confidence on iOS comes back as -1** (the package docs say so), segments only in the final result.
- **Audio session.** On start the package sets `playAndRecord` / `measurement` and activates the session, and on stop
  it does not put the previous one back. The dev screen saves the category, mode and options before every run and
  restores them afterwards (then deactivates with `notifyOthersOnDeactivation`). The run log shows "restored" or
  "DIFFERENT". Lessons play through expo-audio without setting an audio mode; check playback after the spike (step 9).
- **Android:** the plugin always adds `RECORD_AUDIO`; it is blocked in `app.json` until decision (c).

### SpeechAnalyzer / SpeechTranscriber (iOS 26)

Third-party guides show `he_IL` in `SpeechTranscriber.supportedLocales` on iOS 26, but Apple's pages do not list it
and the list changes between OS versions; it needs a run on a device. It runs on the device only and downloads the
language model through `AssetInventory`. If `SFSpeechRecognizer` turns out to have no on-device he-IL and
`SpeechTranscriber` does, the option is a thin Swift module on the Expo Modules API: `supportedLocales`,
`installedLocales`, model download with progress, start/stop over the microphone stream, volatile and final results
as events, and the same audio-session save/restore. Estimate: 3–5 days including a dev-screen switch; no code until
the owner decides.

## Protocol for the owner (dev build on your iPhone)

1. Build a development client from this branch yourself (`npx expo prebuild` + Xcode, as usual). No EAS.
2. Start Metro with `EXPO_PUBLIC_FLAGS="pronunciation"`; open Profile → "Pronunciation spike (dev)".
3. Note the info block (iOS, "he-IL listed"). Tap "Ask microphone", then "Ask speech recognition"; note both results.
4. Tap "Probe he-IL" and "Probe en-US". If he-IL says NOT available, stop: that is the gate result. (If iOS offers to
   download Hebrew for dictation in Settings → General → Keyboard → Dictation, note whether that changes the probe.)
5. Condition "normal": read phrases 1–38 at a normal pace, one recording each (auto-stop after 5 s).
6. Turn on **airplane mode** (Wi-Fi off too), condition "airplane": repeat at least phrases 1–15.
7. Condition "mistake": for 10 phrases say them wrong on purpose: drop a word, swap a sound (ח→כ, ע→א, צ→ס),
   say a different word.
8. Conditions "quiet" (whisper or speak from arm's length), "noise" (TV or street), "single word" (phrases 39–44).
9. Leave the screen, open any lesson with audio, play a clip: volume and route as before? Also play music in another
   app, run one recording, check the music resumes.
10. "Share log" → send it to me with a screenshot of the info block.

Nothing is recorded to a file; the transcripts stay in memory until you leave the screen. Only the log you share
contains text, and only the phrases you read.

## Gate (phase 0 → 1)

- **Stop** if the he-IL probe fails, or recognition fails in airplane mode. Options then: (i) server MVP on Whisper
  (ivrit-ai checkpoints, licence to check) with voice consent and cost; (ii) the Swift module for SpeechTranscriber if
  it has he-IL on-device; (iii) postpone pronunciation.
- **Go question** if it works: exact-match rate per length, latency median, what the intentional mistakes produced.

## Decisions waiting for the owner (separate small PRs, not in this branch)

**(a) Microphone text in the release build.** Already settled in code: the picture task stopped recording in `04639df`
(2026-12-20); nothing in the release branch opens the microphone, and the text "does not use the microphone" is true.
What is left: `expo-audio` still writes `NSMicrophoneUsageDescription` into the binary. Options: keep it as is
(true, harmless); or set `"microphonePermission": false` in the `expo-audio` plugin so the key disappears (needs one
build to confirm expo-audio still links without it).

**(b) `synthSample` (device TTS, expo-speech he-IL), default on.** Used only in `components/DescribePicture.tsx`
(lines 54, 62: the sample answer of the picture task when no recording exists). Options: set `synthSample: false`
(the speaker then shows only when a bundled recording exists); or record an exception to "No TTS" in AGENTS.md:
"Exception: the device voice may read the sample answer of the picture task (flag synthSample); nowhere else."

**(c) Android.** Recommendation: iOS first; Android later through the server path or without the feature.
`RECORD_AUDIO` stays blocked until then.

## Licences checked (2026-12-22)

| What | Source | Licence |
| --- | --- | --- |
| expo-speech-recognition 58.2.0 | npm / github.com/jamsch/expo-speech-recognition | MIT |
| Apple Speech framework | iOS system framework | Apple SDK terms; on-device, no data leaves |
| Test phrases | Tatoeba sentences already in `sourced-lessons.json` | CC BY 2.0 FR (authors listed in the table) |
| Single words | kaikki.org Wiktextract entries already in the lessons | CC BY-SA 3.0 |

No ML models, no datasets, no espeak-ng.
