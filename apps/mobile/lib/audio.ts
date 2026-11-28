/**
 * Recorded-audio playback (feature flag `recordedAudio`, OFF in 1.0; no audio ships in 1.0).
 *
 * Web plays through HTMLAudioElement. Native playback and offline downloads need modules the 1.0 binary
 * does not include (expo-audio, expo-file-system); register adapters for them when audio packs exist:
 *
 *   setAudioPlayer({ play: async (uri) => { const p = createAudioPlayer({ uri }); p.play(); } });
 *   setAudioStore({ has, download, uriFor });   // see docs/audio.md
 */
import { Platform } from "react-native";
import indexData from "@/content/audio/index.json";
import { cachePath, findAudio, remoteUrl, type AudioIndex } from "./audio-core";
import { flag } from "./flags";

export type AudioPlayer = { play(uri: string): Promise<void>; stop?(): void };
export type AudioStore = { has(path: string): Promise<boolean>; uriFor(path: string): string; download(url: string, path: string): Promise<boolean> };

const index = indexData as unknown as AudioIndex;
let player: AudioPlayer | null = null;
let store: AudioStore | null = null;

function webPlayer(): AudioPlayer | null {
  if (Platform.OS !== "web") return null;
  const AudioCtor = (globalThis as { Audio?: new (src: string) => { play(): Promise<void>; pause(): void } }).Audio;
  if (!AudioCtor) return null;
  let current: { pause(): void } | null = null;
  return {
    async play(uri) {
      current?.pause();
      const el = new AudioCtor(uri);
      current = el;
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

/** True when the flag is on, a player exists and there is a recording for this text. */
export function hasAudio(he: string | null | undefined): boolean {
  return flag("recordedAudio") && activePlayer() !== null && findAudio(index, he) !== null;
}

/** Plays the recording: from the offline cache when downloaded, otherwise streamed from the pack URL. */
export async function playAudio(he: string): Promise<boolean> {
  const hit = findAudio(index, he);
  const p = activePlayer();
  if (!flag("recordedAudio") || !hit || !p) return false;
  const path = cachePath(hit.pack, hit.ref);
  let uri: string | null = null;
  if (store && (await store.has(path))) uri = store.uriFor(path);
  else uri = remoteUrl(hit.pack, hit.ref);
  if (!uri) return false;
  try {
    await p.play(uri);
    return true;
  } catch {
    return false;
  }
}
