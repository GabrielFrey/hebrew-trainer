import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { gradeExercise } from "../src/index.ts";
import { fillMissingUkrainian } from "../../../apps/mobile/lib/progress-core.ts";
import { createCurriculum, mergeCatalog, type Catalog, type CatalogLesson, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { makePath, type PathCatalog } from "../../../apps/mobile/lib/path-core.ts";
import type { LocalSession } from "../../../apps/mobile/lib/session.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
const published = JSON.parse(readFileSync(join(root, "published.json"), "utf8")) as Catalog;
const data = JSON.parse(readFileSync(join(root, "curriculum.json"), "utf8")) as Curriculum;
const sourced = JSON.parse(readFileSync(join(root, "sourced-lessons.json"), "utf8")) as { lessons: CatalogLesson[] };
const { catalog, lesson } = mergeCatalog(published, data, sourced);
const raw = createCurriculum(data);
const core = makePath(catalog as unknown as PathCatalog);
const HEB = /[\u05D0-\u05EA]/;
const GATES = new Set(catalog.gateKinds);

function full(slug: string): CatalogLesson {
  const found = lesson(slug);
  assert.ok(found, slug);
  return found;
}

function fresh(): LocalSession {
  return { source: "local", token: "t", user: { level: "starter" } as LocalSession["user"], done: {}, attempts: {}, badges: [] };
}

function correctPayload(ex: Record<string, unknown>): { value?: unknown; pairs?: Record<string, string> } {
  const accepted = ex.accepted as string[] | undefined;
  if (ex.type === "match_tap" || ex.type === "match") return { pairs: (ex.pairs_by_lang as Record<string, Record<string, string>>)?.en || (ex.pairs as Record<string, string>) };
  if (ex.type === "order_rtl" || ex.type === "tiles") return { value: accepted };
  return { value: accepted?.[0] };
}

test("every stage has lessons and a gate; slugs are unique", () => {
  const slugs = catalog.lessons.map((l) => l.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const level of catalog.levels) {
    const rows = catalog.lessons.filter((l) => l.level === level.id);
    assert.ok(rows.some((l) => !GATES.has(l.kind)), `${level.id} has no lessons`);
    assert.equal(rows.filter((l) => GATES.has(l.kind)).length, 1, `${level.id} gate`);
    assert.equal((catalog.checkpointSlugs as Record<string, string>)[level.id], rows.find((l) => GATES.has(l.kind))!.slug);
  }
});

test("every curriculum item is used once and has Hebrew, Russian and English", () => {
  const used = data.stages.flatMap((s) => s.lessons.flatMap((l) => l.items));
  assert.equal(new Set(used).size, used.length);
  assert.deepEqual(new Set(used), new Set(Object.keys(data.items)));
  for (const [id, item] of Object.entries(data.items)) {
    if (item.t === "d") {
      for (const row of [...item.lines, ...item.replies]) assert.ok(HEB.test(row.p) && row.en && row.ru, id);
      assert.equal(item.replies.filter((r) => r.ok).length, 1, id);
    } else {
      assert.ok(HEB.test(item.he) && HEB.test(item.p) && item.en && item.ru, id);
    }
    if (item.t === "v") {
      for (const lang of ["uk", "es", "fr"] as const) assert.ok(item[lang], `${id} ${lang}`);
      for (const lang of ["he", "en", "ru", "uk", "es", "fr"]) assert.ok(item.src[lang], `${id} source ${lang}`);
    }
  }
});

test("machine-derived legacy entries are flagged for native review", () => {
  for (const [id, item] of Object.entries(data.items)) {
    if (item.t === "v") continue;
    if (/#f\d+-/.test(item.src) || item.t === "s" || item.t === "d") assert.equal(item.review, 1, id);
  }
});

test("excluded slang never ships", () => {
  const banned = ["חרא", "חרטא", "מניאק", "נדפק", "לעזאזל", "מבסס", "תזרים", "חפור"];
  const hebrew = new Set(Object.values(data.items).flatMap((i) => (i.t === "d" ? [] : [i.he])));
  for (const word of banned) assert.ok(!hebrew.has(word), word);
});

test("every lesson is reachable from a fresh start", () => {
  const session = fresh();
  for (let round = 0; round < catalog.lessons.length + 5; round++) {
    let progressed = false;
    for (const spec of catalog.lessons) {
      if (spec.slug in session.done || !core.unlocked(spec.slug, session.done)) continue;
      session.done[spec.slug] = 1;
      progressed = true;
    }
    if (!progressed) break;
  }
  const missing = catalog.lessons.filter((l) => !(l.slug in session.done)).map((l) => l.slug);
  assert.deepEqual(missing, []);
});

test("curriculum lessons expand to 5–18 valid exercises that grade correct with the right answer", () => {
  for (const stage of data.stages) {
    for (const slug of [...stage.lessons.map((l) => l.slug), stage.gate.slug]) {
      const spec = raw.lesson(slug);
      assert.ok(spec, slug);
      assert.ok(spec.exercises.length >= 5 && spec.exercises.length <= 18, `${slug}: ${spec.exercises.length}`);
      const ids = spec.exercises.map((e) => e.id);
      assert.equal(new Set(ids).size, ids.length, slug);
      for (const ex of spec.exercises) {
        for (const lang of ["en", "ru", "uk", "es", "fr"]) assert.ok((ex.prompt as Record<string, string>)[lang], `${ex.id} prompt ${lang}`);
        if (ex.type === "mc") {
          const choices = ex.choices as Array<Record<string, string>>;
          assert.ok(choices.length >= 3, ex.id);
          assert.equal(new Set(choices.map((c) => c.id)).size, choices.length, ex.id);
          assert.ok(choices.some((c) => c.id === (ex.accepted as string[])[0]), ex.id);
          for (const c of choices) assert.ok(c.he || (c.en && c.ru), `${ex.id} choice ${c.id}`);
        }
        if (ex.type === "order_rtl") {
          assert.deepEqual([...(ex.tokens as string[])].sort(), [...(ex.accepted as string[])].sort(), ex.id);
          assert.notDeepEqual(ex.tokens, ex.accepted, ex.id);
        }
        if (ex.type === "match_tap") {
          const pairs = (ex.pairs_by_lang as Record<string, Record<string, string>>).en;
          assert.deepEqual(Object.keys(pairs), ex.left, ex.id);
        }
        if (ex.type === "type_he") assert.ok(HEB.test((ex.accepted as string[])[0]), ex.id);
        assert.equal(gradeExercise(ex, correctPayload(ex), "en").result, "correct", ex.id);
      }
    }
  }
});

test("expansion is deterministic across app restarts", () => {
  const again = createCurriculum(data);
  for (const stage of data.stages) {
    const slug = stage.lessons[0].slug;
    assert.deepEqual(again.lesson(slug), raw.lesson(slug));
    assert.deepEqual(again.lesson(stage.gate.slug), raw.lesson(stage.gate.slug));
  }
});

test("ukrainian glosses are used and spanish and french stay in fallback", () => {
  for (const stage of data.stages) {
    for (const slug of [...stage.lessons.map((l) => l.slug), stage.gate.slug]) {
      const spec = raw.lesson(slug)!;
      for (const ex of spec.exercises) {
        for (const c of (ex.choices as Array<Record<string, string>> | undefined) || []) {
          if (c.en && !c.he) assert.ok(c.uk && c.uk.trim(), `${ex.id} choice missing uk`);
          for (const lang of ["es", "fr"]) if (c[lang] && c.en && !c.he) assert.ok(c[lang] !== c.en || spec.track === "literature", `${ex.id} ${lang}`);
        }
        const byLang = ex.pairs_by_lang as Record<string, Record<string, string>> | undefined;
        if (byLang) {
          assert.ok(byLang.uk, `${ex.id} uk pairs`);
          for (const lang of ["es", "fr"]) assert.ok(!byLang[lang], `${ex.id} ${lang} pairs`);
        }
      }
      const literary = spec.track === "literature" || stage.id === "literary";
      assert.ok(!spec.l10n_fallback?.includes("uk"), `${spec.slug} still falls back from uk`);
      if (literary) assert.deepEqual(spec.l10n_fallback, [], spec.slug);
      else assert.deepEqual(spec.l10n_fallback, ["es", "fr"], spec.slug);
    }
  }
});

test("every vocabulary entry that has another translation also has Ukrainian", () => {
  const RU_ONLY = /[ыэёъЫЭЁЪ]/;
  for (const [id, item] of Object.entries(data.items)) {
    if (item.t === "d") {
      assert.ok(item.title.uk && item.title.uk.trim(), `${id} title`);
      for (const row of [...item.lines, ...item.replies]) {
        assert.ok(row.uk && row.uk.trim(), `${id} line`);
        assert.equal(RU_ONLY.test(row.uk), false, `${id} ${row.uk}`);
      }
    } else {
      assert.ok(item.uk && item.uk.trim(), `${id} gloss`);
      assert.equal(RU_ONLY.test(item.uk), false, `${id} ${item.uk}`);
      if ("ex" in item && item.ex) {
        assert.ok(item.ex.uk && item.ex.uk.trim(), `${id} example`);
        assert.equal(RU_ONLY.test(item.ex.uk), false, `${id} example ${item.ex.uk}`);
      }
      if ("usage" in item && item.usage) assert.ok(item.usage.uk && !RU_ONLY.test(item.usage.uk), `${id} usage`);
      if ("lit" in item && item.lit) assert.ok(item.lit.uk && !RU_ONLY.test(item.lit.uk), `${id} literal`);
    }
  }
  const sourcedFile = JSON.parse(readFileSync(join(root, "sourced-lessons.json"), "utf8")) as {
    lessons: Array<{ slug: string; vocabulary: Array<Record<string, string | null>> }>;
  };
  for (const lesson of sourcedFile.lessons) {
    for (const word of lesson.vocabulary) {
      assert.ok(word.uk && String(word.uk).trim() && !RU_ONLY.test(String(word.uk)), `${lesson.slug} ${word.unpointed} ${word.uk}`);
      if (word.example_en || word.example_ru) {
        assert.ok(word.example_uk && String(word.example_uk).trim() && !RU_ONLY.test(String(word.example_uk)), `${lesson.slug} example ${word.unpointed}`);
      }
    }
  }
  const verbs = JSON.parse(readFileSync(join(root, "verbs.json"), "utf8")) as { paradigms: Array<{ gloss: Record<string, string> }> };
  for (const row of verbs.paradigms) assert.ok(row.gloss.uk && row.gloss.uk.trim() && !RU_ONLY.test(row.gloss.uk), row.gloss.en);
  const alphabet = JSON.parse(readFileSync(join(root, "alphabet.json"), "utf8")) as {
    letters: Array<{ id: string; sound: Record<string, string>; example: { gloss: Record<string, string> } }>;
    variants: Array<{ id: string; sound: Record<string, string> }>;
  };
  for (const letter of alphabet.letters) {
    assert.ok(letter.sound.uk && !RU_ONLY.test(letter.sound.uk), `${letter.id} sound`);
    assert.ok(letter.example.gloss.uk && !RU_ONLY.test(letter.example.gloss.uk), `${letter.id} example`);
  }
  for (const variant of alphabet.variants) assert.ok(variant.sound.uk && !RU_ONLY.test(variant.sound.uk), `${variant.id} variant`);
  const senses = JSON.parse(readFileSync(join(root, "expected-senses.json"), "utf8")) as { words: Array<Record<string, string>> };
  for (const word of senses.words) {
    assert.ok(word.uk && word.uk.trim() && !RU_ONLY.test(word.uk), `${word.he} sense`);
  }
  const spec = raw.lesson(data.stages[0].lessons[0].slug)!;
  for (const row of spec.vocabulary) assert.ok(row.uk, `${spec.slug} row`);
  const card = { id: "v:בית", kind: "word", prompt: { en: "house", ru: "дом", he: "בית" } };
  assert.equal(fillMissingUkrainian({ [card.id]: card }, () => "дім"), true);
  assert.equal(card.prompt.uk, "дім");
  assert.equal(fillMissingUkrainian({ [card.id]: card }, () => "дім"), false);
});

test("passing the Gimel gate continues the main path into Dalet; sections open as side tracks", () => {
  const sourced = JSON.parse(readFileSync(join(root, "sourced-lessons.json"), "utf8")) as { lessons: CatalogLesson[] };
  const withSources = mergeCatalog(published, data, sourced);
  const sourcedCore = makePath(withSources.catalog as unknown as PathCatalog);
  const session = fresh();
  sourcedCore.applyPlacement(session, "upper");
  const path = sourcedCore.buildPath(session);
  const current = withSources.catalog.lessons.find((l) => l.slug === path.current_slug)!;
  assert.equal(current.level, "upper");
  assert.equal(current.slug, "src-upper-1");
  const slang = path.stages.find((s) => s.id === "slang")!;
  assert.ok(slang.open && slang.section);
  assert.ok(!path.stages.find((s) => s.id === "idioms")!.open);
  assert.ok(!path.stages.find((s) => s.id === "advanced")!.open);
  assert.ok(!session.badges.includes("slang"));
  assert.deepEqual(sourcedCore.opensNext("upper"), ["idioms", "advanced"]);
  assert.deepEqual(sourcedCore.opensNext("advanced"), ["literary", "fluent"]);
});
