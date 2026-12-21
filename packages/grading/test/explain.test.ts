import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { mergeCatalog, type Catalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { assignTopics, buildGuide, familyIndex, type GuideLesson, type Paradigm } from "../../../apps/mobile/lib/explain.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
const read = (name: string) => JSON.parse(readFileSync(join(root, name), "utf8"));
const { catalog, lesson } = mergeCatalog(read("published.json") as Catalog, read("curriculum.json") as Curriculum, read("sourced-lessons.json"));
const topics = read("grammar-topics.json") as Record<string, { title: Record<string, string>; body: Record<string, string> }>;
const paradigms = read("verbs.json").paradigms as Paradigm[];
const lessons = catalog.lessons.map((row) => lesson(row.slug)).filter(Boolean) as unknown as GuideLesson[];
const assigned = assignTopics(lessons);
const families = familyIndex(lessons.flatMap((item) => item.vocabulary));

test("every lesson has three grammar topics, written in all five languages", () => {
  const taught = lessons.filter((item) => !["exam", "checkpoint", "legendary"].includes(item.kind || ""));
  assert.ok(taught.length > 1500);
  for (const item of taught) {
    const ids = assigned.get(item.slug) || [];
    assert.equal(ids.length, 3, `${item.slug}: ${ids}`);
    assert.equal(new Set(ids).size, 3, item.slug);
    for (const id of ids) {
      for (const lang of ["en", "ru", "uk", "es", "fr"]) {
        assert.ok(topics[id]?.title[lang] && topics[id].body[lang].length > 150, `${id} ${lang}`);
      }
    }
  }
});

test("every written topic is used by some lesson", () => {
  const used = new Set([...assigned.values()].flat());
  assert.deepEqual(Object.keys(topics).filter((id) => !used.has(id)), []);
  assert.deepEqual([...used].filter((id) => !topics[id]), []);
});

test("word cards use only what the catalog knows", () => {
  const spec = lessons.find((item) => item.vocabulary.some((row) => row.root && row.binyan));
  assert.ok(spec);
  const guide = buildGuide(spec, assigned.get(spec.slug) || [], families, paradigms);
  assert.equal(guide.words.length, spec.vocabulary.length);
  for (const item of guide.words) {
    if (!item.row.root) assert.deepEqual(item.family, []);
    if (!item.row.binyan && item.row.pos !== "verb") assert.deepEqual(item.forms, []);
  }
});

test("a verb from the tables gets its forms", () => {
  const guide = buildGuide({ slug: "x", level: "elementary", vocabulary: [{ lemma: "לכתוב", unpointed: "לכתוב", pos: "verb", binyan: "paal" }] }, [], families, paradigms);
  assert.deepEqual(guide.words[0].forms.map((form) => form.key), ["infinitive", "present", "past", "future"]);
});

test("a passive verb shows no dash where pu'al and huf'al have no infinitive", () => {
  const guide = buildGuide({ slug: "x", level: "elementary", vocabulary: [{ lemma: "מדובר", unpointed: "מדבר", pos: "verb", binyan: "pual" }] }, [], families, paradigms);
  const forms = guide.words[0].forms;
  assert.deepEqual(forms.map((form) => form.key), ["present", "past", "future"]);
  assert.ok(forms.every((form) => !form.he.includes("—")));
});
