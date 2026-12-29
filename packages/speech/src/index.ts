export type SpeechCapability = "unavailable" | "recognition-only" | "pronunciation-scoring";

export function speechCapability(provider?: string): SpeechCapability {
  if (!provider) return "unavailable";
  return "recognition-only";
}

export * from "./compare.ts";
export * from "./tables.ts";
