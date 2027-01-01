import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";
import {
  askToListen,
  END_SILENCE_MS,
  FINAL_WAIT_MS,
  joinHeard,
  listen,
  MAX_MS,
  NO_SPEECH_MS,
  RELEASE_WAIT_MS,
  START_WAIT_MS,
  TAIL_MS,
  VOICE_FROM,
  type ListenEnd,
  type Permission,
  type Recognizer,
} from "../../../apps/mobile/lib/pronounce-listen.ts";

const app = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile");
const src = (file: string) => readFileSync(join(app, file), "utf8");
const PLAYBACK = { category: "soloAmbient", categoryOptions: [], mode: "default" };
const RECORD = { category: "playAndRecord", categoryOptions: [], mode: "measurement" };

/** A recognizer driven by the test: it only notes the calls and holds the audio session. */
function fake(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const calls: string[] = [];
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  let session = PLAYBACK;
  let options: Record<string, unknown> = {};
  const recognizer = {
    start(value) {
      calls.push("start");
      options = value;
      session = RECORD;
    },
    stop: () => void calls.push("stop"),
    abort: () => void calls.push("abort"),
    addListener(event, run) {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set.add(run));
      return { remove: () => void set.delete(run) };
    },
    getAudioSessionCategoryAndOptionsIOS: () => session,
    setCategoryIOS(value) {
      calls.push("restore");
      session = value as typeof PLAYBACK;
    },
    setAudioSessionActiveIOS: (active) => void calls.push(`active:${active}`),
  } as Recognizer;
  const ends: ListenEnd[] = [];
  return {
    recognizer,
    calls,
    ends,
    options: () => options,
    session: () => session,
    open: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
    emit: (event: string, payload?: unknown) => [...(listeners.get(event) ?? [])].forEach((run) => run(payload)),
    say: (transcript: string, isFinal = false) => [...(listeners.get("result") ?? [])].forEach((run) => run({ isFinal, results: transcript ? [{ transcript }] : [] })),
    // In small steps, so a timer set by another timer runs at its own time.
    wait(ms: number) {
      for (let left = ms; left > 0; left -= 100) t.mock.timers.tick(Math.min(100, left));
    },
    listen: () => listen(recognizer, { onEnd: (end) => ends.push(end) }),
  };
}

test("on-device only, no file, no hints, and a pause does not end the recording", (t) => {
  const f = fake(t);
  f.listen();
  const o = f.options();
  assert.equal(o.lang, "he-IL");
  assert.equal(o.requiresOnDeviceRecognition, true);
  assert.equal(o.continuous, true);
  assert.deepEqual(o.recordingOptions, { persist: false });
  assert.equal("contextualStrings" in o, false);
  f.emit("start");
  f.emit("end");
});

test("words after a pause are kept: the pieces are joined", (t) => {
  const f = fake(t);
  f.listen();
  f.emit("start");
  f.say("גם");
  f.say("גם אני", true);
  f.wait(END_SILENCE_MS - 100);
  assert.deepEqual(f.calls, ["start"]);
  f.say(" בסדר");
  f.wait(END_SILENCE_MS + TAIL_MS);
  assert.deepEqual(f.calls, ["start", "stop"]);
  f.say(" בסדר", true);
  f.say("", true);
  f.emit("end");
  assert.deepEqual(f.ends, [{ kind: "heard", text: "גם אני בסדר" }]);
  assert.equal(joinHeard("גם אני", "גם אני בסדר"), "גם אני בסדר");
  assert.equal(joinHeard("גם אני", "גם אני"), "גם אני");
});

test("the last words count even when they never became final", (t) => {
  const f = fake(t);
  f.listen();
  f.emit("start");
  f.say("גם אני בסדר");
  f.emit("error", { error: "no-speech" });
  f.emit("end");
  assert.deepEqual(f.ends, [{ kind: "heard", text: "גם אני בסדר" }]);
});

test("silence and endless talk both stop by themselves", (t) => {
  const f = fake(t);
  f.listen();
  f.emit("start");
  f.wait(NO_SPEECH_MS + TAIL_MS);
  assert.deepEqual(f.calls, ["start", "stop"]);
  f.emit("error", { error: "no-speech" });
  f.emit("end");
  assert.deepEqual(f.ends, [{ kind: "heard", text: "" }]);

  f.calls.length = 0;
  f.listen();
  f.emit("start");
  for (let ms = 0; ms < MAX_MS; ms += 1000) {
    f.say(`גם ${ms}`);
    f.wait(1000);
  }
  f.wait(TAIL_MS);
  assert.equal(f.calls.includes("stop"), true);
  f.emit("end");
});

test("a voice that goes on holds the recording open until it is quiet", (t) => {
  const f = fake(t);
  const loud = (ms: number) => {
    for (let left = ms; left > 0; left -= 100) {
      f.emit("volumechange", { value: VOICE_FROM + 1 });
      f.wait(100);
    }
  };
  f.listen();
  f.emit("start");
  f.say("מי");
  f.wait(END_SILENCE_MS - 200);
  loud(1500); // speaking again after a pause, no new word written down yet
  assert.deepEqual(f.calls, ["start"]);
  f.say("מי בא");
  f.emit("volumechange", { value: -2 }); // room noise does not count
  f.wait(END_SILENCE_MS + TAIL_MS);
  assert.deepEqual(f.calls, ["start", "stop"]);
  f.emit("end");

  // A late start is not cut either, a short noise at the start does not shorten the wait, and noise has a limit.
  f.calls.length = 0;
  f.listen();
  f.emit("start");
  loud(100);
  f.wait(NO_SPEECH_MS - 300);
  loud(1000);
  assert.deepEqual(f.calls, ["start"]);
  loud(MAX_MS - NO_SPEECH_MS);
  assert.deepEqual(f.calls, ["start", "stop"]);
  f.emit("end");
});

test("a recognizer that does not let go after leaving is aborted, but never a newer recording", (t) => {
  const f = fake(t);
  f.listen().cancel();
  assert.deepEqual(f.calls, ["start", "abort"]); // the microphone was still opening
  f.emit("end");

  f.calls.length = 0;
  let run = f.listen();
  f.emit("start");
  run.cancel();
  f.wait(RELEASE_WAIT_MS);
  assert.deepEqual(f.calls, ["start", "stop", "abort", "restore", "active:false"]);

  f.calls.length = 0;
  run = f.listen();
  f.emit("start");
  run.cancel();
  f.listen();
  f.wait(RELEASE_WAIT_MS);
  assert.deepEqual(f.calls, ["start", "stop", "start"]);
  f.emit("start");
  f.emit("end");
  assert.equal(f.session(), PLAYBACK);
});

test("the audio session is put back once, after the microphone is closed", (t) => {
  const f = fake(t);
  f.listen();
  f.emit("start");
  assert.equal(f.session(), RECORD);
  f.emit("end");
  assert.equal(f.session(), PLAYBACK);
  assert.deepEqual(f.calls, ["start", "restore", "active:false"]);
  assert.equal(f.open(), 0);
});

test("leaving the step aborts, restores the session and reports nothing", (t) => {
  const f = fake(t);
  const run = f.listen();
  f.emit("start");
  run.cancel();
  run.cancel();
  // The same end as usual: the microphone closes at once, and nothing is reported.
  assert.deepEqual(f.calls, ["start", "stop"]);
  f.emit("end");
  assert.equal(f.session(), PLAYBACK);
  f.wait(60_000);
  assert.deepEqual(f.ends, []);
  assert.equal(f.open(), 0);
});

test("a new recording right after a cancelled one still restores the original session", (t) => {
  const f = fake(t);
  f.listen().cancel();
  f.listen();
  f.emit("end"); // the end of the cancelled one
  assert.deepEqual(f.ends, []);
  assert.equal(f.session(), RECORD);
  f.emit("start");
  f.emit("end");
  assert.equal(f.session(), PLAYBACK);
  assert.equal(f.ends.length, 1);
});

test("it never hangs: no start, no final text, or a start that throws", (t) => {
  const f = fake(t);
  f.listen();
  f.wait(START_WAIT_MS + RELEASE_WAIT_MS);
  assert.deepEqual(f.ends.splice(0), [{ kind: "failed" }]);

  const run = f.listen();
  f.emit("start");
  f.say("גם אני");
  run.stop();
  run.stop();
  f.wait(TAIL_MS + FINAL_WAIT_MS);
  f.wait(RELEASE_WAIT_MS);
  assert.deepEqual(f.ends.splice(0), [{ kind: "heard", text: "גם אני" }]);

  f.recognizer.start = () => {
    throw new Error("no module");
  };
  f.listen();
  f.wait(1);
  assert.deepEqual(f.ends, [{ kind: "failed" }]);
  assert.equal(f.open(), 0);
});

test("errors: a phone without on-device Hebrew is told apart from a broken recording", (t) => {
  const f = fake(t);
  for (const [error, kind] of [["not-allowed", "unsupported"], ["service-not-allowed", "unsupported"], ["language-not-supported", "unsupported"], ["audio-capture", "failed"], ["busy", "failed"], ["interrupted", "failed"]]) {
    f.listen();
    f.emit("error", { error });
    f.emit("end");
    assert.equal(f.ends.pop()?.kind, kind, error);
  }
});

test("permissions: two separate questions, and no question after a refusal", async () => {
  const yes: Permission = { granted: true, canAskAgain: true };
  const ask: Permission = { granted: false, canAskAgain: true };
  const no: Permission = { granted: false, canAskAgain: false };
  const run = async (mic: Permission[], speech: Permission[]) => {
    const asked: string[] = [];
    const access = await askToListen({
      getMicrophonePermissionsAsync: async () => mic[0],
      requestMicrophonePermissionsAsync: async () => (asked.push("microphone"), mic[1]),
      getSpeechRecognizerPermissionsAsync: async () => speech[0],
      requestSpeechRecognizerPermissionsAsync: async () => (asked.push("speech"), speech[1]),
    } as Recognizer);
    return [access, ...asked];
  };
  assert.deepEqual(await run([yes], [yes]), ["granted"]);
  assert.deepEqual(await run([ask, yes], [ask, yes]), ["granted", "microphone", "speech"]);
  assert.deepEqual(await run([ask, no], [ask, yes]), ["settings", "microphone"]);
  assert.deepEqual(await run([yes], [no]), ["settings"]);
  assert.deepEqual(await run([yes], [{ ...no, restricted: true }]), ["unsupported"]);
});

test("the words heard so far are reported while listening, and nothing after the end", (t) => {
  const f = fake(t);
  const words: string[] = [];
  listen(f.recognizer, { onWords: (text) => words.push(text), onEnd: (end) => f.ends.push(end) });
  f.say("early");
  f.emit("start");
  f.say("אני");
  f.say("אני רוצה", true);
  f.say("קפה");
  f.emit("end");
  f.say("late");
  assert.deepEqual(words, ["אני", "אני רוצה", "אני רוצה קפה"]);
});

test("the voice has no way out: no network, storage or log in the step", () => {
  for (const file of ["components/PronounceStep.tsx", "components/SpeakingBiti.tsx", "lib/speaking-biti.ts", "lib/pronounce-listen.ts", "lib/speech-recognition.ts", "lib/speech-recognition.ios.ts"]) {
    assert.doesNotMatch(src(file), /fetch\(|XMLHttpRequest|WebSocket|lib\/(api|storage|tutor|events)"|console\.|logMistake|supabase/i, file);
  }
  // Only the iOS file, and only behind the flag, touches the native module.
  assert.doesNotMatch(src("lib/speech-recognition.ts"), /require\(|expo-speech-recognition"/);
  assert.match(src("lib/speech-recognition.ios.ts"), /if \(!flag\("pronunciation"\)\) return null;/);
});

test("both permission texts are in every language, in the app config and in the committed iOS project", () => {
  const plist = src("ios/Biti/Info.plist");
  const config = JSON.parse(src("app.json")).expo;
  for (const lang of Object.keys(config.locales)) {
    const texts = JSON.parse(src(`locales/${lang}.json`)).ios;
    const strings = src(`ios/Biti/Supporting/${lang}.lproj/InfoPlist.strings`);
    for (const key of ["NSMicrophoneUsageDescription", "NSSpeechRecognitionUsageDescription"]) {
      assert.ok(texts[key], `${lang} ${key}`);
      assert.ok(strings.includes(`"${key}" = "${texts[key]}";`), `${lang} ${key} in the iOS project`);
      if (lang === "en") assert.ok(plist.includes(`<string>${texts[key]}</string>`), key);
    }
  }
  assert.ok(config.android.blockedPermissions.includes("android.permission.RECORD_AUDIO"));
});
