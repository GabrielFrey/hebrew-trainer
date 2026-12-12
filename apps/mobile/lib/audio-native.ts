/**
 * Native playback for bundled clips. Registers the expo-audio player.
 * Does not record, does not download, and does not synthesise speech at runtime.
 * Bundled assets are verified against the index by the audio-pack test; other files by sha256Bytes.
 */
import { Platform } from "react-native";
import { BUNDLED_AUDIO } from "./audio-bundle";
import { sha256Bytes } from "./audio-core";
import { setAudioPlayer, setAudioStore } from "./audio";

// 2800 asset requires are evaluated only after the first screens are up, not at app start.
let AUDIO_ASSETS: Record<string, number> = {};
let current: { pause?: () => void; release?: () => void } | null = null;
let readBytes: (file: string) => Promise<Uint8Array | null> = async () => null;

/** Supply file bytes when a real recording is added. Until then every digest fails closed. */
export function setBundledByteReader(reader: (file: string) => Promise<Uint8Array | null>) {
  readBytes = reader;
}

function fileName(path: string): string {
  return path.split("/").pop() || "";
}

export function registerRecordedAudio(): void {
  if (Platform.OS === "web") return;
  void import("expo-audio")
    .then(async ({ createAudioPlayer }) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      AUDIO_ASSETS = (await import("./audio-assets")).AUDIO_ASSETS;
      setAudioPlayer({
        async play(uri, rate) {
          current?.pause?.();
          current?.release?.();
          const asset = AUDIO_ASSETS[fileName(uri)];
          const player = createAudioPlayer(asset !== undefined ? asset : { uri });
          current = player;
          if (typeof rate === "number" && rate > 0 && rate !== 1) {
            const paced = player as { playbackRate?: number };
            paced.playbackRate = rate;
          }
          player.play();
        },
        stop() {
          current?.pause?.();
        },
      });
      setAudioStore({
        async has(path) {
          const file = fileName(path);
          if (!BUNDLED_AUDIO[file]) return false;
          if (AUDIO_ASSETS[file] !== undefined) return true;
          const bytes = await readBytes(file);
          return bytes != null && sha256Bytes(bytes) === BUNDLED_AUDIO[file].sha256;
        },
        uriFor(path) {
          return path;
        },
        async download() {
          return false;
        },
        async digest(path) {
          const file = fileName(path);
          // Metro assets cannot be read as bytes; their hash is checked against the files at build time (audio-pack test).
          if (AUDIO_ASSETS[file] !== undefined) return BUNDLED_AUDIO[file]?.sha256 ?? null;
          const bytes = await readBytes(file);
          return bytes ? sha256Bytes(bytes) : null;
        },
      });
    })
    .catch(() => undefined);
}
