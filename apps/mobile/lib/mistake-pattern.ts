/**
 * Which of the six existing mistake types a wrong answer shows, worked out on the lesson screen.
 * It only calls the existing classifiers (classifyTyped, patternFromRules) and follows the same rule
 * as the legacy submit path in local-api.ts. The device never has `accepted`, so the Hebrew to compare
 * with comes from the reply's `expected` or the form shown on screen. Pure: no React Native imports.
 */
import { classifyTyped, patternFromRules, type ErrorPattern } from "./progress-core.ts";

/** The legacy exercise types graded as typed text (same set as TEXT_TYPES in local-api.ts). */
export const TYPED_EXERCISES = new Set(["type_he", "listen_type", "typing", "type"]);

const HEBREW = /[א-ת]/;

function hebrewOrNull(value: string | null | undefined): string | null {
  return value && HEBREW.test(value) ? value : null;
}

/** lessonEngineV2. A typed answer is compared with the Hebrew in `expected`, else the form on screen. */
export function patternForChallenge(input: {
  kind: string;
  typed?: string;
  expected?: string | null;
  hebrewNikud?: string | null;
  hebrewClean?: string | null;
  ruleIds?: string[];
}): ErrorPattern | null {
  if (input.kind === "freeInput") {
    const target = hebrewOrNull(input.expected) || hebrewOrNull(input.hebrewNikud) || hebrewOrNull(input.hebrewClean);
    if (!target) return null;
    return classifyTyped(String(input.typed ?? ""), target)[0] ?? null;
  }
  return patternFromRules(input.ruleIds || []);
}

/** The legacy lesson screen, with the same branch as local-api.ts: typed Hebrew answers, else the rule ids. */
export function patternForExercise(input: {
  type: string;
  value?: string;
  answerMode?: string;
  expected?: string | null;
  ruleIds?: string[];
}): ErrorPattern | null {
  const target = hebrewOrNull(input.expected);
  if (TYPED_EXERCISES.has(input.type) && (input.answerMode ?? "he") === "he" && target) {
    return classifyTyped(String(input.value ?? ""), target)[0] ?? null;
  }
  return patternFromRules(input.ruleIds || []);
}
