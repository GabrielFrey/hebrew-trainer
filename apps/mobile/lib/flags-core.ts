/**
 * Feature flags. Every flag is OFF in the 1.0 store build unless listed as on in DEFAULTS.
 * Turn flags on for a dev build with EXPO_PUBLIC_FLAGS="heartsGate,reminders" (comma list; "-name" turns one off).
 * Pure: the env string is passed in so it runs under node:test. See docs/feature-flags.md.
 */
export const FLAG_DOCS = {
  heartsGate: "With 0 hearts a new lesson asks you to practise (or wait for the 4-hour regen) first. Off: hearts regenerate but never block.",
  reminders: "Daily local reminder notification at a chosen hour (expo-notifications, on-device only). Off: no permission prompt, no reminder setting.",
  recordedAudio: "Play recorded native-speaker audio for items that carry an audio file and an offline bundle. Off: no audio buttons (no audio is bundled in 1.0).",
  paywall: "Show the Biti Plus screen and gate B1+ stages (Vocabulary II/III, Idioms, Literary) through the entitlement provider (stub provider, no store products, no prices). Off: everything free, no paywall UI.",
  tutor: "Explain button after a mistake, calling POST /tutor/item on the Biti API (needs EXPO_PUBLIC_API_URL; server keeps any model keys). Off: no tutor UI and no network calls.",
  adaptive: "On-device adaptive hints on the path (offer the stage test after three ≥95% lessons, suggest review after weak ones).",
  lessonReviews: "Mix up to two due review words into each lesson as optional extra questions.",
} as const;

export type Flag = keyof typeof FLAG_DOCS;

/** Clearly safe, fully offline improvements ship on; anything with UX/monetisation/network risk ships off. */
export const DEFAULTS: Record<Flag, boolean> = {
  heartsGate: false,
  reminders: false,
  recordedAudio: false,
  paywall: false,
  tutor: false,
  adaptive: true,
  lessonReviews: true,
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
