/**
 * What to repeat and how hard to ask it. Pure: works on the cards already stored on the device and adds
 * no fields to them, so saved progress keeps its shape.
 */
import { retrievability, type FsrsState } from "./fsrs.ts";

export type ReviewCard = { id: string; kind: string; step: number; due_day: string; fsrs?: FsrsState };

/** Choose from four, then build from letter tiles, then type on the full keyboard. */
export type ReviewMode = "choose" | "tiles" | "type";

/** `step` grows with each right answer and drops to 0 after a wrong one. */
export function reviewMode(card: ReviewCard): ReviewMode {
  if (card.kind !== "word") return "type";
  if (card.step <= 0) return "choose";
  return card.step <= 2 ? "tiles" : "type";
}

function memory(card: ReviewCard, day: string): number {
  if (!card.fsrs) return 1;
  const elapsed = (Date.parse(day) - Date.parse(card.fsrs.last)) / 86_400_000;
  return retrievability(Number.isFinite(elapsed) ? elapsed : 0, card.fsrs.s);
}

/**
 * Word cards for the start of a lesson: due ones first (oldest day first), then words that were
 * answered wrong before and are fading. A word that is neither is left alone until its day comes.
 */
export function pickReview<T extends ReviewCard>(cards: T[], day: string, exclude: Set<string>, max: number): T[] {
  const words = cards.filter((card) => card.kind === "word" && !exclude.has(card.id));
  const due = words
    .filter((card) => card.due_day <= day)
    .sort((a, b) => a.due_day.localeCompare(b.due_day) || memory(a, day) - memory(b, day) || a.id.localeCompare(b.id));
  const weak = words
    .filter((card) => card.due_day > day && (card.fsrs?.lapses || 0) > 0 && memory(card, day) < 0.95)
    .sort((a, b) => memory(a, day) - memory(b, day) || a.id.localeCompare(b.id));
  return [...due, ...weak].slice(0, max);
}

type Asked = { id: string; graded: boolean; lexemeId?: string };

/**
 * Which word cards a finished lesson should reschedule, and whether each was right. Only first tries
 * count. A wrong answer brings the word back tomorrow; a right one counts only when the word was due,
 * so lessons do not push cards far ahead.
 */
export function lessonOutcomes(
  cards: Record<string, ReviewCard & { accepted: string[] }>,
  script: Asked[],
  first: Record<string, string>,
  day: string,
): Map<string, boolean> {
  const bare = (value: string) => value.replace(/[\u0591-\u05C7]/g, "");
  const wordIds = new Map<string, string>();
  for (const [id, card] of Object.entries(cards)) if (card.kind === "word") wordIds.set(bare(String(card.accepted[0] || "")), id);
  const results = new Map<string, boolean>();
  for (const item of script) {
    const tried = first[item.id];
    const id = item.graded && tried ? wordIds.get(bare(item.lexemeId || "")) : undefined;
    if (id) results.set(id, (results.get(id) ?? true) && tried === "correct");
  }
  for (const [id, right] of results) if (right && cards[id].due_day > day) results.delete(id);
  return results;
}
