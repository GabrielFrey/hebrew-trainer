import { useSyncExternalStore } from "react";
import type { OutfitId } from "./outfits";

/** The outfit Biti wears everywhere. Kept apart from prefs so the mascot drawing imports no storage code. */
let worn: OutfitId | null = null;
const listeners = new Set<() => void>();

export function setWornOutfit(next: OutfitId | null) {
  if (next === worn) return;
  worn = next;
  listeners.forEach((l) => l());
}

export function useWornOutfit(): OutfitId | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => worn,
    () => worn,
  );
}
