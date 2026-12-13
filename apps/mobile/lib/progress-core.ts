/**
 * Pure learning-loop rules: streak, heart regeneration, daily goal, word cards,
 * error patterns and adaptive difficulty. No React Native imports (runs under node:test).
 */
import { addDays, today } from "./offline-content.ts";

// ---------- Streak ----------
/**
 * `last_day`: last calendar day with a finished lesson or review; `freeze_week`: ISO week the free weekly freeze was used;
 * `freezes`: freezes earned and kept (one per 7-day streak, at most MAX_FREEZES);
 * `saved`: a streak that just broke and can be restored by finishing COMEBACK_LESSONS lessons on `day`.
 */
export type StreakState = {
  count: number;
  last_day: string | null;
  freeze_week?: string | null;
  freezes?: number;
  saved?: { count: number; day: string; need: number } | null;
};

export const MAX_FREEZES = 2;
/** Lessons on the day a streak breaks that bring it back. */
export const COMEBACK_LESSONS = 2;
const COMEBACK_MIN_STREAK = 3;
/** A streak can be restored when the gap since the last practice is at most this many days. */
const COMEBACK_MAX_GAP = 4;

export function isoWeek(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export type StreakTouch = StreakState & {
  /** A missed day was covered by a freeze. */
  froze: boolean;
  /** A broken streak was just brought back. */
  restored: boolean;
  /** This lesson earned a stored freeze. */
  earned_freeze: boolean;
  /** Lessons still needed today to restore a broken streak (0 when nothing is pending). */
  comeback_need: number;
};

/** The persisted part of a touch result. */
export function storedStreak(s: StreakState): StreakState {
  return { count: s.count, last_day: s.last_day, freeze_week: s.freeze_week ?? null, freezes: s.freezes ?? 0, saved: s.saved ?? null };
}

/**
 * Practice happened on `day`.
 * - Same day: unchanged, except that a pending comeback counts this lesson and restores the old streak when done.
 * - Yesterday: +1, and every 7th day earns a stored freeze (max 2).
 * - One missed day: a stored freeze is used first, then the free weekly freeze; the streak survives and grows.
 * - Longer gap: it restarts at 1, but a streak of 3+ broken within 4 days can be restored by finishing one more lesson today.
 */
export function touchStreak(state: StreakState | undefined, day = today()): StreakTouch {
  const s: StreakState = state || { count: 0, last_day: null, freeze_week: null };
  const freezes = s.freezes ?? 0;
  const none = { froze: false, restored: false, earned_freeze: false, comeback_need: 0 };
  if (s.last_day === day) {
    const sv = s.saved;
    if (sv && sv.day === day) {
      const need = sv.need - 1;
      if (need <= 0) return { ...s, count: sv.count + 1, saved: null, ...none, restored: true };
      return { ...s, saved: { ...sv, need }, ...none, comeback_need: need };
    }
    return { ...s, ...none, comeback_need: 0 };
  }
  if (s.last_day && addDays(s.last_day, 1) === day) {
    const count = s.count + 1;
    const earned = count % 7 === 0 && freezes < MAX_FREEZES;
    return { ...s, count, last_day: day, freezes: freezes + (earned ? 1 : 0), saved: null, ...none, earned_freeze: earned };
  }
  const week = isoWeek(day);
  if (s.last_day && addDays(s.last_day, 2) === day && s.count > 0) {
    if (freezes > 0) return { ...s, count: s.count + 1, last_day: day, freezes: freezes - 1, saved: null, ...none, froze: true };
    if (s.freeze_week !== week) return { ...s, count: s.count + 1, last_day: day, freeze_week: week, saved: null, ...none, froze: true };
  }
  const canRestore = !!s.last_day && s.count >= COMEBACK_MIN_STREAK && addDays(s.last_day, COMEBACK_MAX_GAP + 1) >= day;
  const saved = canRestore ? { count: s.count, day, need: COMEBACK_LESSONS - 1 } : null;
  return { count: 1, last_day: day, freeze_week: s.freeze_week ?? null, freezes, saved, ...none, comeback_need: saved ? saved.need : 0 };
}

/** Streak to display today: still alive if practice was today, yesterday, or the day before with a freeze left. */
export function currentStreak(state: StreakState | undefined, day = today()): number {
  if (!state || !state.last_day) return 0;
  if (state.last_day === day || addDays(state.last_day, 1) === day) return state.count;
  if (addDays(state.last_day, 2) === day && ((state.freezes ?? 0) > 0 || state.freeze_week !== isoWeek(day))) return state.count;
  return 0;
}

// ---------- Hearts ----------
export const MAX_HEARTS = 5;
/** One heart comes back every 4 hours; a correct review in Practice also restores one. */
export const HEART_REGEN_MS = 4 * 60 * 60 * 1000;

export type HeartState = { hearts: number; updated_at: number };

export function regenHearts(state: HeartState, now = Date.now()): HeartState {
  if (state.hearts >= MAX_HEARTS) return { hearts: MAX_HEARTS, updated_at: now };
  const gained = Math.floor(Math.max(0, now - state.updated_at) / HEART_REGEN_MS);
  if (!gained) return state;
  const hearts = Math.min(MAX_HEARTS, state.hearts + gained);
  return { hearts, updated_at: hearts >= MAX_HEARTS ? now : state.updated_at + gained * HEART_REGEN_MS };
}

export function loseHeart(state: HeartState, now = Date.now()): HeartState {
  const cur = regenHearts(state, now);
  const startClock = cur.hearts >= MAX_HEARTS;
  return { hearts: Math.max(0, cur.hearts - 1), updated_at: startClock ? now : cur.updated_at };
}

export function gainHeart(state: HeartState, now = Date.now()): HeartState {
  const cur = regenHearts(state, now);
  return { hearts: Math.min(MAX_HEARTS, cur.hearts + 1), updated_at: cur.updated_at };
}

/** Milliseconds until the next heart, or null when full. */
export function nextHeartIn(state: HeartState, now = Date.now()): number | null {
  const cur = regenHearts(state, now);
  if (cur.hearts >= MAX_HEARTS) return null;
  return Math.max(0, cur.updated_at + HEART_REGEN_MS - now);
}

// ---------- Daily goal ----------
export const DAILY_GOALS = [1, 2, 3] as const;
export type DailyLessons = { day: string; lessons: number };

export function addDailyLesson(state: DailyLessons | undefined, day = today()): DailyLessons {
  return { day, lessons: (state && state.day === day ? state.lessons : 0) + 1 };
}

export function dailyLessons(state: DailyLessons | undefined, day = today()): number {
  return state && state.day === day ? state.lessons : 0;
}

// ---------- Word cards ----------
export type VocabRow = Record<string, string | null | undefined>;

const HEBREW = /[\u05D0-\u05EA]/g;

/** Vocabulary rows that become review cards: words, slang and idioms with a gloss (not single letters, lines or verses). */
export function cardableRows(rows: VocabRow[]): VocabRow[] {
  return rows.filter((r) => {
    if (r.kind === "line" || r.kind === "verse") return false;
    const lemma = String(r.lemma || "");
    return (lemma.match(HEBREW) || []).length >= 2 && Boolean(r.en);
  });
}

export function wordCardId(lemma: string): string {
  return `v:${lemma}`;
}

// ---------- Error patterns ----------
export type ErrorPattern = "final_forms" | "lookalike" | "soundalike" | "missing_letter" | "word_order" | "meaning";

const FINAL: Record<string, string> = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };
const LOOKALIKE = [["ב", "כ"], ["ד", "ר"], ["ה", "ח", "ת"], ["ו", "ז", "ן"], ["ס", "ם"], ["ג", "נ"], ["ע", "צ"]];
const SOUNDALIKE = [["א", "ע"], ["ח", "כ"], ["ט", "ת"], ["ק", "כ"], ["ס", "ש"], ["ו", "ב"]];

function letters(s: string): string[] {
  return (s.normalize("NFC").match(/[\u05D0-\u05EA]/g) || []) as string[];
}

function inGroup(groups: string[][], a: string, b: string): boolean {
  return groups.some((g) => g.includes(a) && g.includes(b));
}

/** What kind of mistake a typed Hebrew answer shows against the expected one (empty when unclear). */
export function classifyTyped(typed: string, expected: string): ErrorPattern[] {
  const a = letters(typed);
  const b = letters(expected);
  if (!a.length || !b.length) return [];
  const out = new Set<ErrorPattern>();
  if (a.length === b.length) {
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      const fa = FINAL[a[i]] || a[i];
      const fb = FINAL[b[i]] || b[i];
      if (fa === fb) out.add("final_forms");
      else if (inGroup(LOOKALIKE, a[i], b[i])) out.add("lookalike");
      else if (inGroup(SOUNDALIKE, fa, fb)) out.add("soundalike");
    }
  } else if (Math.abs(a.length - b.length) === 1) {
    out.add("missing_letter");
  }
  return [...out];
}

export function patternFromRules(ruleIds: string[]): ErrorPattern | null {
  if (ruleIds.includes("order_wrong_but_same_tokens")) return "word_order";
  if (ruleIds.includes("choice_mismatch") || ruleIds.includes("match_mismatch")) return "meaning";
  return null;
}

export function addPatterns(counts: Record<string, number> | undefined, patterns: ErrorPattern[]): Record<string, number> {
  const next = { ...(counts || {}) };
  for (const p of patterns) next[p] = (next[p] || 0) + 1;
  return next;
}

/** Strongest patterns first; only ones seen at least twice. */
export function weakPatterns(counts: Record<string, number> | undefined, limit = 3): Array<{ pattern: ErrorPattern; count: number }> {
  return Object.entries(counts || {})
    .filter(([, n]) => n >= 2)
    .sort((x, y) => y[1] - x[1])
    .slice(0, limit)
    .map(([pattern, count]) => ({ pattern: pattern as ErrorPattern, count }));
}

/** Does a review card exercise this pattern? (used to build a focused drill) */
export function cardMatchesPattern(accepted: string[], pattern: ErrorPattern): boolean {
  const word = accepted[0] || "";
  const ls = letters(word);
  if (pattern === "final_forms") return ls.some((l) => l in FINAL) || ls.some((l) => Object.values(FINAL).includes(l));
  if (pattern === "lookalike") return ls.some((l) => LOOKALIKE.some((g) => g.includes(l)));
  if (pattern === "soundalike") return ls.some((l) => SOUNDALIKE.some((g) => g.includes(l)));
  return true;
}

// ---------- Adaptive difficulty ----------
export type AdaptiveHint = { kind: "test_out" | "slow_down"; avg: number } | null;

/** Last accuracies (newest last). Three in a row ≥ 95%: offer the stage test. Two of the last three < 60%: suggest review first. */
export function adaptiveHint(history: number[] | undefined): AdaptiveHint {
  const last = (history || []).slice(-3);
  if (last.length < 3) return null;
  const avg = last.reduce((s, x) => s + x, 0) / last.length;
  if (last.every((x) => x >= 0.95)) return { kind: "test_out", avg };
  if (last.filter((x) => x < 0.6).length >= 2) return { kind: "slow_down", avg };
  return null;
}

export function pushHistory(history: number[] | undefined, accuracy: number, max = 10): number[] {
  return [...(history || []), accuracy].slice(-max);
}

// ---------- Motivation ----------
/** Learners moving to Israel get the spoken-slang section right after the first stage. */
export function stageOverrides(motivation: string | undefined): Record<string, string> {
  return motivation === "aliyah" ? { slang: "beginner" } : {};
}
