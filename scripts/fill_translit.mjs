#!/usr/bin/env node
/**
 * Fills missing transliterations in apps/mobile/content/*.json. Idempotent; never overwrites a value
 * that is already there and never touches Hebrew text.
 *
 * Source of every new value, in order:
 *   1. the hand-built lexicon (curriculum word / slang / idiom `tr`, alphabet examples), whole phrase or word by word;
 *   2. the vowel-point rules in packages/hebrew-text/src/translit.ts (only for fully pointed words).
 *
 * Lesson words in sourced-lessons.json and topic-lessons.json get a reading only when the rules are sure of
 * every syllable; a word where a sheva could be read either way is listed for a native speaker instead
 * (content/review/translit-review.md) and left empty.
 *
 * Run it again after scripts/build_curriculum.py regenerates curriculum.json.
 * Flags:  --check  exit 1 if anything would change (used by the test suite);  --report  write the audit report.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeTransliterator } from "../packages/hebrew-text/src/translit.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "apps/mobile/content");
const load = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const curriculum = load("curriculum.json");
const published = load("published.json");
const alphabet = load("alphabet.json");
const sourced = load("sourced-lessons.json");
const topics = load("topic-lessons.json");

export function buildTransliterator() {
  const pairs = [];
  for (const it of Object.values(curriculum.items)) if (["w", "s", "i"].includes(it.t) && it.tr) pairs.push([it.p, it.tr]);
  for (const l of alphabet.letters) if (l.example?.translit) pairs.push([l.example.he, l.example.translit]);
  return makeTransliterator(pairs);
}

const translit = buildTransliterator();
const stats = { filled: 0, fromLexicon: 0, fromRules: 0, mixed: 0, incomplete: [], uncertain: [], forReview: [] };

function fill(obj, srcKey, label, trKey = "tr") {
  if (!obj[srcKey] || obj[trKey]) return false;
  const r = translit(obj[srcKey]);
  if (!r.text) return false;
  if (!r.complete) {
    // Some word has no (or partial) vowel points: reading it would be a guess, so leave it for a human.
    stats.incomplete.push({ label, he: obj[srcKey] });
    return false;
  }
  obj[trKey] = r.text;
  stats.filled += 1;
  stats[r.source === "lexicon" ? "fromLexicon" : r.source === "rules" ? "fromRules" : "mixed"] += 1;
  if (r.uncertain.length) stats.uncertain.push({ label, he: obj[srcKey], words: r.uncertain, tr: r.text });
  return true;
}

for (const [id, it] of Object.entries(curriculum.items)) {
  if (it.ex) fill(it.ex, "p", `${id}#example`);
  if (it.t === "d") {
    it.lines.forEach((l, i) => fill(l, "p", `${id}#line${i}`));
    it.replies.forEach((l, i) => fill(l, "p", `${id}#reply${i}`));
  }
  if (it.t === "v") fill(it, "p", `${id}#verse`);
}
for (const lesson of published.lessons) {
  for (const v of lesson.vocabulary) {
    if (v.translit || !v.pointed) continue;
    const r = translit(v.pointed);
    if (r.text) {
      v.translit = r.text;
      stats.filled += 1;
      stats[r.source === "lexicon" ? "fromLexicon" : r.source === "rules" ? "fromRules" : "mixed"] += 1;
      if (r.uncertain.length) stats.uncertain.push({ label: `${lesson.slug}#${v.lemma}`, he: v.pointed, words: r.uncertain, tr: r.text });
    }
  }
}

// Lesson words from the sourced and topic lists: only readings the rules are sure of.
for (const [file, data] of [["sourced-lessons.json", sourced], ["topic-lessons.json", topics]]) {
  for (const lesson of data.lessons) {
    for (const v of lesson.vocabulary) {
      if (v.translit || !v.pointed || v.pointed === v.unpointed) continue;
      const r = translit(v.pointed);
      if (!r.text || !r.complete || r.uncertain.length) {
        stats.forReview.push({ file, lesson: lesson.slug, he: v.pointed, guess: r.complete ? r.text : "", words: r.uncertain });
        continue;
      }
      v.translit = r.text;
      stats.filled += 1;
      stats[r.source === "lexicon" ? "fromLexicon" : r.source === "rules" ? "fromRules" : "mixed"] += 1;
    }
  }
}

const check = process.argv.includes("--check");
if (check) {
  if (stats.filled) {
    console.error(`fill_translit: ${stats.filled} transliterations are missing; run node scripts/fill_translit.mjs`);
    process.exit(1);
  }
} else {
  writeFileSync(join(dir, "curriculum.json"), JSON.stringify(curriculum));
  writeFileSync(join(dir, "published.json"), JSON.stringify(published) + "\n");
  writeFileSync(join(dir, "sourced-lessons.json"), JSON.stringify(sourced));
  writeFileSync(join(dir, "topic-lessons.json"), JSON.stringify(topics) + "\n");
}
const { incomplete, uncertain, forReview, ...counts } = stats;
console.log(JSON.stringify({ ...counts, incomplete: incomplete.length, uncertain: uncertain.length, forReview: forReview.length }));
if (process.argv.includes("--review")) {
  const rows = forReview.map((r) => `| ${r.lesson} | ${r.he} | ${r.guess || "—"} | ${r.words.join(", ") || "нет огласовки"} |`);
  writeFileSync(
    join(root, "content/review/translit-review.md"),
    ["# Чтение слов на проверку", "", "Слова из sourced- и topic-уроков, где правила огласовки не уверены в чтении (обычно шва: «e» или ничего).", "Транслитерация у них пустая. Впишите верное чтение в колонку «Вариант правил» или исправьте его.", `Создано: node scripts/fill_translit.mjs --review. Всего: ${rows.length}.`, "", "| Урок | Слово | Вариант правил | Спорные слова |", "|---|---|---|---|", ...rows, ""].join("\n"),
  );
}
if (process.argv.includes("--report")) writeFileSync("/workspace/translit-work/report.json", JSON.stringify({ incomplete, uncertain, counts }, null, 2));
