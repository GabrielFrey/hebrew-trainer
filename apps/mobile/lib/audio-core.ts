/**
 * Pronunciation audio: data model, lookup, offline-pack planning. Pure (runs under node:test).
 * Accepted sources: "recorded" (native speaker, named, licensed) and "synth" (pre-rendered offline by
 * scripts/build_word_audio.py and bundled with a sha256). There is no on-device or remote TTS at runtime.
 */
export type AudioRef = {
  /** Path inside the pack, e.g. "w/shalom.m4a". */
  file: string;
  source: "recorded" | "synth";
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

/** Rejects anything that is not a recording or a pre-rendered clip with a speaker/voice and a licence. */
export function validRef(ref: unknown): ref is AudioRef {
  const r = ref as AudioRef;
  return Boolean(r && typeof r.file === "string" && r.file && (r.source === "recorded" || r.source === "synth") && r.speaker && r.license && !r.file.includes(".."));
}

export function validatePack(pack: AudioPack): string[] {
  const problems: string[] = [];
  if (!pack.id || !/^[a-z0-9-]+$/.test(pack.id)) problems.push("bad pack id");
  if (!(pack.base === "bundled" || pack.base.startsWith("https://"))) problems.push("pack base must be bundled or https");
  for (const [key, ref] of Object.entries(pack.items || {})) if (!validRef(ref)) problems.push(`item ${key} is not a licensed recording or pre-rendered clip`);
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

/** A clip the store build may play: bundled, licensed, and carrying a real sha256. Remote URLs are not played. */
export function isBundledRecording(pack: AudioPack, ref: AudioRef): boolean {
  return pack.base === "bundled" && validRef(ref) && Boolean(ref.sha256) && sha256Matches(ref.sha256, ref.sha256);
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

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/** SHA-256 of file bytes, lowercase hex. Used to confirm a bundled recording before it plays. */
export function sha256Bytes(data: Uint8Array): string {
  const bitLen = data.length * 8;
  const withPad = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  withPad.set(data);
  withPad[data.length] = 0x80;
  const view = new DataView(withPad.buffer);
  view.setUint32(withPad.length - 4, bitLen >>> 0, false);
  view.setUint32(withPad.length - 8, Math.floor(bitLen / 0x100000000), false);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  for (let offset = 0; offset < withPad.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((n) => n.toString(16).padStart(8, "0")).join("");
}
