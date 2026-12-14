/**
 * Skip-ahead exams for sourced sections and whole levels.
 * Questions are built only from words already in those lessons. Passing opens the
 * lessons without marking them finished, and plants review cards at a normal first success.
 */
import { openedBefore } from "../content/exam-legacy.ts";
import { review as fsrsReview } from "./fsrs.ts";
import { today, type SrsCard } from "./offline-content.ts";
import { cardableRows, wordCardId, type VocabRow } from "./progress-core.ts";

export const SECTION_SIZE = 10;
export const EXAM_PASS = 0.8;
/** A failed exam can be opened again after this pause. */
export const EXAM_COOLDOWN_MS = 10 * 60 * 1000;

export type ExamScope = "section" | "level";

export type ExamRecord = {
  best: number;
  passed: boolean;
  attempts: number;
  retry_at: string | null;
};

export type ExamSource = {
  slug: string;
  level: string;
  kind?: string;
  vocabulary?: Array<Record<string, string | null | undefined>>;
};

export type ExamDescriptor = {
  slug: string;
  level: string;
  scope: ExamScope;
  title: Record<string, string>;
  /** Lessons that become available when this exam is passed. Gates are not included. */
  slugs: string[];
  vocabulary: Array<Record<string, string | null | undefined>>;
};

const LEVEL_NAME: Record<string, Record<string, string>> = {
  beginner: { en: "Alef", ru: "Алеф", he: "אלף", uk: "Алеф", es: "Álef", fr: "Alef" },
  elementary: { en: "Bet", ru: "Бет", he: "בית", uk: "Бет", es: "Bet", fr: "Bet" },
  intermediate: { en: "Gimel", ru: "Гимель", he: "גימל", uk: "Ґімель", es: "Guímel", fr: "Guimel" },
  upper: { en: "Dalet", ru: "Далет", he: "דלת", uk: "Далет", es: "Dálet", fr: "Dalet" },
};

const SECTION_TITLE: Record<string, (name: string, n: number) => string> = {
  en: (name, n) => `${name} final exam ${n}`,
  ru: (name, n) => `${name}: итоговый экзамен ${n}`,
  he: (name, n) => `${name}: מבחן סיום ${n}`,
  uk: (name, n) => `${name}: підсумковий іспит ${n}`,
  es: (name, n) => `${name}: examen final ${n}`,
  fr: (name, n) => `${name} : examen final ${n}`,
};

const LEVEL_TITLE: Record<string, (name: string) => string> = {
  en: (name) => `${name} level exam`,
  ru: (name) => `Экзамен уровня ${name}`,
  he: (name) => `מבחן רמה ${name}`,
  uk: (name) => `Іспит рівня ${name}`,
  es: (name) => `Examen de nivel ${name}`,
  fr: (name) => `Examen de niveau ${name}`,
};

function sourcedLessons(lessons: ExamSource[]): ExamSource[] {
  return lessons.filter((row) => row.kind !== "exam" && row.slug.startsWith("src-"));
}

/** How many misses still leave an 80% score possible. The next miss ends the exam. */
export function examBudget(total: number): number {
  if (total <= 0) return 0;
  return Math.floor(total * (1 - EXAM_PASS));
}

export function examFailedEarly(misses: number, total: number): boolean {
  return misses > examBudget(total);
}

export function examCooling(record: ExamRecord | undefined, now: number): boolean {
  if (!record || record.passed || !record.retry_at) return false;
  return Date.parse(record.retry_at) > now;
}

export function recordExam(prev: ExamRecord | undefined, accuracy: number, passed: boolean, now: number): ExamRecord {
  const keep = Boolean(prev?.passed || passed);
  return {
    best: Math.max(prev?.best || 0, accuracy),
    passed: keep,
    attempts: (prev?.attempts || 0) + 1,
    retry_at: keep ? null : new Date(now + EXAM_COOLDOWN_MS).toISOString(),
  };
}

function titleFor(level: string, scope: ExamScope, index: number): Record<string, string> {
  const name = LEVEL_NAME[level] || { en: level, ru: level, he: level, uk: level, es: level, fr: level };
  const out: Record<string, string> = {};
  for (const lang of Object.keys(scope === "level" ? LEVEL_TITLE : SECTION_TITLE)) {
    const label = name[lang] || name.en;
    out[lang] = scope === "level" ? LEVEL_TITLE[lang](label) : SECTION_TITLE[lang](label, index);
  }
  return out;
}

function wordKey(row: Record<string, string | null | undefined>): string {
  return String(row.unpointed || row.lemma || "");
}

function usable(row: Record<string, string | null | undefined> | undefined): boolean {
  if (!row) return false;
  const he = wordKey(row);
  return Boolean(he && row.en && row.ru);
}

/** Spread words across the lessons so a level exam is not only the first section. */
function sampleWords(lessons: ExamSource[], limit: number): Array<Record<string, string | null | undefined>> {
  const buckets = lessons.map((lesson) => (lesson.vocabulary || []).filter(usable));
  const seen = new Set<string>();
  const out: Array<Record<string, string | null | undefined>> = [];
  let guard = 0;
  while (out.length < limit && guard < limit * 4) {
    let added = false;
    for (const bucket of buckets) {
      const row = bucket.shift();
      if (!row) continue;
      const key = wordKey(row);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(row);
      added = true;
      if (out.length >= limit) break;
    }
    if (!added) break;
    guard += 1;
  }
  return out;
}

function chunks(rows: ExamSource[]): ExamSource[][] {
  const groups: ExamSource[][] = [];
  for (let i = 0; i < rows.length; i += SECTION_SIZE) groups.push(rows.slice(i, i + SECTION_SIZE));
  if (groups.length >= 2 && groups[groups.length - 1].length < 4) {
    const tail = groups.pop();
    if (tail) groups[groups.length - 1].push(...tail);
  }
  return groups;
}

/** One final exam per section of sourced lessons, plus one exam for each level that has them. */
export function examsFor(lessons: ExamSource[]): ExamDescriptor[] {
  const byLevel = new Map<string, ExamSource[]>();
  for (const row of sourcedLessons(lessons)) {
    const list = byLevel.get(row.level) || [];
    list.push(row);
    byLevel.set(row.level, list);
  }
  const out: ExamDescriptor[] = [];
  for (const [level, rows] of byLevel) {
    const levelSlugs = lessons
      .filter((row) => row.level === level && row.kind !== "checkpoint" && row.kind !== "boss" && row.kind !== "legendary" && row.kind !== "exam")
      .map((row) => row.slug);
    const vocabulary = sampleWords(rows.map((row) => ({ ...row, vocabulary: [...(row.vocabulary || [])] })), 48);
    if (vocabulary.length >= 12) {
      out.push({
        slug: `exam-${level}`,
        level,
        scope: "level",
        title: titleFor(level, "level", 0),
        slugs: levelSlugs,
        vocabulary,
      });
    }
    chunks(rows).forEach((group, index) => {
      const seen = new Set<string>();
      const vocabulary: Array<Record<string, string | null | undefined>> = [];
      for (const lesson of group) {
        for (const row of lesson.vocabulary || []) {
          if (!usable(row)) continue;
          const key = wordKey(row);
          if (seen.has(key)) continue;
          seen.add(key);
          vocabulary.push(row);
        }
      }
      if (vocabulary.length < 12) return;
      out.push({
        slug: `exam-${level}-${index + 1}`,
        level,
        scope: "section",
        title: titleFor(level, "section", index + 1),
        slugs: group.map((lesson) => lesson.slug),
        vocabulary,
      });
    });
  }
  return out;
}

export function examBySlug(lessons: ExamSource[], slug: string): ExamDescriptor | undefined {
  return examsFor(lessons).find((exam) => exam.slug === slug);
}

/** Lessons a passed exam opens. A passed level exam covers its sections too. */
export function waivedSlugs(exams: Record<string, ExamRecord> | undefined, lessons: ExamSource[]): Set<string> {
  const out = new Set<string>();
  if (!exams) return out;
  for (const exam of examsFor(lessons)) {
    if (!exams[exam.slug]?.passed) continue;
    for (const slug of exam.slugs) out.add(slug);
  }
  // Lessons have moved between sections since some exams were passed: nothing closes again.
  for (const [id, record] of Object.entries(exams)) {
    if (record.passed) for (const slug of openedBefore(id)) out.add(slug);
  }
  return out;
}

/**
 * First success, due today, not an easy long interval.
 * Cards the learner already has are left alone. Lessons are not marked finished.
 */
export function seedExamWords(session: { srs?: Record<string, SrsCard> }, rows: VocabRow[], day = today()): number {
  session.srs = session.srs || {};
  let added = 0;
  for (const row of cardableRows(rows)) {
    const id = wordCardId(String(row.lemma || ""));
    if (!id || session.srs[id]) continue;
    const { state } = fsrsReview(undefined, 3, day);
    const prompt: Record<string, unknown> = { he: row.pointed || row.lemma, translit: row.translit || null };
    for (const lang of ["en", "ru", "uk", "es", "fr", "he"]) if (row[lang]) prompt[lang] = row[lang];
    session.srs[id] = {
      id,
      kind: "word",
      prompt,
      accepted: [String(row.unpointed || row.lemma || "")],
      step: 1,
      due_day: day,
      fsrs: state,
    };
    added += 1;
  }
  return added;
}
