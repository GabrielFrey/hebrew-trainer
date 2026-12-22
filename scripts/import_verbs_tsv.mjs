#!/usr/bin/env node
/**
 * Import the owner's verb tables (content/sources/verbs-400.tsv) into apps/mobile/content/verbs.json.
 *
 * - New verbs are added with the 14 finite/present forms the file has (no 2nd person plural, 3fs future, etc.:
 *   nothing is generated). Verbs marked "нужен носитель" are skipped; they are listed in NATIVE_REVIEW.md.
 * - Verbs already in the base keep their tables. A form is replaced only where one of four spelling rules shows
 *   that the base is wrong (see fixByRule); every other difference is left as it is and reported.
 * - Past "we" of verbs ending in nun is written with the merged nun (הִזְמַנּוּ), in the file's verbs and the old ones.
 * - Level: the first lesson level that teaches the verb; without a lesson, the file's CEFR level. Nif'al starts
 *   at Bet and the passives stay advanced, as in scripts/apply_level_frames.py and the existing base.
 * - Topic: content/sources/verb-topics.tsv (verb-topics-base.tsv for the verbs that were here before), with the ids of scripts/build_undeclared_lessons.py.
 *
 * Idempotent.   node scripts/import_verbs_tsv.mjs [--check]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ktivMale } from "./ktiv_male.mjs";
import { transliterate } from "../packages/hebrew-text/src/translit.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VERBS = join(ROOT, "apps/mobile/content/verbs.json");
const SOURCE = "content/sources/verbs-400.tsv";
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const nfc = (s) => (s || "").normalize("NFC");
const nfd = (s) => (s || "").normalize("NFD");
const strip = (s) => nfd(s).replace(/[\u0591-\u05C7]/g, "");
const table = (f) => {
  const [head, ...rows] = read(f).replace(/\r/g, "").trim().split("\n").map((l) => l.split("\t"));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
};

const BINYAN = { пааль: "paal", нифаль: "nifal", пиэль: "piel", пуаль: "pual", hифиль: "hifil", hуфаль: "hufal", hитпаэль: "hitpael" };
const SLOTS = {
  present: { ms: "pres_ms", fs: "pres_fs", mp: "pres_mp", fp: "pres_fp" },
  past: { "1sg": "past_1s", "3ms": "past_3ms", "3fs": "past_3fs", "1pl": "past_1p", "3pl": "past_3p" },
  future: { "1sg": "fut_1s", "2ms": "fut_2ms", "3ms": "fut_3ms", "1pl": "fut_1p", "3pl": "fut_3p" },
};
const LESSON_LEVEL = { beginner: "basic", elementary: "elementary", intermediate: "intermediate", upper: "advanced" };
const CEFR_LEVEL = { A1: "basic", A2: "elementary", B1: "intermediate", B2: "advanced", C1: "advanced" };
const ORDER = ["basic", "elementary", "intermediate", "advanced"];
const LANGS = ["en", "ru", "uk", "es", "fr"];
const isHe = (s) => /[\u05D0-\u05EA]/.test(s || "");
const keyOf = (root, binyan) => `${strip(root).replace(/[^\u05D0-\u05EA]/g, "")}|${binyan}`;

/** Letters with their marks (NFD). */
const clusters = (w) => nfd(w).match(/[\u05D0-\u05EA][\u0591-\u05C7]*/g) || [];
const SHVA = "\u05B0", SEGOL = "\u05B6", HIRIQ = "\u05B4", TSERE = "\u05B5", PATAH = "\u05B7", DAGESH = "\u05BC";

/** Full spelling. Compensated tsere (נפעל future יֵעָלֵם, פיעל past בֵּרֵךְ) is written with yod, like the hiriq it replaces. */
function fullSpelling(pointed, binyan, tense, slot) {
  const plain = ktivMale(pointed);
  const first = clusters(pointed)[0];
  // Hif'il past keeps the bare prefix: הִכִּיר is הכיר.
  if (binyan === "hifil" && tense === "past" && first === `ה${HIRIQ}` && plain[1] === "י") return `ה${plain.slice(2)}`;
  const compensated = (binyan === "nifal" && tense === "future" && slot !== "1sg") || (binyan === "piel" && tense === "past");
  return compensated && first.includes(TSERE) && plain[1] !== "י" ? `${plain[0]}י${plain.slice(1)}` : plain;
}

const makeForm = (pointed, binyan, tense, slot) => ({ plain: fullSpelling(pointed, binyan, tense, slot), pointed: nfc(pointed) });

/**
 * The four rules under which the file's form wins over the base. Each returns a function that applies the same
 * repair to the other persons of the tense, so a table does not end up half repaired.
 */
function fixByRule(base, file, binyan, tense, slot) {
  const b = clusters(base), f = clusters(file);
  if (b.length !== f.length || strip(base) !== strip(file)) return null;
  const diff = b.map((x, i) => (nfc(x) === nfc(f[i]) ? -1 : i)).filter((i) => i >= 0);
  // 1. Dagesh lene in ב ג ד כ פ ת after a closed syllable (silent shva).
  if (diff.length === 1) {
    const [i] = diff;
    const rest = nfc(f[i].replace(DAGESH, "")) === nfc(b[i]);
    if (rest && i > 0 && "בגדכפת".includes(b[i][0]) && b[i - 1].includes(SHVA))
      return { rule: "dagesh", repair: (w) => {
        const c = clusters(w);
        if (c[i]?.[0] !== b[i][0] || !c[i - 1].includes(SHVA) || c[i].includes(DAGESH)) return w;
        c[i] = c[i][0] + DAGESH + c[i].slice(1);
        return nfc(c.join(""));
      } };
    // 2. Furtive patah under a final ח.
    if (rest === false && i === b.length - 1 && b[i] === "ח" && f[i] === `ח${PATAH}`)
      return { rule: "patah", repair: (w) => {
        const c = clusters(w), p = c.at(-2) || "";
        const long = p === "י" || p === `ו${"\u05B9"}` || p.includes(TSERE);
        return c.at(-1) === "ח" && long ? nfc(`${w}${PATAH}`) : w;
      } };
    // 3. Hif'il past before a guttural: הֶ, not הִ.
    if (i === 0 && binyan === "hifil" && tense === "past" && b[0] === `ה${HIRIQ}` && f[0] === `ה${SEGOL}`)
      return { rule: "hifil", repair: (w) => (nfd(w).startsWith(`ה${HIRIQ}`) ? nfc(`ה${SEGOL}${nfd(w).slice(2)}`) : w) };
  }
  // 4. "We" in the future of lamed-he verbs: נַ־/נִ־, not the נֶ־ copied from the first person singular.
  if (tense === "future" && slot === "1pl" && b[0] === `נ${SEGOL}` && [`נ${PATAH}`, `נ${HIRIQ}`].includes(f[0]) && diff.every((i) => i < 2))
    return { rule: "1pl", repair: (w) => w };
  return null;
}

// Lessons that teach a verb: any of its forms, written with the same points.
const lessonLevels = new Map();
for (const f of ["topic-lessons.json", "sourced-lessons.json"])
  for (const l of JSON.parse(read(`apps/mobile/content/${f}`)).lessons)
    for (const v of l.vocabulary)
      if ((v.pos === "verb" || v.binyan) && v.pointed && LESSON_LEVEL[l.level]) {
        const k = nfc(v.pointed), rank = ORDER.indexOf(LESSON_LEVEL[l.level]);
        lessonLevels.set(k, Math.min(rank, lessonLevels.get(k) ?? 9));
      }

function levelOf(row, binyan) {
  if (binyan === "pual" || binyan === "hufal") return "advanced";
  const ranks = Object.entries(row).filter(([k, v]) => /^(past|pres|fut)_|^infinitive_nikud$/.test(k) && isHe(v)).map(([, v]) => lessonLevels.get(nfc(v)) ?? 9);
  const rank = Math.min(...ranks);
  const level = rank < 9 ? ORDER[rank] : CEFR_LEVEL[row.level];
  return binyan === "nifal" && level === "basic" ? "elementary" : level;
}

function newVerb(row, binyan, topic, taken) {
  const root = strip(row.root);
  const latin = transliterate(row.past_3ms).text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  let id = latin;
  if (taken.has(id)) id = `${latin}-${binyan}`;
  if (!latin || taken.has(id)) throw new Error(`no free id for ${row.id} (${id})`);
  taken.add(id);
  const forms = Object.fromEntries(Object.entries(SLOTS).map(([tense, slots]) => [
    tense,
    Object.fromEntries(Object.entries(slots).filter(([, col]) => isHe(row[col])).map(([slot, col]) => [slot, makeForm(row[col], binyan, tense, slot)])),
  ]));
  const hasInf = isHe(row.infinitive_nikud);
  const out = {
    id,
    root,
    binyan,
    pattern: /[אהוי]/.test(root) || root[0] === "נ" ? "special" : "strong",
    level: levelOf(row, binyan),
    topic,
    gloss: Object.fromEntries(LANGS.map((l) => [l, row[l].trim()])),
    l10n_status: { ru: "approved", en: "approved", uk: "machine", es: "machine", fr: "machine" },
    infinitive: hasInf ? row.infinitive_plain : "",
    infinitive_pointed: hasInf ? nfc(row.infinitive_nikud) : "",
    ...forms,
    past_3ms: { ...forms.past["3ms"] },
    future_3ms: { ...forms.future["3ms"] },
    source: `${SOURCE}#${row.id}`,
  };
  if (hasInf) out.translit = row.infinitive_translit;
  return out;
}

const raw = readFileSync(VERBS, "utf8");
const data = JSON.parse(raw);
const rows = table(SOURCE);
const topics = new Map(table("content/sources/verb-topics.tsv").map((r) => [r.id, r.topic]));
const baseTopics = new Map(table("content/sources/verb-topics-base.tsv").map((r) => [r.id, r.topic]));
const byKey = new Map(data.paradigms.map((p) => [keyOf(p.root, p.binyan), p]));
const taken = new Set(data.paradigms.map((p) => p.id));
const stats = { added: 0, skippedForNative: [], fixes: {}, siblings: [], synced: [], merged: [], undecided: [] };

for (const row of rows) {
  const binyan = BINYAN[row.binyan];
  if (!binyan) throw new Error(`unknown binyan ${row.binyan}`);
  const old = byKey.get(keyOf(row.root, binyan));
  if (!old) {
    if (row.native_review) {
      stats.skippedForNative.push(row.id);
      continue;
    }
    if (!topics.has(row.id)) throw new Error(`no topic for ${row.id}`);
    data.paradigms.push(newVerb(row, binyan, topics.get(row.id), taken));
    stats.added++;
    continue;
  }
  if (old.source?.startsWith(SOURCE)) continue;
  for (const [tense, slots] of Object.entries(SLOTS)) {
    if (!old[tense]) {
      old[tense] = Object.fromEntries(Object.entries(slots).map(([slot, col]) => [slot, makeForm(row[col], binyan, tense, slot)]));
      stats.synced.push(`${old.id} ${tense} table added`);
      continue;
    }
    for (const [slot, col] of Object.entries(slots)) {
      const form = old[tense][slot];
      if (!form || !isHe(row[col]) || nfc(form.pointed) === nfc(row[col])) continue;
      const fix = fixByRule(form.pointed, row[col], binyan, tense, slot);
      if (!fix) {
        stats.undecided.push(`${old.id} ${tense}/${slot}: ${form.pointed} | ${row[col]}`);
        continue;
      }
      stats.fixes[fix.rule] = (stats.fixes[fix.rule] || 0) + 1;
      form.pointed = nfc(row[col]);
      for (const [s, other] of Object.entries(old[tense])) {
        if (Object.values(slots).includes(slots[s])) continue; // the file has this person
        const repaired = fix.repair(other.pointed);
        if (nfc(repaired) !== nfc(other.pointed)) {
          stats.siblings.push(`${old.id} ${tense}/${s}: ${other.pointed} → ${repaired}`);
          other.pointed = repaired;
        }
      }
    }
  }
  // The separate 3ms fields must say what the table says, where the file confirms the table.
  for (const [field, tense, col] of [["past_3ms", "past", "past_3ms"], ["future_3ms", "future", "fut_3ms"]]) {
    const cell = old[tense]?.["3ms"];
    if (cell && old[field] && nfc(old[field].pointed) !== nfc(cell.pointed) && nfc(cell.pointed) === nfc(row[col])) {
      stats.synced.push(`${old.id} ${field}: ${old[field].pointed} → ${cell.pointed}`);
      old[field] = { ...cell };
    }
  }
  if (!old.level) old.level = levelOf(row, binyan);
}

// הוגש: the present was spelled with the nun of the root, which this verb never shows.
const hugash = data.paradigms.find((p) => p.id === "hugash");
for (const [slot, form] of Object.entries(hugash.present)) form.plain = fullSpelling(form.pointed, "hufal", "present", slot);

// "We" in the past of verbs whose root ends in nun: the two nuns merge, הִזְמַנּוּ and not הִזְמַנְנוּ.
for (const p of data.paradigms) {
  const form = p.past?.["1pl"];
  if (!form || !nfd(form.pointed).endsWith(`נ${SHVA}נו${DAGESH}`)) continue;
  stats.merged.push(`${p.id}: ${form.pointed}`);
  form.pointed = nfc(nfd(form.pointed).replace(/נ\u05B0נו\u05BC$/, "נ\u05BCו\u05BC"));
  form.plain = form.plain.replace(/ננו$/, "נו");
}

for (const p of data.paradigms) {
  if (p.source?.startsWith(SOURCE)) continue;
  if (!baseTopics.has(p.id)) throw new Error(`no topic for ${p.id}`);
  p.topic = baseTopics.get(p.id);
}

const note = ` ${data.paradigms.filter((p) => p.source?.startsWith(SOURCE)).length} verbs from ${SOURCE} (the owner's tables; not every person is given).`;
data.meta.count = data.paradigms.length;
if (!data.meta.source.includes(SOURCE)) data.meta.source += note;

const next = `${JSON.stringify(data)}\n`;
if (process.argv.includes("--check")) {
  console.log(next === raw ? "ok: verbs.json matches the source tables" : "verbs.json is out of date: run node scripts/import_verbs_tsv.mjs");
  process.exit(next === raw ? 0 : 1);
}
writeFileSync(VERBS, next);
console.log(JSON.stringify(stats, null, 1));
