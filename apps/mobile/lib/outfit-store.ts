import { useSyncExternalStore } from "react";
import { DEFAULT_LOOK, type BitiLook } from "./biti-look";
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

/** The look Biti has everywhere, kept here so the mascot drawing imports no storage code. */
let look: BitiLook = DEFAULT_LOOK;
const lookListeners = new Set<() => void>();

export function setBitiLook(next: BitiLook) {
  if (next === look) return;
  look = next;
  lookListeners.forEach((l) => l());
}

export function useBitiLook(): BitiLook {
  return useSyncExternalStore(
    (l) => {
      lookListeners.add(l);
      return () => lookListeners.delete(l);
    },
    () => look,
    () => look,
  );
}
