/** Pure path + placement logic (no React Native imports) so it runs under node:test. */
import type { PathNode, PathStage, User } from "./api";
import type { LocalSession } from "./session";
import { review as fsrsReview } from "./fsrs.ts";
import { today } from "./offline-content.ts";
import { courseLevelId } from "./level-choice.ts";
import { cardableRows, stageOverrides, wordCardId } from "./progress-core.ts";
import { examsFor, waivedSlugs, type ExamRecord } from "./section-exam.ts";

/** Per-learner stage openers, e.g. { slang: "beginner" } for learners moving to Israel. */
export type Overrides = Record<string, string>;

export type PathCatalog = {
  gateKinds: string[];
  lessons: Array<{
    slug: string;
    title: Record<string, string>;
    track: string;
    level: string;
    kind: string;
    prerequisites: string[];
    vocabulary?: Array<Record<string, string | null | undefined>>;
    /** Added to the course after people had started it. */
    added?: boolean;
  }>;
  /** `opensAfter` names the stage whose gate opens this one (default: the previous main stage). Sections are side tracks. */
  levels: Array<{ id: string; ulpan: string; cefr: string; opensAfter?: string; section?: boolean }>;
  stageTitles: unknown;
  checkpointSlugs: unknown;
};

/** An ordinary lesson counts as finished, and opens the next one, from 60% right on the first try. */
export const LESSON_PASS = 0.6;
/** Stage tests and exams open a whole stage or section at once, so they ask for more. */
export const GATE_PASS = 0.8;

export function makePath(catalog: PathCatalog) {
const GATE = new Set(catalog.gateKinds);

/** The score a lesson, stage test or exam needs. A lesson result under a retired exam's id is still an exam. */
function passMark(slug: string): number {
  return isGate(lessonBySlug(slug)?.kind) || slug.startsWith("exam-") ? GATE_PASS : LESSON_PASS;
}

function passed(slug: string, done: Record<string, number>): boolean {
  return (done[slug] || 0) + 1e-9 >= passMark(slug);
}

type CatalogLesson = PathCatalog["lessons"][number];
const bySlug = new Map(catalog.lessons.map((row) => [row.slug, row]));

function isGate(kind?: string): boolean {
  return GATE.has(kind || "lesson");
}

function lessonBySlug(slug: string): CatalogLesson | undefined {
  return bySlug.get(slug);
}

function opener(stageId: string, overrides: Overrides = {}): string | null {
  const idx = catalog.levels.findIndex((row) => row.id === stageId);
  if (idx <= 0) return null;
  if (overrides[stageId] && catalog.levels.some((row) => row.id === overrides[stageId])) return overrides[stageId];
  const level = catalog.levels[idx];
  if (level.opensAfter) return level.opensAfter;
  for (let i = idx - 1; i >= 0; i--) if (!catalog.levels[i].section) return catalog.levels[i].id;
  return null;
}

function stageOpen(stageId: string, done: Record<string, number>, overrides: Overrides = {}): boolean {
  const idx = catalog.levels.findIndex((row) => row.id === stageId);
  if (idx <= 0) return true;
  const prev = opener(stageId, overrides);
  const gate = prev ? (catalog.checkpointSlugs as Record<string, string>)[prev] : undefined;
  if (!gate) return false;
  return passed(gate, done);
}

/** Stages whose gate-keeper is `stageId` (what passing its gate opens). */
function opensNext(stageId: string): string[] {
  return catalog.levels.filter((row) => opener(row.id) === stageId).map((row) => row.id);
}

function unlocked(slug: string, done: Record<string, number>, overrides: Overrides = {}, waived: Set<string> = new Set()): boolean {
  const spec = lessonBySlug(slug);
  if (!spec) return false;
  if (passed(slug, done)) return true;
  if (waived.has(slug)) return true;
  if (!stageOpen(spec.level, done, overrides)) return false;
  if (isGate(spec.kind) || spec.kind === "exam") return true;
  for (const prereq of spec.prerequisites || []) {
    if (passed(prereq, done)) continue;
    const prev = lessonBySlug(prereq);
    if (prev && prev.level !== spec.level && stageOpen(spec.level, done, overrides)) continue;
    return false;
  }
  return true;
}


function buildPath(session: LocalSession): { nodes: PathNode[]; stages: PathStage[]; current_slug: string | null } {
  const { done } = session;
  const ov = stageOverrides(session.user?.motivation);
  const titles = catalog.stageTitles as Record<string, Record<string, string>>;
  const waived = waivedSlugs(session.exams as Record<string, ExamRecord> | undefined, catalog.lessons);
  const nodes: PathNode[] = catalog.lessons.map((spec) => ({
    slug: spec.slug,
    title: spec.title,
    track: spec.track,
    level: spec.level,
    kind: spec.kind,
    unlocked: unlocked(spec.slug, done, ov, waived),
    completed: passed(spec.slug, done),
    accuracy: done[spec.slug],
    prerequisites: spec.prerequisites,
    status: "published",
  }));
  const stages: PathStage[] = catalog.levels.map((level) => {
    const published = nodes.filter((n) => n.level === level.id);
    const lessons = published.filter((n) => !isGate(n.kind) && n.kind !== "exam");
    const sourced = lessons.filter((node) => node.slug.startsWith("src-"));
    const other = lessons.filter((node) => !node.slug.startsWith("src-"));
    const exams = examsFor(catalog.lessons.filter((row) => row.level === level.id));
    const ordered: PathNode[] = [...other];
    const levelExam = exams.find((exam) => exam.scope === "level");
    const mainIds = catalog.levels.filter((row) => !row.section).map((row) => row.id);
    const placedAt = mainIds.indexOf(String(session.user?.level || ""));
    const stageAt = mainIds.indexOf(level.id);
    const open = stageOpen(level.id, done, ov) || (placedAt > stageAt && stageAt >= 0);
    const examNode = (exam: (typeof exams)[number]): PathNode => ({
      slug: exam.slug,
      title: exam.title,
      track: "vocabulary",
      level: exam.level,
      kind: "exam",
      unlocked: open,
      completed: passed(exam.slug, done),
      accuracy: done[exam.slug],
      prerequisites: [],
      status: "published",
      exam_scope: exam.scope,
    });
    if (levelExam) ordered.push(examNode(levelExam));
    for (const exam of exams.filter((exam) => exam.scope === "section")) {
      ordered.push(examNode(exam));
      for (const slug of exam.slugs) {
        const node = sourced.find((row) => row.slug === slug);
        if (node) ordered.push(node);
      }
    }
    if (!exams.length) ordered.push(...sourced);
    else {
      const placed = new Set(ordered.map((node) => node.slug));
      for (const node of sourced) if (!placed.has(node.slug)) ordered.push(node);
    }
    const checkpoint = published.find((n) => isGate(n.kind)) || {
      slug: (catalog.checkpointSlugs as Record<string, string>)[level.id] || `${level.id}-gate`,
      title: titles[level.id] || { en: level.id },
      track: "script",
      level: level.id,
      kind: "checkpoint",
      unlocked: false,
      completed: false,
      prerequisites: [],
      status: "planned",
    };
    const publishedTotal = lessons.length + (checkpoint.status === "published" ? 1 : 0);
    const completedN = lessons.filter((n) => n.completed).length + (checkpoint.completed ? 1 : 0);
    const opensAfter = opener(level.id, ov);
    return {
      id: level.id,
      ulpan: level.ulpan,
      cefr: level.cefr,
      title: titles[level.id] || { en: level.id },
      progress: { completed: completedN, published: publishedTotal },
      planned_count: 0,
      open,
      badge: session.badges.includes(level.id),
      nodes: ordered,
      checkpoint,
      ...(level.section ? { section: true } : {}),
      ...(opensAfter ? { opens_after: opensAfter } : {}),
    };
  });
  const trailOf = (list: PathStage[]) => list.flatMap((s) => [...s.nodes, s.checkpoint]);
  const main = trailOf(stages.filter((s) => !s.section));
  const all = trailOf(stages);
  // A lesson added to the course later does not send back a learner who has already moved past its level.
  const mainLevels = catalog.levels.filter((row) => !row.section).map((row) => row.id);
  const passedBy = (n: PathNode) => {
    if (!lessonBySlug(n.slug)?.added) return false;
    const gate = (catalog.checkpointSlugs as Record<string, string>)[n.level];
    return passed(gate, done) || mainLevels.indexOf(String(session.user?.level || "")) > mainLevels.indexOf(n.level);
  };
  const ready = (n: PathNode) => n.kind !== "exam" && n.status !== "planned" && n.unlocked && !n.completed && !passedBy(n);
  const current =
    main.find(ready)?.slug ||
    all.find(ready)?.slug ||
    [...main].reverse().find((n) => n.completed)?.slug ||
    main.find((n) => n.status !== "planned")?.slug ||
    null;
  return { nodes, stages, current_slug: current };
}

/** Words from lessons the placement credited, as FSRS cards. Existing cards are left as they are. */
function seedCreditedCards(session: LocalSession, stageIds: string[]) {
  const credited = new Set(stageIds);
  session.srs = session.srs || {};
  const day = today();
  for (const spec of catalog.lessons) {
    if (!credited.has(spec.level)) continue;
    if (!passed(spec.slug, session.done)) continue;
    for (const row of cardableRows(spec.vocabulary || [])) {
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
    }
  }
}

/**
 * Deterministic test-out: every main stage before `level` is marked passed (lessons + gate, badge),
 * so the path's current node lands on the first lesson of the placed stage. Sections stay untouched.
 * A lower level only changes the label. Finished lessons, badges and review cards stay.
 */
function applyPlacement(session: LocalSession, level: string) {
  const main = catalog.levels.filter((row) => !row.section);
  const ids = main.map((row) => row.id);
  const titles = catalog.stageTitles as Record<string, Record<string, string>>;
  const metaFor = (meta: (typeof main)[number]) => ({ id: meta.id, ulpan: meta.ulpan, cefr: meta.cefr, title: titles[meta.id] || { en: meta.ulpan } });
  // "Alef" is beginner. An unknown name must not fall through to stage 0 (Pre-Alef).
  const known = (value: string | undefined) => {
    const named = courseLevelId(value);
    if (named && ids.includes(named)) return named;
    if (value && ids.includes(value)) return value;
    return "";
  };
  const idx = ids.indexOf(known(level));
  if (idx < 0) {
    const current = ids.indexOf(known(session.user?.level));
    const meta = main[current >= 0 ? current : 0];
    if (current < 0 && meta) session.user = { ...session.user, level: meta.id as User["level"] };
    return metaFor(meta);
  }
  const gates = catalog.checkpointSlugs as Record<string, string>;
  const credited = ids.slice(0, idx);
  session.credited = session.credited || {};
  for (const stageId of credited) {
    for (const spec of catalog.lessons) {
      if (spec.level !== stageId) continue;
      if (passed(spec.slug, session.done)) continue;
      session.done[spec.slug] = 1;
      session.credited[spec.slug] = true;
    }
    const gate = gates[stageId];
    if (gate && !passed(gate, session.done)) {
      session.done[gate] = 1;
      session.credited[gate] = true;
    }
    if (!session.badges.includes(stageId)) session.badges.push(stageId);
  }
  session.credited_migrated = true;
  seedCreditedCards(session, credited);
  const meta = main[idx];
  session.user = { ...session.user, level: meta.id as User["level"] };
  return metaFor(meta);
}

/**
 * Older saves can show skipped levels as finished but locked. Credit the placement
 * signature (every lesson exactly 1), then fill any remaining gap below the chosen level.
 */
function repairSkippedLevels(session: LocalSession): boolean {
  if (session.credited_migrated) return false;
  session.credited = session.credited || {};
  const main = catalog.levels.filter((row) => !row.section);
  const ids = main.map((row) => row.id);
  const idx = ids.indexOf(String(session.user?.level || ""));
  let dirty = false;
  if (idx > 0) {
    const prior = new Set(ids.slice(0, idx));
    for (const stageId of prior) {
      const lessons = catalog.lessons.filter((spec) => spec.level === stageId);
      if (lessons.length && lessons.every((spec) => session.done[spec.slug] === 1)) {
        for (const spec of lessons) {
          if (session.credited[spec.slug]) continue;
          session.credited[spec.slug] = true;
          dirty = true;
        }
      }
    }
    for (const spec of catalog.lessons) {
      if (!prior.has(spec.level)) continue;
      if (passed(spec.slug, session.done)) continue;
      session.done[spec.slug] = 1;
      session.credited[spec.slug] = true;
      dirty = true;
    }
  }
  session.credited_migrated = true;
  return true || dirty;
}

  return { passMark, passed, isGate, lessonBySlug, stageOpen, opensNext, unlocked, buildPath, applyPlacement, repairSkippedLevels };
}
