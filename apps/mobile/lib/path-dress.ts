import type { OutfitId } from "./outfits";
import type { PathMascotSlot } from "./path-layout";

/** How many words of support a path gift can hold: keys path.cheer1 … path.cheerN. */
export const CHEER_COUNT = 12;

/** Outfits drawn on the chest, where the gift box is held; a Biti wearing one keeps its hands free. */
const CHEST: ReadonlySet<OutfitId> = new Set(["scarf", "medal", "bowtie"]);

export type DressedMascot = PathMascotSlot & {
  /** What this Biti wears: one of the learner's unlocked outfits, or nothing. */
  outfit: OutfitId | null;
  /** Holds a gift box that opens on tap with a word of support. */
  gift: boolean;
};

/**
 * Dresses the trail's mascots. Each one gets a different outfit from those the learner has unlocked
 * (locked ones stay a surprise), cycling through "nothing" too, so with few unlocked some go plain.
 * About every second Biti holds a gift. `start` continues the order across stages.
 */
export function dressMascots(slots: readonly PathMascotSlot[], unlocked: readonly OutfitId[], start = 0): DressedMascot[] {
  const pool: Array<OutfitId | null> = [null, ...unlocked];
  return slots.map((slot, i) => {
    const n = start + i;
    const outfit = pool[(n + 1) % pool.length];
    return { ...slot, outfit, gift: n % 2 === 1 && !(outfit && CHEST.has(outfit)) };
  });
}

/** A word of support (1…CHEER_COUNT), never the same one twice in a row. */
export function nextCheer(previous: number | null, random: () => number = Math.random): number {
  const pick = 1 + Math.floor(random() * (previous ? CHEER_COUNT - 1 : CHEER_COUNT));
  return previous && pick >= previous ? pick + 1 : pick;
}
