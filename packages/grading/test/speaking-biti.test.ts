import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { speakingBitiSize, speakingFace, wordsFollowed } from "../../../apps/mobile/lib/speaking-biti.ts";

const app = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile");
const src = (file: string) => readFileSync(join(app, file), "utf8");

test("glad when understood, sad when not, cheering in between", () => {
  assert.deepEqual(speakingFace("result", "understood"), { mood: "happy", state: "correct" });
  assert.deepEqual(speakingFace("result", "almost"), { mood: "idle", state: "tap" });
  assert.deepEqual(speakingFace("result", "retry"), { mood: "sad", state: "droop" });
});

test("never sad at silence, a refused microphone or a broken recording", () => {
  for (const phase of ["idle", "opening", "listening", "thinking", "denied", "settings", "unsupported", "failed"])
    for (const verdict of [null, "retry"] as const) assert.notEqual(speakingFace(phase, verdict).mood, "sad", phase);
  assert.notEqual(speakingFace("result", null).mood, "sad");
  assert.equal(speakingFace("listening", null).state, "listen");
});

test("words are counted as they are recognised", () => {
  const target = "אֲנִי רוֹצֶה קָפֶה";
  assert.deepEqual(["", "אני", "אני רוצה", "אני רוצה תה", "אני רוצה קפה"].map((said) => wordsFollowed(target, said)), [0, 1, 2, 2, 3]);
});

test("at least twice the old size on every screen", () => {
  assert.deepEqual([320, 667, 852, 956, 1366].map(speakingBitiSize), [112, 133, 170, 176, 176]);
});

test("one Biti in the speaking step: the small one of the lesson steps aside", () => {
  assert.match(src("components/PronounceStep.tsx"), /<SpeakingBiti /);
  assert.match(src("components/LessonEngine.tsx"), /current\.kind === "pronounce" \? null : \(\s*<View pointerEvents="none"/);
});
