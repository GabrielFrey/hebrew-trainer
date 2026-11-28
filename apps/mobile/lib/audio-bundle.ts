/**
 * Recordings shipped inside the app. Empty until a native speaker's file is added with its sha256.
 * A clip is playable only when this map, the audio index and the file bytes all carry the same hash.
 */
export type BundledClip = { sha256: string };

export const BUNDLED_AUDIO: Record<string, BundledClip> = {};

export function bundledRecordingCount(): number {
  return Object.keys(BUNDLED_AUDIO).length;
}
