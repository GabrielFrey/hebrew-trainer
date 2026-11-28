/**
 * Native playback for bundled recordings. Registers the expo-audio player.
 * Does not record, does not download, and does not synthesise speech.
 * A clip plays only after sha256Bytes of its bytes matches the index.
 */
import { Platform } from "react-native";
import { BUNDLED_AUDIO } from "./audio-bundle";
import { sha256Bytes } from "./audio-core";
import { setAudioPlayer, setAudioStore } from "./audio";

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
    .then(({ createAudioPlayer }) => {
      setAudioPlayer({
        async play(uri, rate) {
          current?.pause?.();
          current?.release?.();
          const player = createAudioPlayer({ uri });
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
          const bytes = await readBytes(file);
          return bytes ? sha256Bytes(bytes) : null;
        },
      });
    })
    .catch(() => undefined);
}
