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
export type BotLook = { body: string; plate: string; outline: string; accent: string; backdrop: string; eyes: BotEyes; antenna: BotAntenna; gear: BotGear };

export const LEAGUE_BOTS: Record<LeagueId, BotLook> = {
  copper: { body: "#B87333", plate: "#F0D2B4", outline: "#5A3417", accent: "#7A4A22", backdrop: "#F6E1CF", eyes: "round", antenna: "bolt", gear: "wrench" },
  bronze: { body: "#A9713A", plate: "#EED8B5", outline: "#4E3215", accent: "#D9A441", backdrop: "#F3E4C8", eyes: "shine", antenna: "gear", gear: "monocle" },
  silver: { body: "#2F8F5B", plate: "#D3EFDD", outline: "#164A2E", accent: "#F2C14E", backdrop: "#DDF2E5", eyes: "square", antenna: "led", gear: "solder" },
  gold: { body: "#7F97B2", plate: "#E8EFF7", outline: "#2E4157", accent: "#3B82F6", backdrop: "#E1EAF5", eyes: "pixel", antenna: "pin", gear: "chip" },
  platinum: { body: "#4A4F57", plate: "#D3D7DD", outline: "#17191C", accent: "#E0B341", backdrop: "#E2E4E8", eyes: "bars", antenna: "fins", gear: "fan" },
  jade: { body: "#8B5CF6", plate: "#E9E0FF", outline: "#3B1F7A", accent: "#F472B6", backdrop: "#ECE4FF", eyes: "glow", antenna: "branch", gear: "net" },
  topaz: { body: "#1E3A8A", plate: "#CFDCFE", outline: "#0B1640", accent: "#22D3EE", backdrop: "#DCE6FD", eyes: "rings", antenna: "atom", gear: "sparks" },
  diamond: { body: "#E9C46A", plate: "#FFF8E1", outline: "#7A5A12", accent: "#FF8C42", backdrop: "#FFF1CC", eyes: "stars", antenna: "star", gear: "flare" },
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
