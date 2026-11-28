#!/usr/bin/env node
/**
 * Fills missing transliterations in apps/mobile/content/*.json. Idempotent; never overwrites a value
 * that is already there and never touches Hebrew text.
 *
 * Source of every new value, in order:
 *   1. the hand-built lexicon (curriculum word / slang / idiom `tr`, alphabet examples), whole phrase or word by word;
 *   2. the vowel-point rules in packages/hebrew-text/src/translit.ts (only for fully pointed words).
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

export function buildTransliterator() {
  const pairs = [];
  for (const it of Object.values(curriculum.items)) if (["w", "s", "i"].includes(it.t) && it.tr) pairs.push([it.p, it.tr]);
  for (const l of alphabet.letters) if (l.example?.translit) pairs.push([l.example.he, l.example.translit]);
  return makeTransliterator(pairs);
}

const translit = buildTransliterator();
const stats = { filled: 0, fromLexicon: 0, fromRules: 0, mixed: 0, incomplete: [], uncertain: [] };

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

const check = process.argv.includes("--check");
if (check) {
  if (stats.filled) {
    console.error(`fill_translit: ${stats.filled} transliterations are missing; run node scripts/fill_translit.mjs`);
    process.exit(1);
  }
} else {
  writeFileSync(join(dir, "curriculum.json"), JSON.stringify(curriculum) + "\n");
  writeFileSync(join(dir, "published.json"), JSON.stringify(published, null, 2) + "\n");
}
const { incomplete, uncertain, ...counts } = stats;
console.log(JSON.stringify({ ...counts, incomplete: incomplete.length, uncertain: uncertain.length }));
if (process.argv.includes("--report")) writeFileSync("/workspace/translit-work/report.json", JSON.stringify({ incomplete, uncertain, counts }, null, 2));
