import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { mergeCatalog, type Catalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { ENGINE_MAX, ENGINE_MIN, buildLessonScript } from "../../../apps/mobile/lib/lesson-engine.ts";
import { makePath, type PathCatalog } from "../../../apps/mobile/lib/path-core.ts";
import { lessonOutcomes, pickReview, reviewMode, type ReviewCard } from "../../../apps/mobile/lib/review-plan.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
const read = (name: string) => JSON.parse(readFileSync(join(root, name), "utf8"));
const { catalog, lesson } = mergeCatalog(read("published.json") as Catalog, read("curriculum.json") as Curriculum, read("sourced-lessons.json"));
const plain = (s: string) => s.replace(/[֑-ׇ]/g, "");

test("the first two levels answer from letter tiles and have no picture to describe", () => {
  let typed = 0;
  for (const row of catalog.lessons.filter((item) => item.level === "starter" || item.level === "beginner")) {
    const spec = lesson(row.slug);
    const script = spec && buildLessonScript(spec);
    if (!script) continue;
    assert.equal(script.some((item) => item.kind === "describe_picture"), false, row.slug);
    for (const item of script.filter((one) => one.kind === "freeInput")) {
      typed++;
      const answer = plain(item.accepted?.[0] || "").replace(/\s/g, "");
      for (const ch of answer) assert.ok(item.tiles?.includes(ch), `${item.id} is missing ${ch}`);
      assert.ok((item.tiles?.length || 0) >= new Set(answer).size + 3, item.id);
    }
  }
  assert.ok(typed > 0);
});

test("later levels keep the whole keyboard, and a picture needs a theme", () => {
  const spec = lesson("bet-food-1");
  assert.ok(spec);
  const script = buildLessonScript(spec);
  assert.ok(script);
  assert.equal(script.some((item) => item.tiles), false);
  assert.equal(script.some((item) => item.kind === "describe_picture"), false);
});

test("new words are asked between introductions, not in the order shown", () => {
  const spec = lesson("src-beginner-3");
  assert.ok(spec);
  const script = buildLessonScript(spec);
  assert.ok(script);
  assert.deepEqual(script.slice(0, 4).map((item) => item.kind), ["newWord", "newWord", "multipleChoice", "multipleChoice"]);
  assert.equal(script[2].lexemeId, script[1].lexemeId);
  assert.equal(script[3].lexemeId, script[0].lexemeId);
});

test("earlier words open the lesson without making it longer", () => {
  const spec = lesson("src-beginner-5");
  const earlier = lesson("src-beginner-2")?.vocabulary || [];
  assert.ok(spec);
  const plainScript = buildLessonScript(spec);
  const script = buildLessonScript(spec, { review: earlier });
  assert.ok(plainScript && script);
  assert.deepEqual(script.slice(0, 3).map((item) => [item.id, item.review]), [1, 2, 3].map((n) => [`v2:src-beginner-5:review:${n}`, true]));
  assert.ok(script.length >= ENGINE_MIN && script.length <= ENGINE_MAX);
  assert.equal(new Set(script.map((item) => item.id)).size, script.length);
  assert.ok(script.length <= plainScript.length + 3);
  // Only repeated filler gives way, and every introduction is still there.
  const ids = new Set(script.map((item) => item.id));
  for (const item of plainScript) if (item.kind === "newWord") assert.ok(ids.has(item.id), item.id);
});

test("the vowel lessons are offered to a newcomer and do not send a later learner back", () => {
  for (const slug of ["script-vowels-a-e", "script-vowels-i-o-u"]) {
    const spec = lesson(slug);
    assert.ok(spec, slug);
    assert.ok(buildLessonScript(spec), slug);
  }
  const path = makePath(catalog as unknown as PathCatalog);
  const starter = catalog.lessons.filter((item) => item.level === "starter" && item.kind === "lesson");
  const before = starter.slice(0, starter.findIndex((item) => item.slug === "script-vowels-a-e"));
  const done = Object.fromEntries(before.map((item) => [item.slug, 1]));
  const session = (level: string, extra: Record<string, number> = {}) =>
    ({ user: { level }, done: { ...done, ...extra }, srs: {}, exams: {}, badges: [] }) as never;
  assert.equal(path.buildPath(session("starter")).current_slug, "script-vowels-a-e");
  assert.notEqual(path.buildPath(session("elementary")).current_slug, "script-vowels-a-e");
  const gate = (catalog.checkpointSlugs as Record<string, string>).starter;
  assert.notEqual(path.buildPath(session("starter", { [gate]: 1 })).current_slug, "script-vowels-a-e");
});

const card = (id: string, extra: Partial<ReviewCard> = {}): ReviewCard => ({ id, kind: "word", step: 1, due_day: "2026-05-10", ...extra });

test("due words come first, then slipping ones; words that are neither wait", () => {
  const fsrs = (s: number, lapses: number) => ({ s, d: 5, reps: 3, lapses, last: "2026-05-01" });
  const cards = [
    card("later", { due_day: "2026-06-01", fsrs: fsrs(60, 0) }),
    card("slipping", { due_day: "2026-05-20", fsrs: fsrs(5, 1) }),
    card("due-new", { due_day: "2026-05-09" }),
    card("due-old", { due_day: "2026-05-02" }),
    card("own", { due_day: "2026-05-01" }),
    card("exercise", { kind: "exercise", due_day: "2026-05-01" }),
  ];
  assert.deepEqual(pickReview(cards, "2026-05-10", new Set(["own"]), 3).map((item) => item.id), ["due-old", "due-new", "slipping"]);
});

test("a word is asked harder as it is remembered better", () => {
  assert.deepEqual([0, 1, 2, 3].map((step) => reviewMode(card("a", { step }))), ["choose", "tiles", "tiles", "type"]);
  assert.equal(reviewMode(card("e", { kind: "exercise", step: 0 })), "type");
});

test("a well known word is asked from the meaning to the Hebrew, without showing it", () => {
  const spec = lesson("src-beginner-5");
  const earlier = lesson("src-beginner-2")?.vocabulary || [];
  assert.ok(spec);
  const script = buildLessonScript(spec, { review: earlier.map((row) => ({ ...row, produce: "1" })) });
  assert.ok(script);
  const asked = script.filter((item) => item.review);
  assert.ok(asked.length > 0);
  for (const item of asked) {
    assert.equal(item.direction, "hebrew");
    assert.equal(item.hebrewClean, undefined);
    assert.equal(item.choices?.length, 4);
    assert.ok(item.choices?.some((choice) => choice.id === "right" && plain(choice.he || "") === item.lexemeId));
    assert.match(item.prompt.ru || "", /«.+»/);
  }
});

test("repetition still happens when only the remembered words are known", () => {
  const spec = lesson("src-intermediate-1");
  const known = lesson("bet-food-1")?.vocabulary.slice(0, 3) || [];
  assert.ok(spec);
  const script = buildLessonScript(spec, { review: known });
  assert.equal(script?.filter((item) => item.review).length, 3);
});

test("a lesson reschedules missed words and due words answered right, on the first try", () => {
  const cards = {
    a: { ...card("a"), accepted: ["אב"] },
    b: { ...card("b", { due_day: "2026-06-01" }), accepted: ["גד"] },
    c: { ...card("c", { due_day: "2026-06-01" }), accepted: ["הו"] },
    d: { ...card("d"), accepted: ["זח"] },
  };
  const script = [["1", "אָב"], ["2", "גד"], ["3", "הו"], ["4", "זח"], ["5", "אב"]].map(([id, lexemeId]) => ({ id, lexemeId, graded: true }));
  const out = lessonOutcomes(cards, script, { "1": "correct", "2": "correct", "3": "incorrect", "5": "correct" }, "2026-05-10");
  assert.deepEqual([...out], [["a", true], ["c", false]]);
});
