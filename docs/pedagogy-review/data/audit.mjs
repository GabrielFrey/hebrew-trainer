// Прогоняет все уроки так, как их собирает приложение, и пишет замеры. Ничего в контенте не меняет.
// Запуск из корня: node --experimental-strip-types docs/pedagogy-review/data/audit.mjs <папка для дампов>
import fs from "node:fs";
import path from "node:path";
const app = path.resolve("apps/mobile");
const out = path.resolve(process.argv[2] || "docs/pedagogy-review/data/out");
fs.mkdirSync(out, { recursive: true });
const rd = (f) => JSON.parse(fs.readFileSync(path.join(app, "content", f)));
const { mergeCatalog } = await import(path.join(app, "lib/curriculum.ts"));
const { buildLessonScript } = await import(path.join(app, "lib/lesson-engine.ts"));
const curr = rd("curriculum.json");
const { catalog: cat, lesson: lessonOf } = mergeCatalog(rd("published.json"), curr, rd("sourced-lessons.json"));
const strip = (s) => String(s || "").normalize("NFC").replace(/[֑-ׇ]/g, "");
const words = (s) => strip(s).split(/[^א-ת'׳"״]+/).filter(Boolean);
// слово известно, если оно само или без приставок (ו ה ש ב ל מ כ) уже встречалось
const known = (set, w) => { for (let i = 0; i < 3 && w.length - i >= 2; i++) { if (set.has(w.slice(i))) return true; if (!"והשבלמכ".includes(w[i])) break; } return false; };

const poolFor = (level) => {
  const stage = curr.stages.find((s) => (s.id === "upper" ? "vocab1" : s.id) === level);
  if (!stage) return [];
  return stage.lessons.flatMap((l) => l.items).map((id) => curr.items[id]).filter((i) => i && i.t !== "d" && i.t !== "v")
    .map((i) => ({ lemma: i.he, pointed: i.p, unpointed: i.he, en: i.en, ru: i.ru }));
};

const groups = new Map();
for (const l of cat.lessons) if (l.kind !== "exam" && l.kind !== "checkpoint") {
  if (!groups.has(l.level)) groups.set(l.level, []);
  groups.get(l.level).push(l);
}
const order = ["starter", "beginner", "elementary", "intermediate", "upper", "vocab1", "slang", "idioms", "advanced", "literary", "fluent"];
const seenWords = new Set();
const glossOwners = new Map(); // ru-перевод -> слова курса
const summary = {};
for (const level of order) {
  const lessons = groups.get(level) || [];
  const pool = poolFor(level);
  const sum = (summary[level] = { lessons: 0, noScript: 0, items: 0, typed: 0, picture: 0, padded: 0, newCards: 0, examples: 0, longEx: 0, unknownShare: 0, noExample: 0, sameGloss: 0, kinds: {} });
  const lines = [];
  const examples = [];
  for (const stub of lessons) {
    const spec = lessonOf(stub.slug) || stub;
    const vocab = spec.vocabulary || [];
    const sc = buildLessonScript({ slug: spec.slug, level: spec.level, kind: spec.kind, theme: spec.theme, vocabulary: vocab, exercises: spec.exercises }, { pool: pool.length ? pool : lessons.flatMap((x) => x.vocabulary || []).slice(0, 120) });
    sum.lessons++;
    if (!sc) sum.noScript++;
    for (const c of sc || []) {
      sum.items++;
      const labels = c.kind === "matchPairs" ? Object.values(c.labels || {}) : (c.choices || []).map((x) => x.label).filter(Boolean);
      const ruL = labels.map((x) => String(x.ru || "").trim().toLowerCase()).filter(Boolean);
      if (new Set(ruL).size !== ruL.length) sum.dupOption = (sum.dupOption || 0) + 1;
      if (c.kind === "freeInput") {
        const g = String(c.translation?.ru || c.prompt?.ru || "");
        if (/[;,]/.test(g)) sum.typedMultiGloss = (sum.typedMultiGloss || 0) + 1;
      }
      sum.kinds[c.kind] = (sum.kinds[c.kind] || 0) + 1;
      if (c.kind === "freeInput") sum.typed++;
      if (c.kind === "describe_picture") sum.picture++;
      if (c.id.includes(":again:")) sum.padded++;
    }
    const rows = vocab.filter((v) => v.kind !== "line" && v.kind !== "verse");
    const fresh = rows.filter((v) => !seenWords.has(strip(v.unpointed || v.lemma)));
    sum.newCards += fresh.length;
    for (const v of vocab) for (const w of words(v.unpointed || v.pointed || v.lemma)) seenWords.add(w);
    for (const v of rows) seenWords.add(strip(v.unpointed || v.lemma));
    const ru = rows.map((v) => String(v.ru || "").trim().toLowerCase());
    if (new Set(ru).size !== ru.length) sum.sameGloss++;
    for (const v of rows) {
      const g = String(v.ru || "").trim().toLowerCase();
      if (g) (glossOwners.get(g) || glossOwners.set(g, new Set()).get(g)).add(strip(v.unpointed || v.lemma));
      if (!v.example_he) { sum.noExample++; continue; }
      const toks = words(v.example_he);
      sum.examples++;
      if (toks.length > 7) sum.longEx++;
      const unknown = toks.filter((w) => !known(seenWords, w));
      sum.unknownShare += unknown.length / (toks.length || 1);
      examples.push([spec.slug, strip(v.unpointed || v.lemma), toks.length, unknown.length, v.example_he, v.example_ru || ""].join("\t"));
    }
    const shown = vocab.filter((v) => v.kind !== "line" || vocab.length <= 8).map((v) => `${v.unpointed || v.pointed || v.lemma}=${v.ru || v.en}`);
    lines.push(`${spec.slug.replace(/^src-/, "")} [${spec.theme || spec.title?.ru || ""}] ${shown.join("; ")}`);
  }
  if (sum.examples) sum.unknownShare = +(sum.unknownShare / sum.examples).toFixed(2);
  fs.writeFileSync(path.join(out, `words-${level}.txt`), lines.join("\n") + "\n");
  fs.writeFileSync(path.join(out, `examples-${level}.tsv`), examples.join("\n") + "\n");
}
const dup = [...glossOwners].filter(([, s]) => s.size > 1);
summary.course = { glossSharedByTwoWords: dup.length, wordsAffected: dup.reduce((n, [, s]) => n + s.size, 0) };
fs.writeFileSync(path.join(out, "same-gloss.tsv"), dup.map(([g, s]) => `${g}\t${[...s].join(", ")}`).join("\n") + "\n");
fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
