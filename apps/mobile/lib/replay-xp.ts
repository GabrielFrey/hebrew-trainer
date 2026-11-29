/** Share of normal XP paid when a lesson was marked done without a real play. */
export const CREDITED_REPLAY_XP = 0.6;

/**
 * A lesson the placement (or a repair) marked finished pays this share on a later play.
 * A genuine first completion, and a replay of a lesson the learner actually finished, pay in full.
 */
export function replayXpShare(credited: Record<string, boolean> | undefined, slug: string, alreadyPassed: boolean): number {
  if (alreadyPassed && credited?.[slug]) return CREDITED_REPLAY_XP;
  return 1;
}

export function scaleXp(xp: number, share: number): number {
  return Math.round(xp * share);
}
