import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { comparePronunciation, NUMBER_WORDS, SOUND_CLASSES } from "../../speech/src/index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const content = join(root, "apps/mobile/content");

/** Every Hebrew string of this file goes through `he`, and the last test looks each word up in the content. */
const used = new Set<string>();
const he = (text: string) => {
  for (const word of text.replace(/[\u0591-\u05C7]/g, "").match(/[\u05D0-\u05EA]+/g) ?? []) used.add(word);
  return text;
};
const compare = (target: string, heard: string | null, opts = {}) =>
  comparePronunciation(he(target), heard === null ? null : he(heard), opts);
const verdict = (target: string, heard: string | null, opts = {}) => compare(target, heard, opts).verdict;
const statuses = (target: string, heard: string) => compare(target, heard).wordDiff.map((w) => w.status).join(" ");

test("the same words are understood, whatever the punctuation, niqqud, final letters and bidi marks", () => {
  assert.equal(verdict("מה אתה עושה?", "\u200Fמה אתה עושה"), "understood");
  assert.equal(verdict("הוא עני, אך מאושר.", "הוא עני אך מאושר"), "understood");
  assert.equal(verdict("אָלֶף", "אלף"), "understood");
  assert.equal(comparePronunciation("של\u05BEמי", "של מי").verdict, "understood");
  assert.equal(comparePronunciation("חיימ", "חיים").verdict, "understood");
});

test("the diff shows the phrase as the content writes it", () => {
  assert.deepEqual(compare("אָלֶף!", "אלף").wordDiff, [{ target: "אָלֶף", heard: "אלף", status: "match" }]);
});

test("full and defective spelling of one word are the same word", () => {
  assert.equal(verdict("הכול יקר כאן.", "הכל יקר כאן"), "understood");
  assert.equal(verdict("שלחן", "שולחן"), "understood");
  assert.equal(verdict("טפול", "טיפול"), "understood");
});

test("known limit: words that differ only by an inner vav or yod pass as one word (NATIVE_REVIEW.md, Pronunciation)", () => {
  assert.equal(verdict("אתה", "אותה"), "understood");
  assert.equal(verdict("היום", "הים"), "understood");
});

test("vav and yod are not forgiven at the edges, in short words, or when they move", () => {
  assert.equal(verdict("אני", "ואני"), "retry");
  assert.equal(verdict("של", "שלי"), "retry");
  assert.equal(verdict("שר", "שיר"), "retry");
  assert.deepEqual(compare("הוא הלך דרך היער.", "הוא הלך דרך העיר").wordDiff.at(-1), {
    target: "היער",
    heard: "העיר",
    status: "missing",
  });
});

test("one lost word costs more in a short phrase than in a long one", () => {
  assert.equal(verdict("תודה רבה.", "תודה"), "retry");
  assert.equal(verdict("עם כל הכבוד.", "עם כל"), "almost");
  assert.equal(verdict("עם כל הכבוד.", "עם"), "retry");
  assert.equal(verdict("הוא כועס מאוד.", "אני כועס מאוד"), "almost");
  assert.equal(verdict("אין אף אחד בגינה.", "אין אף אחד"), "almost");
  assert.equal(verdict("אף אחד לא יודע איפה הוא גר.", "אף אחד לא יודע איפה הוא"), "almost");
  assert.equal(verdict("אף אחד לא יודע איפה הוא גר.", "אף אחד לא יודע איפה"), "retry");
  assert.equal(statuses("אין אף אחד בגינה.", "אין אף אחד"), "match match match missing");
});

test("a word said as another word is missing and keeps what was heard", () => {
  const r = compare("הוא חולה מזה שבוע.", "הוא הולך מזה שבוע");
  assert.equal(r.verdict, "almost");
  assert.deepEqual(r.wordDiff[1], { target: "חולה", heard: "הולך", status: "missing" });
});

test("an extra word is a fault, a repeated one is a hesitation", () => {
  assert.equal(verdict("אני אוכל כי אני רעב.", "אני לא אוכל כי אני רעב"), "almost");
  assert.equal(statuses("אני אוכל כי אני רעב.", "אני לא אוכל כי אני רעב"), "match extra match match match match");
  assert.equal(verdict("עם כל הכבוד.", "עם כל הכבוד עם כל הכבוד"), "understood");
  assert.equal(verdict("בשביל זה יש חברים.", "זה זה זה זה"), "retry");
});

test("one wrong letter in a long word is close: too much for a short phrase, fine in a longer one", () => {
  assert.equal(statuses("אבל החיים קצרים!", "אבל חיים קצרים"), "match close match");
  assert.equal(verdict("אבל החיים קצרים!", "אבל חיים קצרים"), "almost");
  assert.equal(verdict("אם אתה רואה טעות, תקן אותה בבקשה.", "אם אתה רואה טעות תקן אותה בקשה"), "understood");
  assert.equal(verdict("הוא", "היא"), "retry", "short words must match");
});

test("a single short word is understood or tried again", () => {
  assert.equal(verdict("טוב", "טוב"), "understood");
  assert.equal(verdict("כאן", "אבל"), "retry");
});

test("no recognition is unavailable; silence is a retry with every word missing", () => {
  assert.deepEqual(compare("טוב", null), { verdict: "unavailable", wordDiff: [], engine: "apple_on_device" });
  assert.equal(verdict("", "טוב"), "unavailable");
  assert.equal(verdict("זה טוב יותר.", ""), "retry");
  assert.equal(statuses("זה טוב יותר.", ""), "missing missing missing");
});

test("digits stand for the number words of the content, and only for the right ones", () => {
  assert.equal(verdict("עשר פחות שתיים שווה שמונה.", "10 פחות 2 שווה 8"), "understood");
  assert.equal(statuses("עשר פחות שתיים שווה שמונה.", "10 פחות 3 שווה 8"), "match match missing match match");
});

test("the recognizer's confidence is passed on and never decides", () => {
  const sure = compare("אין אף אחד בגינה.", "אין אף אחד", { confidence: 0.97 });
  assert.equal(sure.confidence, 0.97);
  assert.equal(sure.verdict, "almost");
  assert.equal(verdict("אין לנו די זמן.", "אין לנו די זמן", { confidence: 0.01 }), "understood");
  assert.equal("confidence" in compare("טוב", "טוב"), false);
});

test("sound classes stay off until the owner approves them", () => {
  assert.equal(SOUND_CLASSES.some((c) => c.approved), false);
  assert.equal(verdict("עם", "אם"), "retry");
  assert.equal(verdict("עם", "אם", { soundClasses: ["אע"] }), "understood");
});

test("every Hebrew string of the content is understood when heard exactly as written", () => {
  const phrases = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      if (/[\u05D0-\u05EA]/.test(value) && !/\p{Script=Latin}|\p{Script=Cyrillic}/u.test(value) && value.length < 120) phrases.add(value);
    } else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  for (const file of ["sourced-lessons.json", "curriculum.json"]) walk(JSON.parse(readFileSync(join(content, file), "utf8")));
  assert.ok(phrases.size > 5000);
  assert.deepEqual([...phrases].filter((p) => comparePronunciation(p, p).verdict !== "understood"), []);
});

test("every Hebrew word of the fixtures and of the number table is in the app's content", () => {
  for (const forms of Object.values(NUMBER_WORDS)) forms.forEach(he);
  const known = new Set<string>();
  for (const file of readdirSync(content).filter((f) => f.endsWith(".json"))) {
    const text = readFileSync(join(content, file), "utf8").replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, "");
    for (const word of text.match(/[\u05D0-\u05EA]+/g) ?? []) known.add(word);
  }
  assert.deepEqual([...used].filter((word) => !known.has(word)), []);
});
