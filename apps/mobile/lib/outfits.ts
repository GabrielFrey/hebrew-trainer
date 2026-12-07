/** Biti outfits: one unlocks at each word milestone (words in memory). Pure, no React Native imports. */
export type OutfitId = "cap" | "scarf" | "glasses" | "crown" | "medal" | "bowtie" | "headphones" | "beret" | "shades" | "gradcap" | "wizard" | "halo" | "laurel" | "stars" | "jewelcrown";

export const OUTFITS: ReadonlyArray<{ id: OutfitId; at: number }> = [
  { id: "cap", at: 25 },
  { id: "scarf", at: 50 },
  { id: "glasses", at: 100 },
  { id: "crown", at: 150 },
  { id: "medal", at: 200 },
  { id: "bowtie", at: 300 },
  { id: "headphones", at: 400 },
  { id: "beret", at: 500 },
  { id: "shades", at: 750 },
  { id: "gradcap", at: 1000 },
  { id: "wizard", at: 1500 },
  { id: "halo", at: 2000 },
  { id: "laurel", at: 3000 },
  { id: "stars", at: 4000 },
  { id: "jewelcrown", at: 5000 },
];

export function isOutfitId(value: unknown): value is OutfitId {
  return typeof value === "string" && OUTFITS.some((o) => o.id === value);
}

/** Outfits earned with `words` words in memory. */
export function unlockedOutfits(words: number): OutfitId[] {
  return OUTFITS.filter((o) => words >= o.at).map((o) => o.id);
}

/** The outfit to draw: the chosen one, but only while it is still unlocked. */
export function wornOutfit(chosen: unknown, words: number): OutfitId | null {
  return isOutfitId(chosen) && unlockedOutfits(words).includes(chosen) ? chosen : null;
}
