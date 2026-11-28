import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { mergeCatalog, type Catalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { DEFAULTS } from "../../../apps/mobile/lib/flags-core.ts";
import { applyLessonMigration } from "../../../apps/mobile/lib/lesson-migration.ts";
import {
  ENGINE_MAX,
  ENGINE_MIN,
  buildLessonScript,
  engineAccuracy,
  gradeChallenge,
  hebrewOutsideSources,
  nikudFaded,
  startEngine,
  stepEngine,
} from "../../../apps/mobile/lib/lesson-engine.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
const published = JSON.parse(readFileSync(join(root, "published.json"), "utf8")) as Catalog;
const data = JSON.parse(readFileSync(join(root, "curriculum.json"), "utf8")) as Curriculum;
const { lesson } = mergeCatalog(published, data);

test("lesson engine flag is on and a script is 10–14 verified challenges", () => {
  assert.equal(DEFAULTS.lessonEngineV2, true);
  const sample = ["words-yes-no", "bet-food-1", "script-alef-he", data.stages[0].lessons[0].slug];
  for (const slug of sample) {
    const spec = lesson(slug);
    assert.ok(spec, slug);
    const script = buildLessonScript(spec);
    assert.ok(script, slug);
    assert.ok(script.length >= ENGINE_MIN && script.length <= ENGINE_MAX, `${slug} ${script.length}`);
    assert.equal(new Set(script.map((item) => item.id)).size, script.length, slug);
    assert.equal(hebrewOutsideSources(script, spec).join("|"), "", slug);
    assert.equal(script.some((item) => item.kind === "listening"), false, slug);
    assert.ok(script.some((item) => item.kind === "newWord" || item.kind === "multipleChoice" || item.kind === "freeInput"), slug);
  }
});

test("listening is added only for a confirmed recording", () => {
  const spec = lesson("words-yes-no");
  assert.ok(spec);
  const row = spec.vocabulary.find((item) => item.lemma);
  assert.ok(row);
  const pool = [
    { lemma: "אבא", pointed: "אַבָּא", unpointed: "אבא", en: "dad", ru: "папа" },
    { lemma: "אמא", pointed: "אִמָּא", unpointed: "אמא", en: "mom", ru: "мама" },
    { lemma: "כן", pointed: "כֵּן", unpointed: "כן", en: "yes", ru: "да" },
  ];
  const withAudio = {
    ...spec,
    vocabulary: spec.vocabulary.map((item) => (item === row ? { ...item, audio: "clip-1" } : item)),
  };
  const silent = buildLessonScript(withAudio, { pool, audioOk: () => false });
  const heard = buildLessonScript(withAudio, { pool, audioOk: (ref) => ref === "clip-1" });
  assert.equal(silent?.some((item) => item.kind === "listening"), false);
  assert.equal(heard?.some((item) => item.kind === "listening" && item.audioUrl === "clip-1"), true);
});

test("a wrong challenge returns to the end and blocks completion", () => {
  const spec = lesson("words-yes-no");
  assert.ok(spec);
  const script = buildLessonScript(spec);
  assert.ok(script);
  let state = startEngine(script.map((item) => item.id));
  const first = script.find((item) => item.graded) || script[0];
  state = { ...state, cursor: state.queue.indexOf(first.id) };
  state = stepEngine(state, { type: "check", correct: false }, script);
  assert.equal(state.phase, "checking");
  state = stepEngine(state, { type: "show" }, script);
  assert.equal(state.phase, "feedbackShown");
  state = stepEngine(state, { type: "continue" }, script);
  assert.equal(state.phase, "answering");
  assert.equal(state.queue[state.queue.length - 1], first.id);
  assert.equal(state.phase === "completed", false);
  const graded = script.filter((item) => item.graded);
  const mc = graded.find((item) => (item.accepted || []).includes("right"));
  if (mc) {
    const right = gradeChallenge(mc, { value: "right" });
    const wrong = gradeChallenge(mc, { value: "nope" });
    assert.equal(right.result, "correct");
    assert.equal(wrong.result, "incorrect");
  }
});

test("accuracy uses the first try and niqqud fades with stability", () => {
  const challenges = [
    { id: "a", kind: "freeInput" as const, graded: true, prompt: { en: "Type" }, accepted: ["שלום"] },
    { id: "b", kind: "freeInput" as const, graded: true, prompt: { en: "Type" }, accepted: ["כן"] },
  ];
  let state = startEngine(["a", "b"]);
  state = stepEngine(stepEngine(state, { type: "check", correct: false }, challenges), { type: "show" }, challenges);
  state = stepEngine(state, { type: "continue" }, challenges);
  state = stepEngine(stepEngine(state, { type: "check", correct: true }, challenges), { type: "show" }, challenges);
  assert.equal(engineAccuracy(state, challenges), 0.5);
  assert.equal(nikudFaded(undefined), false);
  assert.equal(nikudFaded(3.9), false);
  assert.equal(nikudFaded(4), true);
});

test("passed lessons migrate onto split slugs without touching a weaker score", () => {
  const map = { "slang-1": ["slang-2", "slang-3"] };
  const moved = applyLessonMigration({ "slang-1": 0.9 }, map);
  assert.equal(moved.changed, true);
  assert.equal(moved.done["slang-2"], 0.9);
  assert.equal(moved.done["slang-3"], 0.9);
  const kept = applyLessonMigration({ "slang-1": 0.5, "slang-2": 1 }, map);
  assert.equal(kept.done["slang-3"], undefined);
  assert.equal(kept.done["slang-2"], 1);
});
