import { BITI_FACE, BITI_HAIR, BITI_SEX, type BitiLook } from "./biti-look.ts";
import type { OutfitId } from "./outfits";
import type { PathMascotSlot } from "./path-layout";

/** How many words of support a path gift can hold: keys path.cheer1 … path.cheerN. */
export const CHEER_COUNT = 12;

/** Outfits drawn on the chest, where the gift box is held; a Biti wearing one keeps its hands free. */
const CHEST: ReadonlySet<OutfitId> = new Set(["scarf", "medal", "bowtie"]);

/** Where an outfit sits. A trail Biti wears at most one per place, so items never cover each other. */
const PLACE: Record<OutfitId, "head" | "face" | "chest" | "aura"> = {
  cap: "head",
  crown: "head",
  headphones: "head",
  beret: "head",
  gradcap: "head",
  wizard: "head",
  halo: "head",
  laurel: "head",
  jewelcrown: "head",
  glasses: "face",
  shades: "face",
  scarf: "chest",
  medal: "chest",
  bowtie: "chest",
  stars: "aura",
};

/** Drawing order: chest under the face, the face under the head, sparkles on top. */
const LAYER = { chest: 0, face: 1, head: 2, aura: 3 } as const;

export type DressedMascot = PathMascotSlot & {
  /** The main outfit: one of the learner's unlocked outfits, or nothing. */
  outfit: OutfitId | null;
  /** More unlocked outfits worn with it, each on another place (head, face, chest). */
  extras: OutfitId[];
  /** Its own boy or girl, hair and facial hair, whatever look the learner chose for their Biti. */
  look: BitiLook;
  /** Holds a gift box that opens on tap with a word of support. */
  gift: boolean;
};

/** A fixed pseudo-random number for the n-th mascot and a salt, so the trail looks the same on every visit. */
function roll(n: number, salt: number): number {
  let h = Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function pick<T>(list: readonly T[], n: number, salt: number): T {
  return list[Math.floor(roll(n, salt) * list.length)];
}

/** A look of its own for the n-th mascot; neighbours never share one. */
function lookFor(n: number): BitiLook {
  const sex = pick(BITI_SEX, n, 11);
  const hair = pick(BITI_HAIR, n, 12);
  return { sex, hair, face: sex === "girl" ? "none" : pick(BITI_FACE, n, 13) };
}

const same = (a: BitiLook, b: BitiLook) => a.sex === b.sex && a.hair === b.hair && a.face === b.face;

/**
 * Dresses the trail's mascots, independently of the learner's own Biti. Each gets a main outfit from those
 * the learner has unlocked (locked ones stay a surprise), cycling through "nothing" too, then some more
 * unlocked ones for other places, and a look of its own, so the trail shows different combinations.
 * Every second Biti holds a gift and then wears nothing on the chest. `start` continues the order across stages.
 */
export function dressMascots(slots: readonly PathMascotSlot[], unlocked: readonly OutfitId[], start = 0): DressedMascot[] {
  const pool: Array<OutfitId | null> = [null, ...unlocked];
  let before = start > 0 ? lookFor(start - 1) : null;
  return slots.map((slot, i) => {
    const n = start + i;
    const gift = n % 2 === 1;
    let outfit = pool[(n + 1) % pool.length];
    if (gift && outfit && CHEST.has(outfit)) {
      // The box sits on the chest: take the next outfit worn elsewhere, still unlike both neighbours.
      const near = new Set([pool[n % pool.length], pool[(n + 2) % pool.length]]);
      const rest = Array.from({ length: pool.length }, (_, k) => pool[(n + 2 + k) % pool.length]);
      outfit = rest.find((id) => !(id && CHEST.has(id)) && !near.has(id)) ?? null;
    }
    const taken = new Set(outfit ? [PLACE[outfit]] : []);
    if (gift) taken.add("chest");
    const extras: OutfitId[] = [];
    const want = Math.floor(roll(n, 1) * 3); // 0, 1 or 2 more
    const order = [...unlocked].sort((a, b) => roll(n, 100 + saltOf(a)) - roll(n, 100 + saltOf(b)));
    for (const id of order) {
      if (extras.length >= want) break;
      if (id === outfit || taken.has(PLACE[id])) continue;
      taken.add(PLACE[id]);
      extras.push(id);
    }
    extras.sort((a, b) => LAYER[PLACE[a]] - LAYER[PLACE[b]]);
    let look = lookFor(n);
    for (let k = 1; before && same(look, before) && k < 8; k++) look = lookFor(n + 1000 * k);
    before = look;
    return { ...slot, outfit, extras, look, gift };
  });
}

function saltOf(id: OutfitId): number {
  return Object.keys(PLACE).indexOf(id);
}

/** All outfits of a dressed mascot in drawing order. */
export function wornItems(m: Pick<DressedMascot, "outfit" | "extras">): OutfitId[] {
  return [...(m.outfit ? [m.outfit] : []), ...m.extras].sort((a, b) => LAYER[PLACE[a]] - LAYER[PLACE[b]]);
}

/** A word of support (1…CHEER_COUNT), never the same one twice in a row. */
export function nextCheer(previous: number | null, random: () => number = Math.random): number {
  const pick = 1 + Math.floor(random() * (previous ? CHEER_COUNT - 1 : CHEER_COUNT));
  return previous && pick >= previous ? pick + 1 : pick;
}
