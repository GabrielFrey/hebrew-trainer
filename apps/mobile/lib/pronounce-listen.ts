/**
 * One recording for the "say it aloud" step: start, notice the end of speech, collect the text, put the audio
 * session back. The recognizer is passed in, so this file has no native import and runs under node:test.
 *
 * The voice stays on the phone: recognition is on-device only (the package refuses to start otherwise), no
 * recording file is written, and the text goes back to the caller and nowhere else.
 */

export type AudioSession = { category: string; categoryOptions: string[]; mode: string };
export type Permission = { granted: boolean; canAskAgain: boolean; restricted?: boolean };

/** The part of expo-speech-recognition this step uses. */
export type Recognizer = {
  start(options: Record<string, unknown>): void;
  stop(): void;
  abort(): void;
  addListener(event: string, run: (payload: any) => void): { remove(): void };
  getAudioSessionCategoryAndOptionsIOS(): AudioSession;
  setCategoryIOS(session: AudioSession): void;
  setAudioSessionActiveIOS(active: boolean, options: { notifyOthersOnDeactivation: boolean }): void;
  getMicrophonePermissionsAsync(): Promise<Permission>;
  requestMicrophonePermissionsAsync(): Promise<Permission>;
  getSpeechRecognizerPermissionsAsync(): Promise<Permission>;
  requestSpeechRecognizerPermissionsAsync(): Promise<Permission>;
};

// First guesses from device recordings; to be calibrated with learners.
/** The whole recording, also in a noisy place where the silence below never comes. */
export const MAX_MS = 15_000;
/** Nothing said yet: stop waiting. */
export const NO_SPEECH_MS = 7000;
/** Neither voice nor new words for this long: the learner has finished. */
export const END_SILENCE_MS = 2500;
/** Loudness that counts as a voice, on the package's scale of -2 (silence) to 10. A quiet room stays below -1. */
export const VOICE_FROM = -0.5;
/** Keep listening a little after a tap on "Done", so the last word is not cut. */
export const TAIL_MS = 300;
/** Longest wait for the microphone to open, for the final text, and for the recognizer to let go. */
export const START_WAIT_MS = 5000;
export const FINAL_WAIT_MS = 3000;
export const RELEASE_WAIT_MS = 1000;

export const START_OPTIONS = {
  lang: "he-IL",
  requiresOnDeviceRecognition: true,
  interimResults: true,
  maxAlternatives: 1,
  // Without this the package ends the recording at the first pause on iOS 18 and later, and the last word is lost.
  continuous: true,
  addsPunctuation: false,
  recordingOptions: { persist: false },
  volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
} as const;

/** "unsupported": this phone cannot do it, do not offer again. "failed": something broke, another try is fine. */
export type ListenEnd = { kind: "heard"; text: string } | { kind: "unsupported" } | { kind: "failed" };

export type ListenHandlers = {
  onStart?: () => void;
  onThinking?: () => void;
  onVolume?: (value: number) => void;
  /** Everything heard so far, each time it changes. For a live reaction only, never for the verdict. */
  onWords?: (text: string) => void;
  onEnd: (end: ListenEnd) => void;
};

const UNSUPPORTED = new Set(["service-not-allowed", "language-not-supported", "not-allowed"]);
const SILENT = new Set(["no-speech", "aborted"]);

/** Joins the pieces between pauses. A later piece may repeat the earlier text from its start: then it replaces it. */
export function joinHeard(heard: string, piece: string): string {
  const next = piece.trim();
  if (!next) return heard;
  if (!heard || next === heard || next.startsWith(`${heard} `)) return next;
  return `${heard} ${next}`;
}

/** The session as it was before the first recording; kept until it is restored, even if another run starts first. */
let before: AudioSession | null = null;
let lastRun = 0;

function restoreSession(recognizer: Recognizer, run: number): void {
  if (run !== lastRun || !before) return;
  const session = before;
  before = null;
  try {
    recognizer.setCategoryIOS(session);
  } catch {
    // The next playback sets what it needs.
  }
  try {
    recognizer.setAudioSessionActiveIOS(false, { notifyOthersOnDeactivation: true });
  } catch {
    // Something else is already playing.
  }
}

export function listen(recognizer: Recognizer, handlers: ListenHandlers): { stop: () => void; cancel: () => void } {
  const run = ++lastRun;
  let phase: "starting" | "listening" | "thinking" | "over" = "starting";
  let heard = "";
  let partial = "";
  let error: string | null = null;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let quietAt = 0;
  let limit: ReturnType<typeof setTimeout> | undefined;

  const clear = () => {
    clearTimeout(quiet);
    clearTimeout(limit);
  };

  const stopAt = (at: number) => {
    quietAt = at;
    clearTimeout(quiet);
    quiet = setTimeout(stop, at - Date.now());
  };

  const outcome = (): ListenEnd => {
    if (error === "interrupted") return { kind: "failed" };
    const text = joinHeard(heard, partial);
    if (text) return { kind: "heard", text };
    if (error && UNSUPPORTED.has(error)) return { kind: "unsupported" };
    return error && !SILENT.has(error) ? { kind: "failed" } : { kind: "heard", text: "" };
  };

  const subscriptions = [
    recognizer.addListener("start", () => {
      if (phase !== "starting") return;
      phase = "listening";
      clear();
      stopAt(Date.now() + NO_SPEECH_MS);
      limit = setTimeout(stop, MAX_MS);
      handlers.onStart?.();
    }),
    recognizer.addListener("volumechange", (event: { value: number }) => {
      if (phase !== "listening") return;
      // Words come later than the voice: counting from the last word cut learners off as they went on after a pause.
      if (event.value >= VOICE_FROM) stopAt(Math.max(quietAt, Date.now() + END_SILENCE_MS));
      handlers.onVolume?.(event.value);
    }),
    recognizer.addListener("result", (event: { isFinal: boolean; results: Array<{ transcript: string }> }) => {
      if (phase === "over" || phase === "starting") return;
      const text = event.results[0]?.transcript ?? "";
      if (event.isFinal) {
        heard = joinHeard(heard, text || partial);
        partial = "";
      } else {
        partial = text;
      }
      if (phase === "listening" && text.trim()) {
        stopAt(Date.now() + END_SILENCE_MS);
        handlers.onWords?.(joinHeard(heard, partial));
      }
    }),
    recognizer.addListener("error", (event: { error: string }) => {
      if (phase === "over") return;
      error ??= event.error;
      // "end" normally follows; when the start itself fails it may not.
      clear();
      limit = setTimeout(finish, RELEASE_WAIT_MS);
    }),
    recognizer.addListener("end", () => {
      // A late "end" of the previous recording must not close this one.
      if (phase === "starting" && !error) return;
      finish();
    }),
  ];

  /** The recognizer has let go of the microphone: restore playback, then report. */
  function finish() {
    if (phase === "over") return;
    phase = "over";
    clear();
    for (const subscription of subscriptions) subscription.remove();
    restoreSession(recognizer, run);
    handlers.onEnd(outcome());
  }

  /** Ends the recording when the recognizer does not end it itself; the session waits for the microphone to close. */
  function release(report: boolean) {
    if (phase === "over") return;
    // Leaving mid-recording: "stop" closes the microphone as the usual end does. "abort" at once froze the next
    // screen for a moment, so it is kept for a recognizer that does not let go.
    const gently = phase === "listening" && !report;
    phase = "over";
    clear();
    for (const subscription of subscriptions) subscription.remove();
    let released = false;
    const done = () => {
      if (released) return;
      released = true;
      clearTimeout(wait);
      ended.remove();
      restoreSession(recognizer, run);
      if (report) handlers.onEnd(outcome());
    };
    const wait = setTimeout(() => {
      // Not when a new recording has begun: this would end that one.
      if (gently && run === lastRun) recognizer.abort();
      done();
    }, RELEASE_WAIT_MS);
    const ended = recognizer.addListener("end", done);
    try {
      if (gently) recognizer.stop();
      else recognizer.abort();
    } catch {
      done();
    }
  }

  function stop() {
    if (phase !== "listening") return;
    phase = "thinking";
    clear();
    handlers.onThinking?.();
    quiet = setTimeout(() => recognizer.stop(), TAIL_MS);
    limit = setTimeout(() => release(true), TAIL_MS + FINAL_WAIT_MS);
  }

  limit = setTimeout(() => {
    error ??= "start-timeout";
    release(true);
  }, START_WAIT_MS);
  try {
    before ??= recognizer.getAudioSessionCategoryAndOptionsIOS();
    recognizer.start(START_OPTIONS);
  } catch {
    error = "start-failed";
    clear();
    // After this function returns, so the caller already holds the handle.
    limit = setTimeout(finish, 0);
  }

  return { stop, cancel: () => release(false) };
}

export type Access = "granted" | "denied" | "settings" | "unsupported";

/**
 * Microphone first, then speech recognition, each with its own system question and only after the learner tapped.
 * "denied": refused just now or can still be asked. "settings": only the Settings app can change it.
 */
export async function askToListen(recognizer: Recognizer): Promise<Access> {
  const steps = [
    [() => recognizer.getMicrophonePermissionsAsync(), () => recognizer.requestMicrophonePermissionsAsync()],
    [() => recognizer.getSpeechRecognizerPermissionsAsync(), () => recognizer.requestSpeechRecognizerPermissionsAsync()],
  ];
  for (const [read, request] of steps) {
    let permission = await read();
    if (!permission.granted && permission.canAskAgain && !permission.restricted) permission = await request();
    if (permission.restricted) return "unsupported";
    if (!permission.granted) return permission.canAskAgain ? "denied" : "settings";
  }
  return "granted";
}
