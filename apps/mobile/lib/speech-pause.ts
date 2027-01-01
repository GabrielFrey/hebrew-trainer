/**
 * "I can't speak now": lessons leave the say-it-aloud step out for a quarter of an hour, then it comes back by itself.
 * Kept on the device, so closing the app does not bring the step back early. Practice → Pronunciation ignores it:
 * whoever opens that can speak.
 */
export const SPEECH_PAUSE_MS = 15 * 60 * 1000;

type Store = { get: (key: string) => Promise<string | null>; set: (key: string, value: string) => Promise<unknown> };

const KEY = "biti_speech_pause_v1";

export function createSpeechPause(store: Store, now: () => number = Date.now) {
  let until = 0;
  let read: Promise<void> | null = null;
  return {
    /** Read the saved pause once. A failed read means no pause. */
    load(): Promise<void> {
      read ??= store.get(KEY).then((raw) => {
        // A pause set while the read was on its way wins.
        until = Math.max(until, Number(raw) || 0);
      }).catch(() => undefined);
      return read;
    },
    start(): void {
      until = now() + SPEECH_PAUSE_MS;
      void store.set(KEY, String(until)).catch(() => undefined);
    },
    /** A saved time further away than one pause means the clock was moved back: it does not count. */
    active(): boolean {
      const left = until - now();
      return left > 0 && left <= SPEECH_PAUSE_MS;
    },
  };
}
