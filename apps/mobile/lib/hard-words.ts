/**
 * "Hard words" for the Practice tab, read from the FSRS state the cards already carry.
 * Read-only: it does not change schedules, grades or the weak-pattern counts.
 * A card with no FSRS state (made before FSRS) is skipped, not treated as zero stability.
 * Thresholds are documented in docs/ai-core.md. Pure: no React Native imports.
 */
import type { SrsCard } from "./offline-content.ts";

export const HARD_WORDS = { minLapses: 2, maxStabilityDays: 7, limit: 10 } as const;

export type HardWord = { id: string; he: string; prompt: Record<string, unknown>; lapses: number; stability: number };

export function hardWords(srs: Record<string, SrsCard> | undefined, opts: { minLapses?: number; maxStabilityDays?: number; limit?: number } = {}): HardWord[] {
  const minLapses = opts.minLapses ?? HARD_WORDS.minLapses;
  const maxStability = opts.maxStabilityDays ?? HARD_WORDS.maxStabilityDays;
  const limit = opts.limit ?? HARD_WORDS.limit;
  const out: HardWord[] = [];
  for (const card of Object.values(srs || {})) {
    const state = card?.fsrs;
    if (!card || card.kind !== "word" || !state) continue;
    const lapses = Number(state.lapses);
    const stability = Number(state.s);
    if (!Number.isFinite(lapses) || !Number.isFinite(stability)) continue;
    if (lapses < minLapses || stability >= maxStability) continue;
    const he = String(card.prompt?.he || card.accepted?.[0] || "");
    if (!he) continue;
    out.push({ id: card.id, he, prompt: card.prompt || {}, lapses, stability });
  }
  return out.sort((a, b) => b.lapses - a.lapses || a.stability - b.stability || a.id.localeCompare(b.id)).slice(0, limit);
}
