import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { gradeExercise } from "../src/index.ts";
import {
  dueCards,
  offlineAlphabet,
  type AlphabetData,
  offlinePractice,
  scheduleCard,
  type SrsCard,
} from "../../../apps/mobile/lib/offline-content.ts";
import { filterVerbs, topicsFor, VERB_TOPICS } from "../../../apps/mobile/lib/verb-filter.ts";
import { en } from "../../i18n/src/en.ts";
import { es } from "../../i18n/src/es.ts";
import { fr } from "../../i18n/src/fr.ts";
import { he } from "../../i18n/src/he.ts";
import { ru } from "../../i18n/src/ru.ts";
import { uk } from "../../i18n/src/uk.ts";

const dictionaries = { en, ru, he, uk, es, fr };

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile");
const read = (p: string) => readFileSync(join(root, p), "utf8");

test("alphabet tab has 22 letters, 5 finals, dagesh variants offline", () => {
  const a = offlineAlphabet(JSON.parse(read("content/alphabet.json")) as AlphabetData);
  assert.equal(a.print.length, 22);
  assert.equal(a.print[0].glyph, "א");
  assert.deepEqual(a.finals.map((f) => f.glyph), ["ך", "ם", "ן", "ף", "ץ"]);
  assert.deepEqual(a.variants.map((v) => v.pair.join("")), ["בּב", "כּכ", "פּפ", "שׁשׂ"]);
  for (const l of a.print) {
    for (const lang of ["ru", "uk", "en", "es", "fr"]) assert.ok(l.name[lang], `${l.id} ${lang}`);
    assert.ok(l.name_he && l.translit && l.sound.ru && l.sound.en && l.example.he && l.example.gloss.ru && l.example.gloss.en, l.id);
  }
  assert.ok(a.lookalikes.length > 0);
});

test("verbs tab has bundled paradigms offline", () => {
  const v = JSON.parse(read("content/verbs.json")) as { paradigms: Array<{ root: string; present: object }> };
  assert.ok(v.paradigms.length >= 150, String(v.paradigms.length));
  const full = v.paradigms as Array<{ binyan: string; past?: Record<string, unknown>; future?: Record<string, unknown> }>;
  assert.equal(new Set(full.map((p) => p.binyan)).size, 7);
  assert.ok(full.filter((p) => p.past && p.future).length >= 150);
  assert.ok(v.paradigms.every((p) => p.root && p.present));
});

test("review + practice tabs work from local SRS store", () => {
  const card: SrsCard = { id: "l:e1", kind: "exercise", prompt: { he: "שלום" }, accepted: ["שלום"], step: 0, due_day: "2026-10-23" };
  const cards = { [card.id]: card };
  assert.equal(dueCards(cards, "2026-10-23").length, 1);
  assert.equal(offlinePractice({ a: 0.5, b: 1 }, cards, 5, "2026-10-23").due_cards, 1);
  assert.deepEqual(offlinePractice({ a: 0.5, b: 1 }, cards, 5, "2026-10-23").weak_lessons, ["a"]);
  const g = gradeExercise({ type: "type_he", accepted: card.accepted, mode: "relaxed" }, { value: "שלום" }, "en");
  assert.equal(g.result, "correct");
  const next = scheduleCard(card, true, "2026-10-23");
  // FSRS-4.5 default parameters: first "good" review → stability 3.71 days → due in 4 days.
  assert.equal(next.due_day, "2026-10-27");
  assert.equal(scheduleCard(next, false, "2026-10-27").due_day, "2026-10-28");
});

test("local-api serves every tab path offline", () => {
  const src = read("lib/local-api.ts");
  for (const p of ['"/alphabet"', '"/verbs"', '"/practice"', '"/srs/due"', '"/curriculum/path"']) assert.ok(src.includes(p), p);
});

test("imported verbs: complete rows, unique ids, a lesson level and a lesson theme", () => {
  type Form = { plain: string; pointed: string };
  type Verb = { id: string; root: string; binyan: string; level?: string; topic?: string; source?: string; infinitive: string; gloss: Record<string, string>; present: Record<string, Form>; past: Record<string, Form>; future: Record<string, Form>; past_3ms: Form; future_3ms: Form };
  const all = (JSON.parse(read("content/verbs.json")) as { paradigms: Verb[]; meta: { count: number } });
  assert.equal(all.meta.count, all.paradigms.length);
  assert.equal(new Set(all.paradigms.map((p) => p.id)).size, all.paradigms.length);
  assert.equal(new Set(all.paradigms.map((p) => `${p.root}|${p.binyan}`)).size, all.paradigms.length);
  const themes = new Set("family home food body-health clothes nature-weather animals city-transport work-money school-learning time-calendar travel feelings-character communication-tech religion-culture state-society verbs-everyday".split(" "));
  const imported = all.paradigms.filter((p) => p.source?.startsWith("content/sources/verbs-400.tsv"));
  assert.equal(imported.length, 223);
  for (const p of imported) {
    assert.ok(["basic", "elementary", "intermediate", "advanced"].includes(p.level || ""), p.id);
    assert.ok(themes.has(p.topic || ""), `${p.id} ${p.topic}`);
    for (const lang of ["en", "ru", "uk", "es", "fr"]) assert.ok(p.gloss[lang], `${p.id} ${lang}`);
    assert.deepEqual([p.present, p.past, p.future].map((t) => Object.keys(t).length), [4, 5, 5], p.id);
    assert.deepEqual([p.past_3ms, p.future_3ms], [p.past["3ms"], p.future["3ms"]], p.id);
    for (const f of [p.present, p.past, p.future].flatMap((t) => Object.values(t))) {
      assert.match(f.plain, /^[\u05D0-\u05EA]+$/, `${p.id} ${f.plain}`);
      assert.doesNotMatch(f.plain, /[ךםןףץ]./, `${p.id} ${f.plain}`);
    }
  }
});

test("verbs ending in nun: past \"we\" is written with the merged nun", () => {
  type Form = { plain: string; pointed: string };
  const all = (JSON.parse(read("content/verbs.json")) as { paradigms: { id: string; past?: Record<string, Form> }[] }).paradigms;
  for (const p of all) {
    const we = p.past?.["1pl"];
    if (we) assert.doesNotMatch(we.pointed.normalize("NFD"), /\u05E0\u05B0\u05E0\u05D5\u05BC$/, `${p.id} ${we.pointed}`);
  }
  const huzman = all.find((p) => p.id === "huzman")?.past?.["1pl"];
  assert.deepEqual([huzman?.plain, huzman?.pointed.normalize("NFC")], ["הוזמנו", "הֻזְמַנּוּ".normalize("NFC")]);
});

test("verb themes: every verb has one, each has a label in six languages, no filter pair is empty", () => {
  const all = (JSON.parse(read("content/verbs.json")) as { paradigms: { id: string; binyan: string; topic?: string }[] }).paradigms;
  for (const p of all) assert.ok((VERB_TOPICS as readonly string[]).includes(p.topic || ""), `${p.id} ${p.topic}`);
  for (const lang of ["en", "ru", "he", "uk", "es", "fr"] as const)
    for (const id of VERB_TOPICS) assert.ok((dictionaries[lang].verbs.topic as Record<string, string>)[id], `${lang} ${id}`);
  for (const binyan of ["all", ...new Set(all.map((p) => p.binyan))]) {
    const topics = topicsFor(all, binyan);
    for (const id of topics) assert.ok(filterVerbs(all, binyan, id).length, `${binyan} ${id}`);
    assert.equal(topics.reduce((n, id) => n + filterVerbs(all, binyan, id).length, 0), filterVerbs(all, binyan, "all").length);
  }
  assert.equal(filterVerbs(all, "all", "all").length, all.length);
});
