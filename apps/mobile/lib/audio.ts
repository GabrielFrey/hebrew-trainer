/**
 * Recorded-audio playback (feature flag `recordedAudio`, on in the first store build).
 *
 * Only a bundled native-speaker clip whose sha256 matches the file is played. There is no TTS and no
 * remote stream. The play button stays hidden when the item has no such clip. Web uses HTMLAudioElement;
 * native playback is registered from `lib/audio-native.ts` (expo-audio).
 */
import { Platform } from "react-native";
import indexData from "@/content/audio/index.json";
import { BUNDLED_AUDIO } from "./audio-bundle";
import { cachePath, findAudio, isBundledRecording, sha256Matches, type AudioIndex, type AudioRef } from "./audio-core";
import { flag } from "./flags";

export type AudioPlayer = { play(uri: string, rate?: number): Promise<void>; stop?(): void };
export type AudioStore = {
  has(path: string): Promise<boolean>;
  uriFor(path: string): string;
  download(url: string, path: string): Promise<boolean>;
  /** Hex sha256 of a cached file. Required before playing a clip that declares `sha256`. */
  digest?(path: string): Promise<string | null>;
};

const index = indexData as unknown as AudioIndex;
let player: AudioPlayer | null = null;
let store: AudioStore | null = null;

function webPlayer(): AudioPlayer | null {
  if (Platform.OS !== "web") return null;
  const AudioCtor = (globalThis as { Audio?: new (src: string) => { play(): Promise<void>; pause(): void } }).Audio;
  if (!AudioCtor) return null;
  let current: { pause(): void } | null = null;
  return {
    async play(uri, rate) {
      current?.pause();
      const el = new AudioCtor(uri);
      current = el;
      const withRate = el as { play(): Promise<void>; playbackRate?: number };
      if (typeof rate === "number") withRate.playbackRate = rate;
      await el.play();
    },
    stop() {
      current?.pause();
    },
  };
}

export function setAudioPlayer(next: AudioPlayer | null) {
  player = next;
}

export function setAudioStore(next: AudioStore | null) {
  store = next;
}

function activePlayer(): AudioPlayer | null {
  return player || webPlayer();
}

function bundledClip(ref: AudioRef): boolean {
  const listed = BUNDLED_AUDIO[ref.file];
  return Boolean(listed && ref.sha256 && sha256Matches(listed.sha256, ref.sha256));
}

/** Synthetic clips play only while the `synthAudio` flag is on (off: see docs/audio.md). */
function allowed(ref: AudioRef): boolean {
  return ref.source !== "synth" || flag("synthAudio");
}

/** True when the flag is on, a player exists, and this text has a verified bundled recording. */
export function hasAudio(he: string | null | undefined): boolean {
  const hit = findAudio(index, he);
  return flag("recordedAudio") && activePlayer() !== null && hit !== null && isBundledRecording(hit.pack, hit.ref) && allowed(hit.ref) && bundledClip(hit.ref);
}

/** Plays the bundled recording after its sha256 matches. Remote audio is never fetched. */
export async function playAudio(he: string, rate = 1): Promise<boolean> {
  const hit = findAudio(index, he);
  const p = activePlayer();
  if (!flag("recordedAudio") || !hit || !p || !isBundledRecording(hit.pack, hit.ref) || !allowed(hit.ref) || !bundledClip(hit.ref)) return false;
  const path = cachePath(hit.pack, hit.ref);
  if (!store || !store.digest || !(await store.has(path))) return false;
  try {
    const actual = await store.digest(path);
    if (!sha256Matches(actual, hit.ref.sha256)) return false;
    await p.play(store.uriFor(path), rate);
    return true;
  } catch {
    return false;
  }
}
