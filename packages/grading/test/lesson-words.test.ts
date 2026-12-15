import assert from "node:assert/strict";
import test from "node:test";
import {
  ENGINE_MIN,
  WORD_REPEAT_MAX,
  challengeWords,
  limitRepeats,
  type LessonChallenge,
} from "../../../apps/mobile/lib/lesson-engine.ts";

const ask = (id: string, he: string, kind: LessonChallenge["kind"] = "multipleChoice"): LessonChallenge => ({
  id,
  kind,
  graded: true,
  prompt: {},
  hebrewClean: he,
  lexemeId: he,
});

test("a word is the subject of at most four challenges, and introductions are never dropped", () => {
  const list: LessonChallenge[] = [
    ask("n1", "שולחן", "newWord"),
    ...Array.from({ length: 6 }, (_, i) => ask(`s${i}`, "שולחן")),
    ...Array.from({ length: 16 }, (_, i) => ask(`o${i}`, ["כיסא", "מיטה", "דלת", "חלון"][i % 4])),
  ];
  const out = limitRepeats(list);
  assert.ok(out.some((c) => c.id === "n1"));
  assert.ok(out.filter((c) => challengeWords(c).includes("שולחן")).length <= WORD_REPEAT_MAX);
  assert.ok(out.length >= ENGINE_MIN);
});

test("a lesson is never cut below the minimum length", () => {
  const list = Array.from({ length: ENGINE_MIN }, (_, i) => ask(`s${i}`, "שולחן"));
  assert.equal(limitRepeats(list).length, ENGINE_MIN);
});

test("the same word is not asked twice in a row when another challenge can go between", () => {
  const list = [ask("a1", "שולחן"), ask("a2", "שולחן"), ask("b1", "כיסא"), ask("c1", "מיטה")];
  const out = limitRepeats(list);
  for (let i = 1; i < out.length; i++) {
    const prev = new Set(challengeWords(out[i - 1]));
    assert.ok(!challengeWords(out[i]).some((w) => prev.has(w)), `${out[i - 1].id} then ${out[i].id}`);
  }
});

test("function words are not counted as repeated words", () => {
  assert.deepEqual(challengeWords(ask("x", "אני")), []);
});
