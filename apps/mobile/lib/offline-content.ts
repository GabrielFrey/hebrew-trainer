/** Pure, dependency-free offline data for tabs when the API is unreachable (testable in Node). */
import { review as fsrsReview, type FsrsState, type Rating } from "./fsrs.ts";

export type SrsCard = {
  id: string;
  kind: string;
  prompt: Record<string, unknown>;
  accepted: string[];
  /** Legacy fixed-step index (kept for old progress; FSRS state below drives scheduling). */
  step: number;
  due_day: string;
  fsrs?: FsrsState;
};

/** Legacy ladder, shown only for cards created before FSRS. */
export const SRS_STEPS = [1, 3, 7, 14, 30];

export type AlphabetData = {
  letters: Array<{
    id: string;
    glyph: string;
    final: string | null;
    name_he: string;
    name: Record<string, string>;
    translit: string;
    sound: Record<string, string>;
    example: { he: string; translit: string; gloss: Record<string, string> };
    l10n_status: Record<string, string>;
  }>;
  finals: Array<{ glyph: string; base: string; id: string }>;
  variants: Array<{ id: string; pair: string[]; sound: Record<string, string>; translit: string[] }>;
};

/** Full alphabet: 22 letters, 5 final forms, dagesh/shin-sin variants (data from the legacy gold layer). */
export function offlineAlphabet(data: AlphabetData) {
  return {
    print: data.letters.map((l) => ({ ...l, name_en: l.name.en })),
    finals: data.finals,
    variants: data.variants,
    cursive_note: "Cursive forms: font not bundled yet, print forms shown.",
    lookalikes: [["ב", "כ"], ["ד", "ר"], ["ה", "ח", "ת"], ["ו", "ז", "ן"], ["ס", "ם"]],
  };
}

export function today(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return today(new Date(y, m - 1, d + n));
}

/** Due cards, most overdue first. */
export function dueCards(cards: Record<string, SrsCard>, day = today()): SrsCard[] {
  return Object.values(cards)
    .filter((c) => c.due_day <= day)
    .sort((a, b) => (a.due_day < b.due_day ? -1 : a.due_day > b.due_day ? 1 : 0));
}

/**
 * FSRS-4.5 scheduling. `outcome` is a boolean (right/wrong) or an FSRS rating 1–4.
 * Wrong: due tomorrow. A legacy card without FSRS state starts from its first review.
 */
export function scheduleCard(card: SrsCard, outcome: boolean | Rating, day = today()): SrsCard {
  const rating: Rating = typeof outcome === "boolean" ? (outcome ? 3 : 1) : outcome;
  const { state, interval } = fsrsReview(card.fsrs, rating, day);
  const step = rating === 1 ? 0 : Math.min(card.step + 1, SRS_STEPS.length - 1);
  return { ...card, step, fsrs: state, due_day: addDays(day, interval) };
}

export function offlinePractice(
  done: Record<string, number>,
  cards: Record<string, SrsCard>,
  hearts: number,
  day = today(),
  /** Results outlive lessons: a section exam disappears when its level gets shorter. */
  exists: (slug: string) => boolean = () => true,
) {
  return {
    due_cards: dueCards(cards, day).length,
    weak_lessons: Object.entries(done)
      .filter(([, acc]) => (acc || 0) < 1)
      .map(([slug]) => slug)
      .filter(exists)
      .slice(0, 8),
    hearts,
  };
}

export type DailyXp = { day: string; xp: number };

/** Daily goal bookkeeping (main-branch pattern): XP resets when the calendar day changes. */
export function addDailyXp(state: DailyXp | undefined, xp: number, day = today()): DailyXp {
  const base = state && state.day === day ? state.xp : 0;
  return { day, xp: base + Math.max(0, xp) };
}

export function dailyXp(state: DailyXp | undefined, day = today()): number {
  return state && state.day === day ? state.xp : 0;
}

/** Human-readable correct answer for the feedback sheet (main-branch pattern). */
export function expectedAnswer(exercise: Record<string, unknown>, accepted: string[], lang: string): string | null {
  if (!accepted.length) return null;
  const type = String(exercise.type || "");
  if (type === "order_rtl" || type === "tiles") return accepted.join(accepted.every((x) => [...x].length === 1) ? "" : " ");
  const choices = exercise.choices as Array<Record<string, string>> | undefined;
  if (choices) {
    const c = choices.find((row) => row.id === accepted[0]);
    if (c) return c[lang] || c.en || c.he || c.id;
  }
  if (type === "match" || type === "match_tap") return null;
  return accepted[0];
}
