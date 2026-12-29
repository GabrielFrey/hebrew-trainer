import { flag } from "./flags";
import type { Recognizer } from "./pronounce-listen";

/** Loaded only behind the flag. A build without the native module (Expo Go, an older binary) gets null. */
export function loadRecognizer(): Recognizer | null {
  if (!flag("pronunciation")) return null;
  try {
    const { ExpoSpeechRecognitionModule } = require("expo-speech-recognition") as typeof import("expo-speech-recognition");
    return ExpoSpeechRecognitionModule as unknown as Recognizer;
  } catch {
    return null;
  }
}
