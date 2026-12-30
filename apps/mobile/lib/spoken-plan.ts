/**
 * Which phrase each lesson asks to say aloud. Pure: no React Native imports.
 *
 * A lesson with a phrase of its own uses it. Any other lesson from Bet on repeats a phrase from a lesson the
 * learner has already been through, the one not heard for the longest time. Taken from the course order, not from
 * the learner's history, so a lesson is the same after a restart.
 */
import { SOFT_LEVELS, phrasesFrom, type EngineLesson, type LessonChallenge } from "./lesson-engine.ts";

type Level = { id: string; opensAfter?: string; section?: boolean };

/** Learners moving to Israel get slang right after Alef, so it may lean on nothing later than that. */
const EARLIEST: Record<string, string> = { slang: "beginner" };

/** The levels surely behind a learner who is in `level`: the one that opens it, the one that opens that, and so on. */
function levelsBefore(level: string, levels: Level[]): Set<string> {
  const out = new Set<string>();
  let at = levels.findIndex((row) => row.id === level);
  while (at > 0) {
    const opener = EARLIEST[levels[at].id] || levels[at].opensAfter || levels.slice(0, at).reverse().find((row) => !row.section)?.id;
    if (!opener || out.has(opener)) break;
    out.add(opener);
    at = levels.findIndex((row) => row.id === opener);
  }
  return out;
}

export function makeSpokenPlan(
  lessons: EngineLesson[],
  levels: Level[],
  allowed: (slug: string) => ((token: string) => boolean) | undefined,
): Map<string, LessonChallenge> {
  const plan = new Map<string, LessonChallenge>();
  const met: Array<{ level: string; phrase: LessonChallenge; used: number }> = [];
  let turn = 0;
  for (const { id: level } of levels) {
    const before = levelsBefore(level, levels).add(level);
    for (const lesson of lessons) {
      if (lesson.level !== level || lesson.kind === "exam") continue;
      turn += 1;
      const [own] = phrasesFrom([lesson], allowed, 1);
      if (own) {
        const same = met.find((item) => item.level === level && item.phrase.hebrewClean === own.hebrewClean);
        if (same) same.used = turn;
        else met.push({ level, phrase: own, used: turn });
      }
      if (SOFT_LEVELS.has(level)) continue;
      if (own) {
        plan.set(lesson.slug, own);
        continue;
      }
      const old = met.filter((item) => before.has(item.level)).sort((a, b) => a.used - b.used)[0];
      if (!old) continue;
      old.used = turn;
      plan.set(lesson.slug, { ...old.phrase, id: `v2:${lesson.slug}:pronounce:1` });
    }
  }
  return plan;
}
