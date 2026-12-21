import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
const read = (name: string) => JSON.parse(readFileSync(join(root, name), "utf8"));
type Row = Record<string, string | null>;
type Lesson = { slug: string; level: string; kind: string; title: Record<string, string>; vocabulary: Row[] };

const topic = read("topic-lessons.json").lessons as Lesson[];
const sourced = read("sourced-lessons.json").lessons as Lesson[];
const published = read("published.json").lessons as Lesson[];

test("topic lessons have fresh slugs and sit in the four sourced levels", () => {
  const taken = new Set([...sourced, ...published].map((lesson) => lesson.slug));
  const own = new Set<string>();
  for (const lesson of topic) {
    assert.ok(lesson.slug.startsWith("src-"), lesson.slug);
    assert.ok(!taken.has(lesson.slug) && !own.has(lesson.slug), `duplicate slug ${lesson.slug}`);
    own.add(lesson.slug);
    assert.ok(["beginner", "elementary", "intermediate", "upper"].includes(lesson.level), lesson.slug);
    assert.equal(lesson.kind, "lesson");
    for (const lang of ["en", "ru", "he", "uk", "es", "fr"]) assert.ok(lesson.title[lang], `${lesson.slug} title ${lang}`);
  }
});

test("topic lesson words are complete, new, and without a repeated gloss in a lesson", () => {
  const known = new Set<string>();
  for (const lesson of [...sourced, ...published]) for (const word of lesson.vocabulary) known.add(String(word.lemma));
  const own = new Set<string>();
  for (const lesson of topic) {
    assert.ok(lesson.vocabulary.length >= 4, lesson.slug);
    for (const lang of ["en", "ru"]) {
      const glosses = lesson.vocabulary.map((word) => String(word[lang]).toLowerCase());
      assert.equal(new Set(glosses).size, glosses.length, `${lesson.slug} repeats a ${lang} gloss`);
    }
    for (const word of lesson.vocabulary) {
      for (const key of ["lemma", "pointed", "unpointed", "translit", "en", "ru", "uk", "es", "fr"]) {
        assert.ok(word[key] && String(word[key]).trim(), `${lesson.slug} ${word.lemma} ${key}`);
      }
      assert.ok(!known.has(String(word.lemma)) && !own.has(String(word.lemma)), `${word.lemma} is taught twice`);
      own.add(String(word.lemma));
    }
  }
});

test("a defective spelling counts as the full spelling in the word gate", async () => {
  const { makeWordGate } = await import("../../../apps/mobile/lib/lesson-words.ts");
  const lessons = [
    { slug: "a", level: "one", kind: "lesson", vocabulary: [{ lemma: "שולחן", pointed: "שׁוּלְחָן", unpointed: "שולחן" }] },
    { slug: "b", level: "one", kind: "lesson", vocabulary: [] },
  ];
  const plain = makeWordGate(lessons, ["one"], () => false)("b")!;
  const mapped = makeWordGate(lessons, ["one"], () => false, { שלחן: "שולחן" })("b")!;
  assert.equal(plain("שלחן"), false);
  assert.equal(mapped("שלחן"), true);
  assert.equal(mapped("בשלחן"), true);
  assert.equal(mapped("חלון"), false);
});
