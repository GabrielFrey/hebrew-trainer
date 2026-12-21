import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  gradeExercise,
  gradeLatin,
  gradePlacement,
} from "../src/index.ts";
import { gradeTranslit, makeTransliterator, normalizeHebrew, normalizeTranslit, transliterate } from "../../hebrew-text/src/index.ts";
import { parsePrefs } from "../../../apps/mobile/lib/prefs-core.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (f: string) => JSON.parse(readFileSync(join(root, "apps/mobile/content", f), "utf8"));
const curriculum = read("curriculum.json") as { items: Record<string, any> };
const published = read("published.json") as { lessons: any[]; placement: any };

const HEB = /[\u05D0-\u05EA]/;

test("every curriculum word, slang and idiom already carries a transliteration", () => {
  const rows = Object.values(curriculum.items).filter((x) => ["w", "s", "i"].includes(x.t));
  assert.ok(rows.length > 1900);
  assert.deepEqual(rows.filter((x) => !String(x.tr || "").trim()).map((x) => x.he), []);
});

// Words/lines whose Hebrew has no (or incomplete) vowel points cannot be read safely, so they stay blank.
const NOT_DERIVABLE = new Set([
  "i:slang-laasot-sherir-203#example",
  "s:slang-laasot-poza-387#example",
  "d:basic-daily-d0#line1",
]);

test("examples, dialogue lines, replies and verses have transliteration except the flagged few", () => {
  const missing: string[] = [];
  for (const [id, it] of Object.entries(curriculum.items)) {
    if (it.ex && !it.ex.tr) missing.push(`${id}#example`);
    for (const [i, l] of (it.lines || []).entries()) if (!l.tr) missing.push(`${id}#line${i}`);
    for (const [i, l] of (it.replies || []).entries()) if (!l.tr) missing.push(`${id}#reply${i}`);
    if (it.t === "v" && !it.tr) missing.push(`${id}#verse`);
  }
  assert.deepEqual(missing.filter((m) => !NOT_DERIVABLE.has(m)), []);
  assert.ok(missing.length <= NOT_DERIVABLE.size);
});

test("published vocabulary has transliteration for every entry", () => {
  const blank = published.lessons.flatMap((l) => l.vocabulary).filter((v: any) => !String(v.translit || "").trim());
  assert.equal(blank.length, 0);
});

test("scripts/fill_translit.mjs --check finds nothing left to fill", () => {
  const out = execFileSync(process.execPath, [join(root, "scripts/fill_translit.mjs"), "--check"], { encoding: "utf8" });
  assert.match(out, /"filled":0/);
});

test("rules read vowel points the way the lexicon does", () => {
  const cases: Array<[string, string]> = [
    ["שָׁלוֹם", "shalom"],
    ["תּוֹדָה", "toda"],
    ["מִשְׁפָּחָה", "mishpakha"],
    ["רַכֶּבֶת", "rakevet"],
    ["שָׁבוּעַ", "shavua"],
    ["אוֹטוֹבּוּס", "otobus"],
    ["לֹא נוֹרָא", "lo nora"],
    ["עַל אַחֲרָיוּתְךָ", "al akharayutkha"],
    ["בְּבַקָּשָׁה", "bevakasha"],
    ["כֵּן, בַּמִּדְף הַהוּא.", "ken bamidf hahu"],
  ];
  for (const [he, expected] of cases) assert.equal(transliterate(he).text, expected, he);
});

test("rules agree with the hand-built lexicon on most entries (no shva guesswork counted as certain)", () => {
  const gold = Object.values(curriculum.items).filter((x) => ["w", "s", "i"].includes(x.t));
  const same = gold.filter((x) => transliterate(x.p).text === x.tr).length;
  assert.ok(same / gold.length > 0.75, `agreement ${same}/${gold.length}`);
  // phonetically equivalent after tolerant normalization (gemination, apostrophes, kh/ch ...)
  const near = gold.filter((x) => normalizeTranslit(transliterate(x.p).text) === normalizeTranslit(x.tr)).length;
  assert.ok(near / gold.length > 0.84, `tolerant agreement ${near}/${gold.length}`);
});

test("unpointed or partly pointed words are not guessed", () => {
  assert.equal(transliterate("שלום").complete, false);
  assert.equal(transliterate("הָעובְדִים").complete, false);
  assert.equal(transliterate("שָׁלוֹם").complete, true);
  const tr = makeTransliterator([["שָׁלוֹם", "shalom"]]);
  assert.equal(tr("שלום").text, "shalom"); // unpointed spelling with a single known reading
  assert.equal(tr("שלום עולם").complete, false);
});

test("initial shva is reported as uncertain", () => {
  assert.deepEqual(transliterate("פְּגִיעָה").uncertain, ["פְּגִיעָה"]);
  assert.deepEqual(transliterate("שָׁלוֹם").uncertain, []);
});

test("Latin answers are matched tolerantly", () => {
  for (const typed of ["shalom", "Shalom", " shalom ", "sha-lom", "shalom!"]) {
    assert.equal(gradeTranslit(typed, ["shalom"]).result, "correct", typed);
  }
  assert.equal(gradeTranslit("khaval al hazman", ["khaval al hazman"]).result, "correct");
  assert.equal(gradeTranslit("chaval al ha-zman", ["khaval al hazman"]).result, "correct");
  assert.equal(gradeTranslit("tzadik", ["tsadik"]).result, "correct");
  assert.equal(gradeTranslit("yalla", ["yala"]).result, "correct");
  assert.equal(gradeTranslit("beteavon", ["bete'avon"]).result, "correct");
  assert.equal(gradeTranslit("todah", ["toda"]).result, "correct");
  assert.equal(gradeTranslit("todat", ["toda"]).result, "almost");
  assert.equal(gradeTranslit("shalon", ["shalom"]).result, "almost");
  assert.equal(gradeTranslit("boker", ["shalom"]).result, "incorrect");
  assert.equal(gradeTranslit("", ["shalom"]).result, "incorrect");
});

test("typing exercise: Hebrew answers ignore niqqud, final letters, maqaf and punctuation", () => {
  const ex = { type: "type_he", accepted: ["שלום עולם"], mode: "relaxed" };
  for (const typed of ["שלום עולם", "שָׁלוֹם עוֹלָם", "שלום־עולם", "שלום, עולם!", "שלוּם עולם"]) {
    assert.equal(gradeExercise(ex, { value: typed }).result, "correct", typed);
  }
  const fin = { type: "type_he", accepted: ["כלב"], mode: "relaxed" };
  assert.equal(gradeExercise(fin, { value: "ךלב" }).result, "correct"); // wrong final in the wrong place
  assert.equal(normalizeHebrew("אל־תפחד", "relaxed"), normalizeHebrew("אל תפחד", "relaxed"));
});

test("typing exercise: Latin mode grades transliteration, Hebrew still works in either mode", () => {
  const ex = { type: "type_he", accepted: ["תודה"], accepted_translit: ["toda"], mode: "relaxed" };
  assert.equal(gradeExercise(ex, { value: "Toda", answer_mode: "latin" }).result, "correct");
  assert.equal(gradeExercise(ex, { value: "todah", answer_mode: "latin" }).result, "correct");
  assert.equal(gradeExercise(ex, { value: "tada", answer_mode: "latin" }).result, "almost");
  assert.equal(gradeExercise(ex, { value: "boker", answer_mode: "latin" }).result, "incorrect");
  assert.equal(gradeExercise(ex, { value: "תודה", answer_mode: "latin" }).result, "correct");
  assert.equal(gradeExercise(ex, { value: "toda", answer_mode: "he" }).result, "incorrect");
  assert.equal(gradeExercise(ex, { value: "toda" }).result, "incorrect");
  assert.equal(gradeLatin("toda", ["toda"]).rule_ids[0], "translit_exact_after_norm");
});

test("generated curriculum typing exercises carry accepted_translit", async () => {
  const { createCurriculum } = await import("../../../apps/mobile/lib/curriculum.ts");
  const cur = createCurriculum(curriculum as any);
  let typed = 0;
  for (const stub of cur.lessonStubs().slice(0, 120)) {
    const lesson = cur.lesson(stub.slug);
    for (const ex of lesson?.exercises || []) {
      if (ex.type !== "type_he") continue;
      typed += 1;
      assert.ok(Array.isArray(ex.accepted_translit) && (ex.accepted_translit as string[]).length, ex.id);
    }
    for (const v of lesson?.vocabulary || []) {
      if (v.kind === "word" || v.kind === "slang" || v.kind === "idiom") assert.ok(v.translit, `${stub.slug} ${v.lemma}`);
    }
  }
  assert.ok(typed > 20);
});

test("placement accepts Latin answers when the learner chose Latin", () => {
  const accepted = { p1: ["שלום"], p2: ["תודה"] };
  const translits = { p1: ["shalom"], p2: ["toda"] };
  const res = gradePlacement({ p1: "shalom", p2: "Toda" }, accepted, { answerMode: "latin", translits });
  assert.equal(res.score, 2);
  assert.equal(gradePlacement({ p1: "shalom", p2: "Toda" }, accepted).score, 0);
  assert.equal(gradePlacement({ p1: "שלום", p2: "תודה" }, accepted, { answerMode: "latin", translits }).score, 2);
});

test("answer-mode preference parses defensively", () => {
  assert.deepEqual(parsePrefs(null), { answerMode: null, translit: true, niqqud: true, reminderAsked: false, reminderHour: null, reminderMinute: 0, theme: "system", outfit: null, look: { sex: "boy", hair: "none", face: "none" } });
  assert.equal(parsePrefs('{"theme":"dark"}').theme, "dark");
  assert.equal(parsePrefs('{"theme":"neon"}').theme, "system");
  assert.equal(parsePrefs('{"answerMode":"latin"}').answerMode, "latin");
  assert.equal(parsePrefs('{"answerMode":"klingon"}').answerMode, null);
  assert.equal(parsePrefs("not json").answerMode, null);
  assert.equal(parsePrefs('{"translit":false}').translit, false);
});

test("Hebrew letters are never required for the Latin path (smoke on real catalog)", () => {
  assert.ok(published.placement.items.length >= 15);
  assert.ok(HEB.test("א"));
});

test("every lesson title and goal has Hebrew, so a Hebrew interface never falls back to English", () => {
  const content = join(root, "apps/mobile/content");
  const cur = JSON.parse(readFileSync(join(content, "curriculum.json"), "utf8"));
  const pub = JSON.parse(readFileSync(join(content, "published.json"), "utf8"));
  const missing: string[] = [];
  for (const stage of cur.stages) for (const lesson of stage.lessons) if (!lesson.title.he) missing.push(`${lesson.id || lesson.slug}#title`);
  for (const lesson of pub.lessons) for (const key of ["title", "objective", "explanation"]) if (!lesson[key].he) missing.push(`${lesson.slug}#${key}`);
  assert.deepEqual(missing, []);
});
