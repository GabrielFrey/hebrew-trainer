/**
 * FSRS-4.5 scheduler (Free Spaced Repetition Scheduler, open algorithm by Jarrett Ye et al.),
 * default parameters, day resolution, fully on-device. Pure: no React Native imports.
 *
 * Ratings: 1 = again (wrong), 2 = hard (almost / slow), 3 = good (right), 4 = easy (right and fast).
 */
export type Rating = 1 | 2 | 3 | 4;
export type FsrsState = { s: number; d: number; reps: number; lapses: number; last: string };

export const FSRS_W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5;
const FACTOR = 19 / 81;
export const DESIRED_RETENTION = 0.9;
export const MAX_INTERVAL = 365;

const clampD = (d: number) => Math.min(10, Math.max(1, d));

export function retrievability(elapsedDays: number, stability: number): number {
  return Math.pow(1 + (FACTOR * Math.max(0, elapsedDays)) / stability, DECAY);
}

export function intervalFor(stability: number, retention = DESIRED_RETENTION): number {
  const days = (stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  return Math.min(MAX_INTERVAL, Math.max(1, Math.round(days)));
}

function initD(rating: Rating): number {
  return clampD(FSRS_W[4] - (rating - 3) * FSRS_W[5]);
}

function dayDiff(from: string, to: string): number {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Next memory state and interval (days) after a review on `day` (YYYY-MM-DD). */
export function review(state: FsrsState | undefined, rating: Rating, day: string): { state: FsrsState; interval: number } {
  if (!state) {
    const s = FSRS_W[rating - 1];
    const next = { s, d: initD(rating), reps: 1, lapses: rating === 1 ? 1 : 0, last: day };
    return { state: next, interval: rating === 1 ? 1 : intervalFor(s) };
  }
  const elapsed = Math.max(0, dayDiff(state.last, day));
  const r = retrievability(elapsed, state.s);
  const dPrime = state.d - FSRS_W[6] * (rating - 3);
  const d = clampD(FSRS_W[7] * initD(3) + (1 - FSRS_W[7]) * dPrime);
  let s: number;
  if (rating === 1) {
    s = FSRS_W[11] * Math.pow(state.d, -FSRS_W[12]) * (Math.pow(state.s + 1, FSRS_W[13]) - 1) * Math.exp(FSRS_W[14] * (1 - r));
    s = Math.min(s, state.s);
  } else {
    const hard = rating === 2 ? FSRS_W[15] : 1;
    const easy = rating === 4 ? FSRS_W[16] : 1;
    s = state.s * (Math.exp(FSRS_W[8]) * (11 - state.d) * Math.pow(state.s, -FSRS_W[9]) * (Math.exp(FSRS_W[10] * (1 - r)) - 1) * hard * easy + 1);
  }
  const next = { s, d, reps: state.reps + 1, lapses: state.lapses + (rating === 1 ? 1 : 0), last: day };
  return { state: next, interval: rating === 1 ? 1 : intervalFor(s) };
}

/** Grade result (+ answer time) to an FSRS rating. */
export function ratingFor(result: string, ms?: number): Rating {
  if (result === "correct") return ms !== undefined && ms > 0 && ms < 4000 ? 4 : 3;
  if (result === "almost") return 2;
  return 1;
}
