/** Local check for a free picture description. No network: keyword stems against the learner's text. */

import { stripNiqqud } from "../../hebrew-text/src/index.ts";

const FINALS: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
const PREFIXES = new Set(["ו", "ה", "ב", "ל", "מ", "כ", "ש"]);
const SUFFIXES = ["ים", "ות", "ה", "ת", "י"];

export type DescribeGrade = {
  result: "correct" | "almost" | "incorrect";
  /** Target keywords found in the answer (as given in `targetKeywordsHe`). */
  hits: string[];
  missing: string[];
  /** Answer tokens that matched a target keyword, or a word of the lesson. Used for highlighting. */
  usedTokens: string[];
  usedLessonWords: string[];
  need: number;
  score: number;
};

export function describeTokens(text: string): string[] {
  return stripNiqqud(text)
    .replace(/[​-‏‪-‮⁦-⁩﻿]/g, "")
    .split(/[^א-ת׳״'"]+/)
    .filter((t) => /[א-ת]/.test(t));
}

/** Comparable stem: sofit letters folded, up to two clitic prefixes and one ending removed. */
export function stemHebrew(word: string): string {
  let w = [...stripNiqqud(word)].map((c) => FINALS[c] || c).join("").replace(/[׳״'"]/g, "");
  for (let i = 0; i < 2 && w.length > 3 && PREFIXES.has(w[0]); i++) w = w.slice(1);
  for (const suf of SUFFIXES) {
    const s = [...suf].map((c) => FINALS[c] || c).join("");
    if (w.length - s.length >= 2 && w.endsWith(s)) {
      w = w.slice(0, -s.length);
      break;
    }
  }
  return w;
}

function same(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 3 && long.startsWith(short) && long.length - short.length <= 2;
}

export function gradeDescription(answer: string, targetKeywords: string[], lessonWords: string[] = []): DescribeGrade {
  const tokens = describeTokens(answer);
  const stems = tokens.map(stemHebrew);
  const used = new Set<number>();
  const hits: string[] = [];
  const missing: string[] = [];
  for (const kw of targetKeywords) {
    const k = stemHebrew(kw);
    const at = stems.findIndex((s) => same(s, k));
    if (at >= 0) {
      hits.push(kw);
      used.add(at);
    } else missing.push(kw);
  }
  const lesson = new Set<string>();
  const lessonStems = lessonWords.flatMap((w) => describeTokens(w).map(stemHebrew)).filter((s) => s.length >= 2);
  stems.forEach((s, i) => {
    if (lessonStems.some((l) => same(s, l))) {
      used.add(i);
      lesson.add(tokens[i]);
    }
  });
  const need = Math.min(targetKeywords.length, Math.max(2, Math.ceil(targetKeywords.length / 3)));
  const enough = tokens.length >= 3;
  const result: DescribeGrade["result"] = enough && hits.length >= need ? "correct" : enough && hits.length >= 1 ? "almost" : "incorrect";
  return {
    result,
    hits,
    missing,
    usedTokens: [...used].sort((a, b) => a - b).map((i) => tokens[i]),
    usedLessonWords: [...lesson],
    need,
    score: targetKeywords.length ? Math.min(1, hits.length / need) : 0,
  };
}
