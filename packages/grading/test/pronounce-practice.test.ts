import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { mergeCatalog, type Catalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { hebrewTokens, makeWordGate } from "../../../apps/mobile/lib/lesson-words.ts";
import { PHRASES_MAX, PRONOUNCE_WORDS, buildLessonScript, isReadable, phrasesFrom, type EngineLesson } from "../../../apps/mobile/lib/lesson-engine.ts";
import { SPEECH_PAUSE_MS, createSpeechPause } from "../../../apps/mobile/lib/speech-pause.ts";

const app = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile");
const text = (name: string) => readFileSync(join(app, name), "utf8");
const read = (name: string) => JSON.parse(text(`content/${name}`));
const sourced = read("sourced-lessons.json");
const merged = mergeCatalog(read("published.json") as Catalog, read("curriculum.json") as Curriculum, {
  ...sourced,
  lessons: [...sourced.lessons, ...(read("topic-lessons.json").lessons || [])],
});
const gates = new Set<string>((merged.catalog as { gateKinds?: string[] }).gateKinds || []);
const lessons = merged.catalog.lessons.map((item) => merged.lesson(item.slug) || item).filter((item) => !gates.has(item.kind || "lesson")) as unknown as EngineLesson[];
const gate = makeWordGate(merged.catalog.lessons.map((item) => merged.lesson(item.slug) || item) as never, merged.catalog.levels.map((row) => row.id), (kind?: string) => gates.has(kind || "lesson"));
const allowed = (slug: string) => gate(slug) || undefined;

function memory(saved: string | null = null) {
  const data = { value: saved };
  return { data, get: async () => data.value, set: async (_: string, value: string) => void (data.value = value) };
}

test("practice asks for the very phrases the lessons have", () => {
  const all = phrasesFrom(lessons, allowed, Infinity);
  assert.ok(all.length > 300, String(all.length));
  assert.equal(new Set(all.map((item) => item.hebrewClean)).size, all.length, "no phrase twice");
  const bySlug = new Map(lessons.map((item) => [item.slug, item]));
  for (const phrase of all) {
    const slug = phrase.id.split(":")[1];
    const count = hebrewTokens(phrase.hebrewClean).length;
    assert.ok(count >= PRONOUNCE_WORDS.min && count <= PRONOUNCE_WORDS.max, phrase.id);
    assert.deepEqual(hebrewTokens(phrase.hebrewClean).filter((word) => !allowed(slug)!(word)), [], phrase.id);
    const step = buildLessonScript(bySlug.get(slug)!, { allowed: allowed(slug), pronounce: true })?.find((c) => c.kind === "pronounce");
    // A lesson that is already full has no step, but its phrase is still good for practice.
    if (step) assert.deepEqual(phrase, step, phrase.id);
  }
});

test("a sitting is five phrases at most, and stops looking once it has them", () => {
  let looked = 0;
  function* counted() {
    for (const lesson of lessons) {
      looked += 1;
      yield lesson;
    }
  }
  assert.equal(phrasesFrom(counted(), allowed).length, PHRASES_MAX);
  assert.ok(looked < lessons.length, String(looked));
  assert.deepEqual(phrasesFrom([], allowed), []);
  assert.deepEqual(phrasesFrom(lessons.map((item) => ({ ...item, kind: "exam" })), allowed), []);
});

test("phrases that show how to read them come first, bare letters only fill the rest", () => {
  const all = phrasesFrom(lessons, allowed, Infinity);
  const good = all.filter(isReadable);
  const bare = all.filter((item) => !isReadable(item));
  assert.ok(good.length >= 100 && bare.length > 0, `${good.length} readable, ${bare.length} bare`);
  const from = (phrases: typeof all) => phrases.map((item) => lessons.find((lesson) => lesson.slug === item.id.split(":")[1])!);
  const ids = (phrases: typeof all) => phrases.map((item) => item.id);
  // The bare ones are met first, yet the readable ones win.
  assert.deepEqual(ids(phrasesFrom([...from(bare), ...from(good.slice(0, 5))], allowed)), ids(good.slice(0, 5)));
  assert.deepEqual(ids(phrasesFrom([...from(bare.slice(0, 9)), ...from(good.slice(0, 2))], allowed)), ids([...good.slice(0, 2), ...bare.slice(0, 3)]));
  assert.deepEqual(ids(phrasesFrom(from(bare.slice(0, 9)), allowed)), ids(bare.slice(0, 5)));
});

test("readable means a transliteration or points on every word", () => {
  const phrase = (hebrewNikud: string, transliteration: string | null = null) => isReadable({ hebrewNikud, transliteration } as never);
  assert.equal(phrase("שָׁלוֹם לְךָ!"), true);
  assert.equal(phrase("שלום לך", "shalom lekha"), true);
  assert.equal(phrase("שלום לך"), false);
  assert.equal(phrase("שלום לְךָ"), false, "one pointed word is not enough");
});

test("the pause lasts 15 minutes and survives a restart", async () => {
  assert.equal(SPEECH_PAUSE_MS, 15 * 60_000);
  let now = 1_000_000;
  const store = memory();
  const pause = createSpeechPause(store, () => now);
  await pause.load();
  assert.equal(pause.active(), false);
  pause.start();
  assert.equal(pause.active(), true);
  now += SPEECH_PAUSE_MS - 1;
  const reopened = createSpeechPause(store, () => now);
  await reopened.load();
  assert.equal(reopened.active(), true);
  now += 1;
  assert.equal(pause.active(), false);
  assert.equal(reopened.active(), false);
});

test("a moved clock, a broken value or a failed read never silence the step for good", async () => {
  const now = 1_000_000;
  for (const saved of [String(now + SPEECH_PAUSE_MS + 1), "nonsense", "", null]) {
    const pause = createSpeechPause(memory(saved), () => now);
    await pause.load();
    assert.equal(pause.active(), false, String(saved));
  }
  const failing = createSpeechPause({ get: () => Promise.reject(new Error("disk")), set: () => Promise.reject(new Error("disk")) }, () => now);
  await failing.load();
  assert.equal(failing.active(), false);
  failing.start();
  assert.equal(failing.active(), true, "still works until the app is closed");
});

test("a pause pressed while the saved one is being read is kept", async () => {
  const now = 1_000_000;
  const pause = createSpeechPause(memory("5"), () => now);
  const loading = pause.load();
  pause.start();
  await loading;
  assert.equal(pause.active(), true);
});

test("screens: the lesson button starts the pause, practice only opens where the phone can listen", () => {
  const engine = text("components/LessonEngine.tsx");
  assert.match(engine, /if \(unsaid\) speechPause\.start\(\)/);
  assert.match(engine, /!quiet \|\| item\.kind !== "pronounce"/);
  assert.match(text("app/learn/[slug].tsx"), /speechPause\.load\(\)/);
  assert.match(text("app/(tabs)/practice.tsx"), /canListen \? \(\s*<Card testID="practice-pronounce">/);
  assert.doesNotMatch(text("app/speak.tsx"), /speechPause/, "opening practice is a wish to speak");
  assert.match(text("lib/local-api.ts"), /session\.done\[slug\] >= PASS/);
});
