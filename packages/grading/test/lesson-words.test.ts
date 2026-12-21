import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { mergeCatalog, type Catalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { hebrewTokens, makeWordGate } from "../../../apps/mobile/lib/lesson-words.ts";
import {
  ENGINE_MIN,
  WORD_REPEAT_MAX,
  buildLessonScript,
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


test("a word is allowed once a lesson on the path has declared it, and a prefixed form with it", () => {
  const lessons = [
    { slug: "a", level: "one", vocabulary: [{ lemma: "בית" }] },
    { slug: "b", level: "one", vocabulary: [{ lemma: "שולחן", pointed: "שֻׁלְחָן" }] },
    { slug: "c", level: "two", vocabulary: [{ lemma: "ספר" }] },
  ];
  const gate = makeWordGate(lessons, ["one", "two"], () => false);
  const inA = gate("a")!;
  const inB = gate("b")!;
  assert.ok(inA("בית") && inA("בבית") && inA("והבית"));
  assert.ok(!inA("שולחן") && inB("שולחן") && inB("שלחן"));
  assert.ok(!inB("ספר") && gate("c")!("ספר"));
  assert.ok(inA("אני") && inA("של"));
  assert.deepEqual(hebrewTokens("בֵּית־סֵפֶר, טוֹב!"), ["בית", "ספר", "טוב"]);
});

test("with the strict word rule every lesson task shows only allowed Hebrew, and no lesson falls short", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
  const read = (name: string) => JSON.parse(readFileSync(join(root, name), "utf8"));
  const merged = mergeCatalog(read("published.json") as Catalog, read("curriculum.json") as Curriculum, read("sourced-lessons.json"));
  const gates = new Set<string>((merged.catalog as { gateKinds?: string[] }).gateKinds || []);
  const skip = (kind?: string) => gates.has(kind || "lesson");
  const lessons = merged.catalog.lessons.map((item) => merged.lesson(item.slug) || item);
  const gate = makeWordGate(lessons as never, merged.catalog.levels.map((row) => row.id), skip);
  let built = 0;
  for (const spec of lessons) {
    if (skip(spec.kind) || spec.kind === "exam" || !(spec.vocabulary || []).length) continue;
    const ok = gate(spec.slug)!;
    const script = buildLessonScript({ ...spec, vocabulary: spec.vocabulary as never } as never, { allowed: ok });
    assert.ok(script && script.length >= ENGINE_MIN, spec.slug);
    built += 1;
    for (const c of script) {
      const shown = [c.hebrewClean, c.hebrewNikud, c.example?.he, c.slang?.he, c.cloze?.before, c.cloze?.after, ...(c.bank || []), ...(c.solution || []), ...(c.left || []), ...(c.right || []), ...(c.choices || []).map((x) => x.he), ...(c.lines || []).map((x) => x.he), ...(c.shoreshFamily || []).map((x) => x.he), ...(c.related || []).map((x) => x.he)];
      const foreign = shown.flatMap(hebrewTokens).filter((token) => !ok(token));
      assert.deepEqual(foreign, [], `${spec.slug} ${c.id}`);
    }
  }
  assert.ok(built > 1600, String(built));
});

test("the strict word rule works together with the related words, family and slang the app passes in", () => {
  // The app always passes these; without them in a test, a filter that called itself broke every lesson in build 41.
  const spec = {
    slug: "strict-with-extras",
    level: "beginner",
    vocabulary: ["בית", "ספר", "ילד", "שולחן", "חלון", "כלב"].map((he, i) => ({ lemma: he, pointed: he, unpointed: he, en: `word ${i}`, ru: `слово ${i}`, pos: "noun" })),
  };
  const known = new Set(spec.vocabulary.map((row) => row.lemma));
  let asked = 0;
  const script = buildLessonScript(spec as never, {
    allowed: (token: string) => known.has(token),
    family: {},
    slang: [],
    related: () => {
      asked += 1;
      return [{ he: "ספר", translit: "sefer", en: "book", ru: "книга", uk: "книга" }, { he: "מטוס", translit: "matos", en: "plane", ru: "самолёт", uk: "літак" }] as never;
    },
  });
  assert.ok(script && script.length > 0, "the lesson is built");
  assert.ok(asked > 0, "the app's own function is asked");
  const shown = script.flatMap((c) => (c.related || []).map((item) => item.he));
  assert.ok(shown.includes("ספר"), "an allowed related word stays");
  assert.ok(!shown.includes("מטוס"), "a word not met yet is left out");
});
