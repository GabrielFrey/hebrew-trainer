// Проверка уроков по рамкам из ../01-frames.md. Контент не меняет.
// Запуск из корня: node --experimental-strip-types --experimental-detect-module --import ./packages/grading/test/hermes-env.mjs docs/level-check/data/check.mjs
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
const app = path.resolve("apps/mobile");
const out = path.resolve("docs/level-check/data/out");
fs.mkdirSync(out, { recursive: true });
const rd = (f) => JSON.parse(fs.readFileSync(path.join(app, "content", f)));
const { mergeCatalog } = await import(path.join(app, "lib/curriculum.ts"));
const { buildLessonScript, buildExamScript } = await import(path.join(app, "lib/lesson-engine.ts"));
const { examsFor } = await import(path.join(app, "lib/section-exam.ts"));
const curr = rd("curriculum.json");
const { catalog, lesson } = mergeCatalog(rd("published.json"), curr, rd("sourced-lessons.json"));
const rating = JSON.parse(execSync(`python3 -c 'import sys,json; sys.path.insert(0,"scripts"); from rebalance_levels import ratings; print(json.dumps(ratings()))'`));

const strip = (s) => String(s || "").normalize("NFC").replace(/[֑-ׇ]/g, "");
const tokens = (s) => strip(s).split(/[^א-ת'׳"״]+/).filter((w) => /[א-ת]/.test(w));
const letters = (w) => strip(w).replace(/[^א-ת]/g, "").length;
const key = (v) => strip(v.unpointed || v.lemma);
const rows = (l) => (l.vocabulary || []).filter((v) => v.kind !== "line" && v.kind !== "verse");

const LEVELS = ["starter", "beginner", "elementary", "intermediate", "upper"];
const LIMIT = { starter: { rate: 1, len: 4, ex: 3 }, beginner: { rate: 1, len: 6, ex: 6 }, elementary: { rate: 2, len: 7, ex: 10 }, intermediate: { rate: 3, len: 9, ex: 14 }, upper: { rate: 4, len: 12, ex: 99 } };
const main = catalog.lessons.map((r) => ({ ...r, ...(lesson(r.slug) || {}) }));
// сложность слова: прежняя оценка по значению (1 Алеф … 4 Далет, 5 редкое)
const diff = new Map();
for (const s of rd("sourced-lessons.json").lessons) for (const v of s.vocabulary) if (rating[v.rk]) diff.set(key(v), rating[v.rk]);

const introduced = new Set(); // формы, уже показанные как слова (по порядку пути)
const known = (w) => { for (let i = 0; i < 3 && w.length - i >= 2; i++) { if (introduced.has(w.slice(i))) return true; if (!"והשבלמכ".includes(w[i])) break; } return false; };
const summary = {};
const findings = [];
const add = (level, slug, code, detail) => findings.push({ level, slug, code, detail });
const alefExamples = [];
const firstLesson = new Map();

for (const level of LEVELS) {
  const lessons = main.filter((l) => l.level === level && l.kind !== "exam");
  const s = (summary[level] = { lessons: lessons.length, words: 0, cumulative: 0 });
  const glossSeen = new Map();
  lessons.forEach((l, index) => {
    const lim = LIMIT[level];
    for (const v of rows(l)) {
      const w = key(v);
      s.words++;
      const d = diff.get(w);
      if (d > lim.rate) add(level, l.slug, d >= lim.rate + 2 ? "word-hard-2" : "word-hard-1", `${w}=${v.ru} (${d})`);
      if (v.tense === "future" && LEVELS.indexOf(level) < 2) add(level, l.slug, "card-future", w);
      if (v.tense === "future" && LEVELS.indexOf(level) >= 2) add(level, l.slug, "card-future-form", w);
      if (v.tense === "past" || v.tense === "present") add(level, l.slug, "card-inflected", `${w}=${v.ru} [${v.tense}]`);
      if (v.construction === "smichut") add(level, l.slug, "card-smichut", `${w}=${v.ru}`);
      if (["nifal", "pual", "hufal"].includes(v.binyan) && LEVELS.indexOf(level) <= (v.binyan === "nifal" ? 1 : 1)) add(level, l.slug, "binyan-high", `${w} ${v.binyan}`);
      if (!/\s/.test(w) && letters(w) > lim.len) add(level, l.slug, "word-long", w);
      if (level === "beginner" && v.example_he) alefExamples.push(`${index + 1}\t${l.slug}\t${w}\t${v.example_he}`);
      if (v.example_he) {
        const t = tokens(v.example_he);
        if (t.length > lim.ex) add(level, l.slug, "example-long", `${w}: ${t.length} слов`);
      }
      const g = String(v.ru || "").trim().toLowerCase();
      if (g) { const prev = glossSeen.get(g); if (prev && prev !== w) add(level, l.slug, "gloss-ambiguous", `«${v.ru}»: ${prev} / ${w}`); else glossSeen.set(g, w); }
    }
    for (const v of l.vocabulary || []) for (const w of tokens(v.unpointed || v.lemma)) { introduced.add(w); if (!firstLesson.has(w)) firstLesson.set(w, l.slug); }
    for (const v of rows(l)) introduced.add(key(v));
    for (const v of rows(l)) {
      const unknown = tokens(v.example_he).filter((w) => !known(w));
      if (unknown.length > 1) add(level, l.slug, "example-unknown", `${key(v)}: ${unknown.join(" ")}`);
    }
  });
  s.cumulative = introduced.size;
}

// экзамены уровней и разделов
const exams = examsFor(main);
const examOut = [];
for (const e of exams) {
  const lim = LIMIT[e.level];
  const hard = e.vocabulary.filter((v) => diff.get(key(v)) > lim.rate);
  const forms = e.vocabulary.filter((v) => v.tense && v.tense !== "" && v.pos === "verb");
  const smichut = e.vocabulary.filter((v) => v.construction === "smichut");
  const script = buildExamScript({ slug: e.slug, level: e.level, kind: "exam", vocabulary: e.vocabulary }) || [];
  examOut.push({ slug: e.slug, level: e.level, scope: e.scope, words: e.vocabulary.length, hard: hard.length, hard2: e.vocabulary.filter((v) => diff.get(key(v)) > lim.rate + 1).length, forms: forms.length, smichut: smichut.length, typed: script.filter((c) => c.kind === "freeInput").length, questions: script.filter((c) => c.graded).length, hardList: hard.map((v) => `${key(v)}=${v.ru}`).join("; ") });
}
// ручные экзамены-контрольные
const gates = main.filter((l) => /checkpoint|boss|legendary/.test(l.kind || ""));

// разделы вне пути
const sections = {};
for (const stage of curr.stages) {
  const list = stage.lessons.flatMap((l) => l.items).map((id) => curr.items[id]).filter(Boolean);
  const t = {};
  for (const i of list) t[i.t] = (t[i.t] || 0) + 1;
  sections[stage.id] = { ulpan: stage.ulpan, lessons: stage.lessons.length, types: t, long: list.filter((i) => i.he && !/\s/.test(i.he) && letters(i.he) > 7).length };
}

const by = {};
for (const f of findings) { const k = `${f.level}|${f.code}`; (by[k] ||= { n: 0, lessons: new Set(), sample: [] }); by[k].n++; by[k].lessons.add(f.slug); if (by[k].sample.length < 6) by[k].sample.push(`${f.slug}: ${f.detail}`); }
fs.writeFileSync(path.join(out, "findings.tsv"), "level\tlesson\tcode\tdetail\n" + findings.map((f) => [f.level, f.slug, f.code, f.detail].join("\t")).join("\n") + "\n");
fs.writeFileSync(path.join(out, "exams.tsv"), Object.keys(examOut[0]).join("\t") + "\n" + examOut.map((e) => Object.values(e).join("\t")).join("\n") + "\n");
fs.writeFileSync(path.join(out, "alef-examples.tsv"), alefExamples.join("\n") + "\n");
console.log("summary", JSON.stringify(summary));
for (const [k, v] of Object.entries(by)) console.log(k, v.n, "в уроках", v.lessons.size, "|", v.sample.slice(0, 3).join(" ¦ "));
for (const lv of LEVELS) { const list = examOut.filter((e) => e.level === lv); if (!list.length) continue; const sum = (f) => list.reduce((a, e) => a + e[f], 0); console.log("exams", lv, list.length, "words", sum("words"), "hard", sum("hard"), "hard2", sum("hard2"), "forms", sum("forms"), "smichut", sum("smichut"), "mostlyHard", list.filter((e) => e.hard > e.words / 2).length, "typed/q", sum("typed"), sum("questions")); }
console.log("gates", gates.map((g) => `${g.slug}[${g.level}:${(g.vocabulary || []).length}v:${(g.exercises || []).length}e]`).join(" "));
console.log("sections", JSON.stringify(sections));
