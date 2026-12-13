/** League ladder, bottom to top. The database keeps only the tier (1..8); names are translation keys. */
export const LEAGUES = ["copper", "bronze", "silver", "gold", "platinum", "jade", "topaz", "diamond"] as const;
export type LeagueId = (typeof LEAGUES)[number];

export function leagueId(tier: number): LeagueId {
  return LEAGUES[Math.min(LEAGUES.length, Math.max(1, Math.round(tier))) - 1];
}

export function leagueKey(tier: number): string {
  return `social.league.${leagueId(tier)}`;
}

export type BotEyes = "round" | "shine" | "square" | "pixel" | "bars" | "glow" | "rings" | "stars";
export type BotAntenna = "bolt" | "gear" | "led" | "pin" | "fins" | "branch" | "atom" | "star";
export type BotGear = "wrench" | "monocle" | "solder" | "chip" | "fan" | "net" | "sparks" | "flare";

/** How each league's robot looks: body, face plate, outline, accent, and its parts. */
export type BotLook = { body: string; plate: string; outline: string; accent: string; iris: string; backdrop: string; eyes: BotEyes; antenna: BotAntenna; gear: BotGear };

export const LEAGUE_BOTS: Record<LeagueId, BotLook> = {
  copper: { body: "#E8762D", plate: "#FFE6D2", outline: "#7A3408", accent: "#B4531A", iris: "#2F62D9", backdrop: "#FDE6D5", eyes: "round", antenna: "bolt", gear: "wrench" },
  bronze: { body: "#D64550", plate: "#FFE1E4", outline: "#6E151D", accent: "#FFC857", iris: "#7A3408", backdrop: "#FBE0E2", eyes: "shine", antenna: "gear", gear: "monocle" },
  silver: { body: "#2F9E5F", plate: "#DDF5E7", outline: "#12502E", accent: "#F2C14E", iris: "#1F8A5B", backdrop: "#DDF2E5", eyes: "square", antenna: "led", gear: "solder" },
  gold: { body: "#22A9C4", plate: "#DCF6FB", outline: "#0B4F5E", accent: "#0E7490", iris: "#0E7490", backdrop: "#DCF3F8", eyes: "pixel", antenna: "pin", gear: "chip" },
  platinum: { body: "#2F62D9", plate: "#E0E9FF", outline: "#122B6B", accent: "#E0B341", iris: "#2F62D9", backdrop: "#DFE7FD", eyes: "bars", antenna: "fins", gear: "fan" },
  jade: { body: "#8B5CF6", plate: "#EEE7FF", outline: "#3B1F7A", accent: "#F472B6", iris: "#8B5CF6", backdrop: "#ECE4FF", eyes: "glow", antenna: "branch", gear: "net" },
  topaz: { body: "#D9468F", plate: "#FFE4F1", outline: "#6D123F", accent: "#22D3EE", iris: "#0891B2", backdrop: "#FCE2EF", eyes: "rings", antenna: "atom", gear: "sparks" },
  diamond: { body: "#E9B93C", plate: "#FFF8E1", outline: "#7A5A12", accent: "#FF8C42", iris: "#B45309", backdrop: "#FFF1CC", eyes: "stars", antenna: "star", gear: "flare" },
};

/** The Hebrew word under each league name (the same in every interface language). */
export const LEAGUE_HEBREW: Record<LeagueId, string> = {
  copper: "בורג",
  bronze: "גלגל שיניים",
  silver: "מעגל",
  gold: "שבב",
  platinum: "מעבד",
  jade: "נוירון",
  topaz: "קוונט",
  diamond: "סופרנובה",
};

export function leagueBot(tier: number): BotLook {
  return LEAGUE_BOTS[leagueId(tier)];
}
