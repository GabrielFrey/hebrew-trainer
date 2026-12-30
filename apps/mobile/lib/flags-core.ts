/**
 * Feature flags. Every flag is OFF in the 1.0 store build unless listed as on in DEFAULTS.
 * Turn flags on for a dev build with EXPO_PUBLIC_FLAGS="heartsGate,reminders" (comma list; "-name" turns one off).
 * Pure: the env string is passed in so it runs under node:test. See docs/feature-flags.md.
 */
export const FLAG_DOCS = {
  heartsGate: "With 0 hearts a new lesson asks you to practise (or wait for the 4-hour regen) first. Off: hearts regenerate but never block.",
  reminders: "Daily local reminder at 19:00 (expo-notifications, on-device only, no remote push). Off: no permission prompt, no reminder setting.",
  recordedAudio: "Play a bundled native-speaker recording whose sha256 matches. Off: no audio buttons. No recordings are bundled yet, so the button stays hidden.",
  synthAudio: "Play pre-rendered synthetic clips (source \"synth\", pack words-synth). OFF because the macOS voice licence forbids shipping its audio publicly; no synthetic clips are bundled now. Turn on only with a commercially licensed voice.",
  debugSimpleDrop: "A/B for tab-drop performance: 1 = the drop without its native glass layer, 2 = also without the magnifier copy and rim, 3 = flat raised bar and drop (static gradients, no native glass, magnifier kept). Off: the full drop. Can also be cycled at runtime by long-pressing the version line in Profile.",
  paywall: "Show the Biti Plus screen and gate B1+ stages (Vocabulary II/III, Idioms, Literary) through the entitlement provider (stub provider, no store products, no prices). Off: everything free, no paywall UI.",
  tutor: "Explain button after a mistake, calling POST /tutor/item on the Biti API (needs EXPO_PUBLIC_API_URL; server keeps any model keys). Off: no tutor UI and no network calls.",
  adaptive: "On-device adaptive hints on the path (offer the stage test after three ≥95% lessons, suggest review after weak ones).",
  lessonReviews: "Mix up to two due review words into each lesson as optional extra questions.",
  lessonStrictWords: "Tasks show only Hebrew words the lesson declares, words from earlier lessons and function words. Off: the previous behaviour, any word of the lesson text may show.",
  lessonEngineV2: "Play lessons as 14–20 challenges (new word, recognition, sentence bank, match, cloze, typing) built only from verified content. Off: the previous short exercise list.",
  synthSample: "Read the sample answer of a picture-description step aloud with the device voice (expo-speech, he-IL). Only that sample; words and sentences still play only bundled human recordings. Off: no speaker on the sample unless a recording exists.",
  debugFpsMeter: "The hidden FPS meter (three taps on the version line in Profile) for smoothness runs. Off: no meter and the taps do nothing, so tester and store builds never show it. Always on in a development build.",
  pronunciation: "A phrase of 3–4 words to say aloud near the end of every lesson from Bet on (its own, or one from an earlier lesson): an extra step, never graded; \"I can't speak now\" leaves it out of lessons for 15 minutes. Practice gets a Pronunciation card with up to five phrases from finished lessons (iOS only). On iOS the phone listens (Apple recognition, on the device only, no audio file, nothing sent) and marks the words it understood; elsewhere the phrase is only read aloud. Off: lessons are exactly as before.",
  progressSync: "Copy XP, lessons, streak and review cards to Supabase (anonymous sign-in, optional email code). Needs the EXPO_PUBLIC_SUPABASE_* variables. Off: progress stays on the device and nothing runs in the background.",
} as const;

export type Flag = keyof typeof FLAG_DOCS;

/**
 * The first store build turns on local reminders and bundled recordings.
 * Purchases, the tutor and the hearts gate stay off. Prefix a name with "-" in
 * EXPO_PUBLIC_FLAGS to turn a default-on flag off.
 */
export const DEFAULTS: Record<Flag, boolean> = {
  heartsGate: false,
  reminders: true,
  recordedAudio: true,
  synthAudio: false,
  debugSimpleDrop: false,
  paywall: false,
  tutor: false,
  adaptive: true,
  lessonReviews: true,
  lessonEngineV2: true,
  lessonStrictWords: true,
  synthSample: true,
  progressSync: true,
  debugFpsMeter: false,
  pronunciation: false,
};

export function parseFlags(env: string | undefined, defaults: Record<Flag, boolean> = DEFAULTS): Record<Flag, boolean> {
  const out = { ...defaults };
  for (const raw of (env || "").split(",")) {
    const name = raw.trim();
    if (!name) continue;
    const off = name.startsWith("-");
    const key = (off ? name.slice(1) : name) as Flag;
    if (key in out) out[key] = !off;
  }
  return out;
}
