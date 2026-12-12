/** The learner's league tier, kept on the phone so the League tab icon draws without a network call. */
import { useSyncExternalStore } from "react";
import { kvGet, kvSet } from "./storage";

const TIER_KEY = "biti_league_tier_v1";
let tier = 1;
let tierLoaded = false;
const tierListeners = new Set<() => void>();

function emitTier() {
  tierListeners.forEach((l) => l());
}

/** Read once from storage; the icon starts at 1 until then. */
export function loadLeagueTier(): void {
  if (tierLoaded) return;
  tierLoaded = true;
  void kvGet(TIER_KEY).then((value) => {
    const n = Number(value);
    if (n >= 1 && n <= 8 && n !== tier) {
      tier = n;
      emitTier();
    }
  });
}

export function setLeagueTier(next: number): void {
  const n = Math.min(8, Math.max(1, Math.round(next)));
  if (n === tier) return;
  tier = n;
  emitTier();
  void kvSet(TIER_KEY, String(n));
}

export function useLeagueTier(): number {
  loadLeagueTier();
  return useSyncExternalStore(
    (l) => {
      tierListeners.add(l);
      return () => tierListeners.delete(l);
    },
    () => tier,
    () => tier,
  );
}


/** Where the learner stands this week, for the arrow on the League tab icon. */
export type Zone = "up" | "down" | null;
const ZONE_KEY = "biti_league_zone_v1";
let zone: Zone = null;
let zoneLoaded = false;

function loadZone(): void {
  if (zoneLoaded) return;
  zoneLoaded = true;
  void kvGet(ZONE_KEY).then((value) => {
    if ((value === "up" || value === "down") && value !== zone) {
      zone = value;
      emitTier();
    }
  });
}

export function setLeagueZone(next: Zone): void {
  zoneLoaded = true;
  if (next === zone) return;
  zone = next;
  emitTier();
  void kvSet(ZONE_KEY, next ?? "");
}

export function useZone(): Zone {
  loadZone();
  return useSyncExternalStore(
    (l) => {
      tierListeners.add(l);
      return () => tierListeners.delete(l);
    },
    () => zone,
    () => zone,
  );
}
