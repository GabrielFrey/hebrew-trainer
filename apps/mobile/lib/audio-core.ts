/**
 * Recorded native-speaker audio: data model, lookup, offline-pack planning. Pure (runs under node:test).
 * Only human recordings are accepted (source "recorded" with a named speaker and a licence); there is no TTS path.
 */
export type AudioRef = {
  /** Path inside the pack, e.g. "w/shalom.m4a". */
  file: string;
  source: "recorded";
  speaker: string;
  license: string;
  bytes?: number;
  sha256?: string;
  durationMs?: number;
};

export type AudioPack = {
  id: string;
  version: number;
  title?: Record<string, string>;
  /** Where the pack's files can be downloaded from (HTTPS), or "bundled" for files shipped in the app. */
  base: string;
  /** Keyed by the unpointed Hebrew text (words, lines, verses), so any screen showing that text can find it. */
  items: Record<string, AudioRef>;
};

export type AudioIndex = { format: "biti-audio-index"; version: number; packs: AudioPack[] };

const POINTS = /[\u0591-\u05C7]/g;

export function audioKey(he: string): string {
  return he.normalize("NFC").replace(/[\u05BE]/g, " ").replace(POINTS, "").replace(/\s+/g, " ").trim();
}

/** Rejects anything that is not a human recording with a speaker and a licence. */
export function validRef(ref: unknown): ref is AudioRef {
  const r = ref as AudioRef;
  return Boolean(r && typeof r.file === "string" && r.file && r.source === "recorded" && r.speaker && r.license && !r.file.includes(".."));
}

export function validatePack(pack: AudioPack): string[] {
  const problems: string[] = [];
  if (!pack.id || !/^[a-z0-9-]+$/.test(pack.id)) problems.push("bad pack id");
  if (!(pack.base === "bundled" || pack.base.startsWith("https://"))) problems.push("pack base must be bundled or https");
  for (const [key, ref] of Object.entries(pack.items || {})) if (!validRef(ref)) problems.push(`item ${key} is not a licensed human recording`);
  return problems;
}

/** The recording for a Hebrew text from the first pack that has it (packs earlier in the list win). */
export function findAudio(index: AudioIndex, he: string | null | undefined): { pack: AudioPack; ref: AudioRef } | null {
  if (!he) return null;
  const key = audioKey(he);
  for (const pack of index.packs) {
    const ref = pack.items?.[key];
    if (ref && validRef(ref)) return { pack, ref };
  }
  return null;
}

export function cachePath(pack: AudioPack, ref: AudioRef): string {
  return `audio/${pack.id}/v${pack.version}/${ref.file}`;
}

export function remoteUrl(pack: AudioPack, ref: AudioRef): string | null {
  if (pack.base === "bundled") return null;
  return `${pack.base.replace(/\/$/, "")}/${ref.file}`;
}

/** What still has to be downloaded to use a pack offline. */
export function downloadPlan(pack: AudioPack, cached: Set<string>): { files: Array<{ url: string; path: string; bytes: number }>; bytes: number } {
  const files = Object.values(pack.items || {})
    .filter(validRef)
    .map((ref) => ({ url: remoteUrl(pack, ref), path: cachePath(pack, ref), bytes: ref.bytes || 0 }))
    .filter((f): f is { url: string; path: string; bytes: number } => Boolean(f.url) && !cached.has(f.path));
  return { files, bytes: files.reduce((sum, f) => sum + f.bytes, 0) };
}

const SHA256_HEX = /^[0-9a-f]{64}$/;

/** A clip with no declared hash is playable. A declared hash must match the cached bytes exactly. */
export function sha256Matches(actual: string | null | undefined, expected: string | null | undefined): boolean {
  if (!expected) return true;
  const want = expected.trim().toLowerCase().replace(/^sha256:/, "");
  if (!SHA256_HEX.test(want)) return false;
  if (!actual) return false;
  return actual.trim().toLowerCase().replace(/^sha256:/, "") === want;
}
