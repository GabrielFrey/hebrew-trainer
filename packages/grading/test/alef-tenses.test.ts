import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

/**
 * Alef (level "beginner", and the "starter" script lessons before it) teaches at most the past, the present
 * and the infinitive. Future forms belong to Bet (scripts/alef_no_future.mjs moved the old ones).
 */
const content = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
const load = (f: string) => JSON.parse(readFileSync(join(content, f), "utf8"));
const nfc = (s: string) => s.normalize("NFC");

type Form = { pointed: string };
type Paradigm = { infinitive_pointed?: string; present?: Record<string, Form>; past?: Record<string, Form>; future?: Record<string, Form> };
type Word = { pointed?: string; pos?: string; en?: string };
type Lesson = { slug: string; level: string; vocabulary?: Word[] };

const ALEF = new Set(["starter", "beginner"]);

function futureOnlyForms(): Set<string> {
  const other = new Set<string>();
  const future = new Set<string>();
  for (const p of load("verbs.json").paradigms as Paradigm[]) {
    if (p.infinitive_pointed) other.add(nfc(p.infinitive_pointed));
    for (const f of [...Object.values(p.present ?? {}), ...Object.values(p.past ?? {})]) other.add(nfc(f.pointed));
    for (const f of Object.values(p.future ?? {})) future.add(nfc(f.pointed));
  }
  return new Set([...future].filter((f) => !other.has(f)));
}

function alefWords(): Array<{ slug: string; word: Word }> {
  const out: Array<{ slug: string; word: Word }> = [];
  for (const file of ["sourced-lessons.json", "topic-lessons.json", "published.json"]) {
    for (const lesson of load(file).lessons as Lesson[]) {
      if (!ALEF.has(lesson.level)) continue;
      for (const word of lesson.vocabulary ?? []) out.push({ slug: `${file}:${lesson.slug}`, word });
    }
  }
  return out;
}

test("alef: no word or phrase uses a future verb form", () => {
  const future = futureOnlyForms();
  assert.ok(future.size > 1000, "the verb tables should give the future forms");
  const hits = alefWords().flatMap(({ slug, word }) =>
    nfc(word.pointed ?? "")
      .split(/\s+/)
      .filter((token) => future.has(token))
      .map((token) => `${slug} ${token} (${word.pointed})`),
  );
  assert.deepEqual(hits, []);
});

test("alef: no verb is glossed as a future", () => {
  const hits = alefWords()
    .filter(({ word }) => word.pos === "verb" && /\bwill\b/i.test(word.en ?? ""))
    .map(({ slug, word }) => `${slug} ${word.pointed} «${word.en}»`);
  assert.deepEqual(hits, []);
});

test("bet: the future forms moved out of Alef are taught there", () => {
  const topics = load("topic-lessons.json").lessons as Lesson[];
  const published = load("published.json").lessons as Lesson[];
  const inBet = (lessons: Lesson[], pointed: string) => lessons.some((l) => l.level === "elementary" && (l.vocabulary ?? []).some((w) => w.pointed === pointed));
  assert.ok(inBet(topics, "יִכְתּוֹב"));
  assert.ok(inBet(published, "אֲנִי אֶתְקַשֵּׁר אַחַר כָּךְ"));
});
