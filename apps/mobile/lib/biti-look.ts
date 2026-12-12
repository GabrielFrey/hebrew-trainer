/** How Biti looks: boy or girl, a hairstyle and facial hair. Free to change, unlike outfits. Pure, no React Native imports. */
export const BITI_SEX = ["boy", "girl"] as const;
export const BITI_HAIR = ["none", "short", "curly", "long", "ponytail", "bun"] as const;
export const BITI_FACE = ["none", "mustache", "beard"] as const;

export type BitiSex = (typeof BITI_SEX)[number];
export type BitiHair = (typeof BITI_HAIR)[number];
export type BitiFace = (typeof BITI_FACE)[number];
export type BitiLook = { sex: BitiSex; hair: BitiHair; face: BitiFace };

export const DEFAULT_LOOK: BitiLook = { sex: "boy", hair: "none", face: "none" };

const pick = <T extends string>(list: readonly T[], value: unknown, fallback: T): T =>
  typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : fallback;

/** Anything stored or received becomes a valid look. Facial hair is dropped for girls. */
export function parseLook(raw: unknown): BitiLook {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const sex = pick(BITI_SEX, o.sex, "boy");
  return { sex, hair: pick(BITI_HAIR, o.hair, "none"), face: sex === "girl" ? "none" : pick(BITI_FACE, o.face, "none") };
}

/** Picking a value never leaves an impossible mix. */
export function withLook(look: BitiLook, patch: Partial<BitiLook>): BitiLook {
  return parseLook({ ...look, ...patch });
}
