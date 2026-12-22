#!/usr/bin/env node
/**
 * Alef (level "beginner") teaches only the past, the present and the infinitive. Future forms go to Bet
 * (level "elementary"), where the future is taught (gimel-verbs-future-1/2 are Bet lessons).
 * Idempotent: running it again changes nothing. Guarded by packages/grading/test/alef-tenses.test.ts.
 *
 *   node scripts/alef_no_future.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const content = join(dirname(fileURLToPath(import.meta.url)), "../apps/mobile/content");
const load = (f) => JSON.parse(readFileSync(join(content, f), "utf8"));
const save = (f, data) => writeFileSync(join(content, f), `${JSON.stringify(data)}\n`);
const lesson = (data, slug) => {
  const l = data.lessons.find((x) => x.slug === slug);
  if (!l) throw new Error(`lesson ${slug} not found`);
  return l;
};
const log = [];

// 1. Topic lessons: «он напишет» (יִכְתּוֹב) from Alef «Ещё слова» to Bet «Ещё слова».
const topics = load("topic-lessons.json");
const fromW = lesson(topics, "src-beginner-w10");
const toW = lesson(topics, "src-elementary-w168");
const i = fromW.vocabulary.findIndex((v) => v.pointed === "יִכְתּוֹב");
if (i >= 0) {
  const [word] = fromW.vocabulary.splice(i, 1);
  if (!toW.vocabulary.some((v) => v.pointed === word.pointed)) toW.vocabulary.push(word);
  log.push("topic-lessons: יִכְתּוֹב src-beginner-w10 → src-elementary-w168");
}
save("topic-lessons.json", topics);

// 2. Alef dialogue «by phone»: its exercises and transliteration already use the present (אני מתקשר);
//    the word itself said the future. The future phrase moves to the Bet future lesson.
const published = load("published.json");
const phone = lesson(published, "convo-phone");
const future = { lemma: "אני אתקשר אחר כך", pointed: "אֲנִי אֶתְקַשֵּׁר אַחַר כָּךְ", unpointed: "אני אתקשר אחר כך" };
const present = { lemma: "אני מתקשר אחר כך", pointed: "אֲנִי מִתְקַשֵּׁר אַחַר כָּךְ", unpointed: "אני מתקשר אחר כך" };
const word = phone.vocabulary.find((v) => v.pointed === future.pointed);
if (word) {
  const bet = lesson(published, "gimel-verbs-future-2");
  if (bet.level !== "elementary") throw new Error("gimel-verbs-future-2 is no longer a Bet lesson");
  if (!bet.vocabulary.some((v) => v.pointed === future.pointed)) {
    bet.vocabulary.push({ ...word, translit: "ani etkasher akhar kakh" });
    log.push("published: אֲנִי אֶתְקַשֵּׁר אַחַר כָּךְ added to gimel-verbs-future-2 (Bet)");
  }
  Object.assign(word, present);
  log.push("published: convo-phone word → אֲנִי מִתְקַשֵּׁר אַחַר כָּךְ (present, as its exercises)");
}
for (const ex of phone.exercises) {
  if (Array.isArray(ex.accepted) && ex.accepted.includes(future.unpointed)) {
    ex.accepted = ex.accepted.filter((a) => a !== future.unpointed);
    log.push(`published: convo-phone ${ex.id} no longer accepts the future form`);
  }
}
save("published.json", published);

console.log(log.length ? log.join("\n") : "nothing to change");
