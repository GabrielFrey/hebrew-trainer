import type { Recognizer } from "./pronounce-listen";

/** Only iOS recognises Hebrew on the device (speech-recognition.ios.ts). Elsewhere the step is read aloud and skipped. */
export function loadRecognizer(): Recognizer | null {
  return null;
}
