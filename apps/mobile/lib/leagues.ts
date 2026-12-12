/** League ladder, bottom to top. The database keeps only the tier (1..8); names are translation keys. */
export const LEAGUES = ["copper", "bronze", "silver", "gold", "platinum", "jade", "topaz", "diamond"] as const;
export type LeagueId = (typeof LEAGUES)[number];

export function leagueId(tier: number): LeagueId {
  return LEAGUES[Math.min(LEAGUES.length, Math.max(1, Math.round(tier))) - 1];
}

export function leagueKey(tier: number): string {
  return `social.league.${leagueId(tier)}`;
}
