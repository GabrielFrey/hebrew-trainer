import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { mergeCatalog, type Catalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { DEFAULTS } from "../../../apps/mobile/lib/flags-core.ts";
import { hebrewTokens, makeWordGate } from "../../../apps/mobile/lib/lesson-words.ts";
import {
  ENGINE_MAX,
  PRONOUNCE_WORDS,
  buildExamScript,
  buildLessonScript,
  challengeIssues,
  engineAccuracy,
  startEngine,
  stepEngine,
  type EngineLesson,
  type LessonChallenge,
} from "../../../apps/mobile/lib/lesson-engine.ts";
import { makeSpokenPlan } from "../../../apps/mobile/lib/spoken-plan.ts";
import { comparePronunciation } from "../../speech/src/index.ts";

const app = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile");
const read = (name: string) => JSON.parse(readFileSync(join(app, "content", name), "utf8"));
const sourced = read("sourced-lessons.json");
const merged = mergeCatalog(read("published.json") as Catalog, read("curriculum.json") as Curriculum, {
  ...sourced,
  lessons: [...sourced.lessons, ...(read("topic-lessons.json").lessons || [])],
});
const gates = new Set<string>((merged.catalog as { gateKinds?: string[] }).gateKinds || []);
const skip = (kind?: string) => gates.has(kind || "lesson");
const lessons = merged.catalog.lessons.map((item) => merged.lesson(item.slug) || item);
const gate = makeWordGate(lessons as never, merged.catalog.levels.map((row) => row.id), skip);

const plan = makeSpokenPlan(lessons.filter((item) => !skip(item.kind)) as unknown as EngineLesson[], merged.catalog.levels, (slug) => gate(slug) || undefined);

/** Every lesson built twice, as the app does with the flag off and on. */
const built = lessons
  .filter((spec) => !skip(spec.kind) && spec.kind !== "exam" && (spec.vocabulary || []).length)
  .map((spec) => {
    const lesson = spec as unknown as EngineLesson;
    const allowed = gate(spec.slug)!;
    return { lesson, allowed, off: buildLessonScript(lesson, { allowed })!, on: buildLessonScript(lesson, { allowed, pronounce: plan.get(spec.slug) })! };
  });
const spoken = built.flatMap((row) => row.on.filter((c) => c.kind === "pronounce").map((step) => ({ ...row, step })));
const withStep = spoken[0];

test("the flag is off, and without it no lesson has the step", () => {
  assert.equal(DEFAULTS.pronunciation, false);
  assert.equal(built.some((row) => row.off.some((c) => c.kind === "pronounce")), false);
  assert.match(readFileSync(join(app, "lib/local-api.ts"), "utf8"), /pronounce: flag\("pronunciation"\) \? spokenPhrase\(spec\.slug\) : null/);
});

test("the step is extra: the rest of every lesson is the same, byte for byte", () => {
  for (const { lesson, off, on } of built) {
    assert.equal(JSON.stringify(on.filter((c) => c.kind !== "pronounce")), JSON.stringify(off), lesson.slug);
    assert.ok(on.length <= ENGINE_MAX + 1 && on.length - off.length <= 1, lesson.slug);
  }
});

test("every lesson from Bet on has the step, Pre-Alef and Alef have none", () => {
  for (const { lesson, on } of built) {
    const early = lesson.level === "starter" || lesson.level === "beginner";
    assert.equal(on.filter((c) => c.kind === "pronounce").length, early ? 0 : 1, lesson.slug);
  }
});

test("a borrowed phrase comes from an earlier lesson that is surely behind the learner", () => {
  const behind: Record<string, string[]> = {
    elementary: ["beginner"],
    intermediate: ["beginner", "elementary"],
    upper: ["beginner", "elementary", "intermediate"],
    slang: ["beginner"],
    vocab1: ["beginner"],
    idioms: ["beginner", "elementary", "intermediate", "upper"],
    advanced: ["beginner", "elementary", "intermediate", "upper"],
    literary: ["beginner", "elementary", "intermediate", "upper", "advanced"],
    fluent: ["beginner", "elementary", "intermediate", "upper", "advanced"],
  };
  const clean = (value: unknown) => hebrewTokens(value).join(" ");
  const seen = new Map<string, Set<string>>();
  let borrowed = 0;
  for (const { id: level } of merged.catalog.levels) {
    const texts = seen.set(level, new Set()).get(level)!;
    for (const { lesson, step } of built.filter((row) => row.lesson.level === level).map((row) => ({ ...row, step: row.on.find((c) => c.kind === "pronounce") }))) {
      const own = (lesson.vocabulary || []).map((row) => clean(row.example_he)).filter(Boolean);
      for (const text of own) texts.add(text);
      if (!step) continue;
      const text = clean(step.hebrewNikud);
      if (!own.includes(text)) borrowed += 1;
      assert.ok([level, ...behind[level]].some((id) => seen.get(id)?.has(text)), `${lesson.slug} ${text}`);
    }
  }
  assert.ok(borrowed > 1000, String(borrowed));
});

test("the same phrase never comes back within five lessons of a level", () => {
  const last = new Map<string, number>();
  built.forEach(({ lesson, on }) => {
    const step = on.find((c) => c.kind === "pronounce");
    if (!step) return;
    const at = built.filter((row) => row.lesson.level === lesson.level).findIndex((row) => row.lesson === lesson);
    const key = `${lesson.level}:${step.hebrewClean}`;
    if (last.has(key)) assert.ok(at - last.get(key)! > 5, `${lesson.slug} ${step.hebrewClean}`);
    last.set(key, at);
  });
});

test("the phrase is 3–4 words, all met before, with a translation", () => {
  assert.ok(spoken.length > 100, String(spoken.length));
  for (const { lesson, allowed, step } of spoken) {
    const words = hebrewTokens(step.hebrewClean);
    assert.ok(words.length >= PRONOUNCE_WORDS.min && words.length <= PRONOUNCE_WORDS.max, `${lesson.slug} ${step.hebrewClean}`);
    assert.deepEqual(words.filter((word) => !allowed(word)), [], lesson.slug);
    assert.deepEqual(challengeIssues(step), [], lesson.slug);
    assert.deepEqual(Object.keys(step.prompt).sort(), ["en", "es", "fr", "he", "ru", "uk"]);
    // Phase 1a must accept the phrase when it is heard exactly as the lesson writes it.
    assert.equal(comparePronunciation(step.hebrewNikud!, step.hebrewClean!).verdict, "understood", lesson.slug);
  }
});

test("the step comes after the questions, and a picture stays last", () => {
  for (const { lesson, on, step } of spoken) {
    const after = on.slice(on.indexOf(step) + 1).map((c) => c.kind);
    assert.ok(after.length === 0 || (after.length === 1 && after[0] === "describe_picture"), `${lesson.slug} ${after}`);
  }
});

test("exams never have it", () => {
  const exam = buildLessonScript({ ...withStep.lesson, kind: "exam" }, { allowed: withStep.allowed, pronounce: withStep.step });
  assert.equal(exam?.some((c) => c.kind === "pronounce"), false);
  assert.equal((buildExamScript(withStep.lesson) || []).some((c) => c.kind === "pronounce"), false);
});

test("whatever happens in the step, it costs nothing and never blocks the lesson", () => {
  const { on } = withStep;
  const play = (script: LessonChallenge[], spokenOk: boolean) => {
    let state = startEngine(script.map((c) => c.id));
    for (let guard = 0; state.phase !== "completed" && guard < 100; guard++) {
      const current = script.find((c) => c.id === state.queue[state.cursor])!;
      state = stepEngine(state, { type: "check", correct: current.kind === "pronounce" ? spokenOk : true }, script);
      state = stepEngine(stepEngine(state, { type: "show" }, script), { type: "continue" }, script);
    }
    return state;
  };
  const without = play(withStep.off, true);
  for (const ok of [true, false]) {
    const state = play(on, ok);
    assert.equal(state.phase, "completed");
    assert.equal(state.queue.length, on.length, "the step is not asked again");
    assert.deepEqual([state.xp, state.combo, engineAccuracy(state, on)], [without.xp, without.combo, 1]);
    assert.deepEqual(state.first, without.first, "nothing for the review schedule");
  }
});

test("the screen lets the learner go on without any check", () => {
  const ui = readFileSync(join(app, "components/LessonEngine.tsx"), "utf8");
  assert.match(ui, /seenOnly = current\?\.kind === "newWord" \|\| current\?\.kind === "pronounce"/);
  assert.match(ui, /current\.kind === "pronounce" \? <PronounceStep/);
});

test("the recording step compares with the pointed phrase: said right, every phrase is understood", () => {
  for (const { step } of spoken) assert.equal(comparePronunciation(step.hebrewNikud || step.hebrewClean || "", step.hebrewClean || "").verdict, "understood", step.id);
});
