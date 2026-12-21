/**
 * Audit: which Hebrew words a lesson's tasks use, compared with the words the lesson declares
 * and the words the learner has already met on the path. Read-only.
 *
 *   node --experimental-strip-types --experimental-detect-module \
 *     --import ./packages/grading/test/hermes-env.mjs scripts/audit-lesson-words.ts [--json out.json] [--level elementary]
 *
 * It rebuilds each script the way apps/mobile/lib/local-api.ts does (pool, review words, extras).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mergeCatalog, type Catalog, type Curriculum } from "../apps/mobile/lib/curriculum.ts";
import { buildLessonScript, type LessonChallenge } from "../apps/mobile/lib/lesson-engine.ts";
import { makeWordGate } from "../apps/mobile/lib/lesson-words.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../apps/mobile/content");
const read = (name: string) => JSON.parse(readFileSync(join(root, name), "utf8"));
const published = read("published.json") as Catalog;
const data = read("curriculum.json") as Curriculum;
const sourced = read("sourced-lessons.json");
const topic = read("topic-lessons.json");
const merged = mergeCatalog(published, data, { ...sourced, lessons: [...sourced.lessons, ...(topic.lessons || [])] });
const { catalog } = merged;

type Row = Record<string, any>;
const GATE = new Set<string>((catalog as any).gateKinds || []);
const isGate = (kind?: string) => GATE.has(kind || "lesson");
const EDGE = /^[\s.,!?;:"'״׳()[\]«»“”„—–-]+|[\s.,!?;:"'״׳()[\]«»“”„—–-]+$/g;
const plain = (s: string) => s.replace(/[֑-ׇ]/g, "");
const HE = /[֐-׿]/;
/** Function words. They make a phrase a phrase and are never taught as a card. Rule proposed in the plan. */
const SERVICE = new Set(
  ("אני אתה את אתם אתן הוא היא אנחנו הם הן זה זאת זו אלה אלו מה מי איפה למה מתי איך לא כן אין יש של את עם על אל מן מ ב ל כ ו ה ש כי אם או גם רק עוד כבר מאוד כל אבל לי לך לו לה לנו לכם להם בי בך בו בה בנו אותי אותך אותו אותה אותנו הנה פה שם כאן עכשיו היה הייתי היינו יהיה").split(" "),
);
const toks = (s: unknown): string[] =>
  typeof s === "string" && HE.test(s)
    ? s.replace(/[\u05BE]/g, " ").split(/\s+/).map((t) => plain(t.replace(EDGE, ""))).filter((t) => t && HE.test(t))
    : [];
const rowHe = (r: Row) => plain(String(r.unpointed || r.lemma || ""));

const args = process.argv.slice(2);
const only = args.includes("--level") ? args[args.indexOf("--level") + 1] : null;
const jsonOut = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;
/** --strict: build scripts as with the lessonStrictWords flag on. */
const strict = args.includes("--strict");

// curriculum levels are stubs in catalog.lessons; the words come from merged.lesson(slug), as in local-api.ts
const lessons = (catalog.lessons as Array<Row>).map((l) => (merged.lesson(l.slug) as Row | undefined) || l);
const bySlug = new Map(lessons.map((l) => [l.slug, l]));
const lessonBySlug = (slug: string) => bySlug.get(slug);
const levelOrder = (catalog.levels as Array<{ id: string }>).map((l) => l.id);
const ordered = lessons
  .map((l, at) => ({ l, at }))
  .filter(({ l }) => !isGate(l.kind) && l.kind !== "exam")
  .sort((a, b) => levelOrder.indexOf(a.l.level) - levelOrder.indexOf(b.l.level) || a.at - b.at)
  .map(({ l }) => l);
const gate = makeWordGate(lessons as never, levelOrder, isGate, read("spelling-variants.json"));
const declaredOf = (l: Row) => new Set((l.vocabulary || []).flatMap((r: Row) => toks(r.lemma).concat(toks(r.unpointed), toks(r.pointed))));

// pool and review as in local-api.ts
const stageData = data as any;
function poolFor(level: string, slug: string): Row[] {
  const stage = stageData.stages.find((s: Row) => s.id === level);
  const out: Row[] = [];
  if (!stage) return out;
  for (const l of stage.lessons) {
    if (l.slug === slug) continue;
    for (const id of l.items) {
      const it = stageData.items[id];
      if (!it || it.t === "d" || it.t === "v") continue;
      out.push({ lemma: it.he, pointed: it.p, unpointed: it.he, en: it.en, ru: it.ru, uk: it.uk || null, translit: it.tr || null, pos: it.pos || null });
    }
  }
  return out;
}
function reviewWords(spec: Row): Row[] {
  const row = lessons.filter((i) => i.level === spec.level && i.kind !== "exam" && !isGate(i.kind));
  const at = row.findIndex((i) => i.slug === spec.slug);
  if (at < 1) return [];
  const [near, far] = [1, 3].map((back) => {
    const earlier = row[at - back];
    const words = (earlier ? lessonBySlug(earlier.slug)?.vocabulary || [] : []).filter((w: Row) => w.kind !== "line" && w.kind !== "verse");
    const turn = words.length ? (at + back) % words.length : 0;
    return [...words.slice(turn), ...words.slice(0, turn)] as Row[];
  });
  return Array.from({ length: Math.max(near.length, far.length) }, (_, i) => [near[i], far[i]]).flat().filter(Boolean);
}
const family: Record<string, any[]> = {};
for (const l of lessons) for (const r of l.vocabulary || []) {
  if (!r.root || !r.lemma) continue;
  const he = String(r.pointed || r.lemma);
  (family[String(r.root)] ||= []);
  if (!family[String(r.root)].some((e) => e.he === he)) family[String(r.root)].push({ he, translit: r.translit || null, label: { en: String(r.en || ""), ru: String(r.ru || "") } });
}
const slang = Object.values(stageData.items as Record<string, Row>).filter((i) => i.t === "s").map((i) => ({ he: i.he, pointed: i.p, translit: i.tr || null, en: i.en, ru: i.ru, uk: i.uk || null }));

/** Every Hebrew string a learner can see in a challenge. */
function visible(c: LessonChallenge): string[] {
  const out: unknown[] = [c.hebrewClean, c.hebrewNikud, c.example?.he, c.shoresh, c.slang?.he, c.cloze?.before, c.cloze?.after, ...(c.bank || []), ...(c.solution || []), ...(c.left || []), ...(c.right || []), ...(c.choices || []).map((x) => x.he), ...(c.lines || []).map((x) => x.he), ...(c.shoreshFamily || []).map((x) => x.he)];
  return out.filter((v): v is string => typeof v === "string");
}

/** The word a challenge asks about: its prompt word, answer or sentence. Wrong options do not count. */
function targets(c: LessonChallenge): string[] {
  const out: unknown[] = [c.hebrewClean, c.lexemeId, ...(c.accepted || []), ...(c.solution || []), c.example?.he, ...(c.left || []), ...(c.lines || []).map((x) => x.he), c.cloze?.before, c.cloze?.after];
  return out.filter((v): v is string => typeof v === "string").flatMap(toks);
}
const priorSet = new Set<string>();
const report: Row[] = [];
for (const spec of ordered) {
  const declared = declaredOf(spec);
  const hasList = (spec.vocabulary || []).length > 0;
  if (!hasList) { if (!only || spec.level === only) report.push({ slug: spec.slug, level: spec.level, declared: 0, challenges: 0, noList: true }); continue; }
  if (only && spec.level !== only) { for (const t of declared) priorSet.add(t); continue; }
  const script = buildLessonScript(
    { slug: spec.slug, level: spec.level, kind: spec.kind, theme: spec.theme, vocabulary: spec.vocabulary, exercises: spec.exercises },
    { pool: poolFor(spec.level, spec.slug), slang: slang as any, family, review: reviewWords(spec) as any, allowed: strict ? gate(spec.slug) || undefined : undefined },
  );
  if (script && process.env.DUMP === spec.slug) script.forEach((c, i) => console.log(i, c.id, c.kind, c.direction || "", (targets(c) as string[]).slice(0, 4).join("|")));
  // A form with a short prefix of a known word (בבית for בית) counts as known, as in the app.
  const okHere = gate(spec.slug);
  if (script) {
    const foreign = new Map<string, number>();
    const perWord = new Map<string, number[]>(); // declared word -> challenge indexes where it is the target
    script.forEach((c, i) => {
      const here = new Set(targets(c));
      for (const t of new Set(visible(c).flatMap(toks))) if (!declared.has(t) && !priorSet.has(t) && t.length > 1 && !(okHere && okHere(t))) foreign.set(t, (foreign.get(t) || 0) + 1);
      for (const t of here) {
        if (declared.has(t) && !SERVICE.has(t)) (perWord.get(t) || perWord.set(t, []).get(t)!).push(i);
      }
    });
    const content = [...foreign.keys()].filter((t) => !SERVICE.has(t));
    let maxCount = 0, maxRun = 0, worst = "";
    for (const [w, idx] of perWord) {
      let run = 1, best = 1;
      for (let k = 1; k < idx.length; k++) { run = idx[k] === idx[k - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }
      if (idx.length > maxCount) { maxCount = idx.length; worst = w; }
      maxRun = Math.max(maxRun, best);
    }
    report.push({ slug: spec.slug, level: spec.level, declared: declared.size, challenges: script.length, foreignAll: foreign.size, foreignContent: content.length, foreignWords: content, service: foreign.size - content.length, maxCount, maxRun, worst });
  } else report.push({ slug: spec.slug, level: spec.level, declared: declared.size, challenges: 0, skipped: true });
  for (const t of declared) priorSet.add(t);
}

const levels = [...new Set([...levelOrder, ...report.map((r) => r.level)])].filter((l) => report.some((r) => r.level === l));
console.log("level | lessons | with foreign (any) | with foreign content | no list | max count>=6 | max count>=7 | max run>=2");
let total = 0;
for (const lv of levels) {
  const r = report.filter((x) => x.level === lv && !x.skipped && !x.noList);
  total += r.length;
  console.log([lv, r.length, r.filter((x) => x.foreignAll).length, r.filter((x) => x.foreignContent).length, report.filter((x) => x.level === lv && x.noList).length, r.filter((x) => x.maxCount >= 6).length, r.filter((x) => x.maxCount >= 7).length, r.filter((x) => x.maxRun >= 2).length].join(" | "));
}
console.log("total audited:", total, "| clean (no foreign content, no foreign at all):", report.filter((x) => !x.skipped && !x.noList && !x.foreignAll).length);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(report, null, 1));
