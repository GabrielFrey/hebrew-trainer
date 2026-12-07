/** Word counts at which Biti stops the lesson-end screen to celebrate how many words are in memory. */
export const WORD_MILESTONES = [25, 50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000] as const;

/**
 * The biggest milestone passed by going from `before` to `after` words, or null.
 * One lesson can add several words, so a jump over two milestones reports only the higher one.
 */
export function crossedWordMilestone(before: number, after: number): number | null {
  let hit: number | null = null;
  for (const m of WORD_MILESTONES) if (before < m && after >= m) hit = m;
  return hit;
}

/** The next milestone above `count`, or null once all are passed. */
export function nextWordMilestone(count: number): number | null {
  return WORD_MILESTONES.find((m) => m > count) ?? null;
}

/** Where `count` sits between the last milestone passed and the next one (0–100), for a progress bar. */
export function milestoneProgress(count: number): { prev: number; next: number | null; pct: number } {
  const next = nextWordMilestone(count);
  const prev = [...WORD_MILESTONES].reverse().find((m) => m <= count) ?? 0;
  if (next === null) return { prev, next, pct: 100 };
  return { prev, next, pct: Math.round(((count - prev) / (next - prev)) * 100) };
}
