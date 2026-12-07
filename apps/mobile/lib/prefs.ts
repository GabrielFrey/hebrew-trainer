import { useSyncExternalStore } from "react";
import { DEFAULTS, parsePrefs, type AnswerMode, type Prefs, type ThemePref } from "./prefs-core";
import { kvGet, kvSet } from "./storage";
import { noteLocalWrite } from "./sync-schedule";
import { setBitiLook, setWornOutfit } from "./outfit-store";
import { isOutfitId } from "./outfits";

export type { AnswerMode, Prefs, ThemePref };

/**
 * Learner preferences that outlive a session: how typed answers are entered and which reading aids
 * show. Stored on the device only (localStorage on web, SQLite on native).
 */

const KEY = "biti_prefs_v1";

let state: Prefs = DEFAULTS;
let loaded = false;
const listeners = new Set<() => void>();

async function readRaw(): Promise<string | null> {
  return kvGet(KEY);
}

async function writeRaw(value: string): Promise<void> {
  await kvSet(KEY, value);
}

export async function loadPrefs(): Promise<Prefs> {
  if (!loaded) {
    state = parsePrefs(await readRaw());
    setWornOutfit(isOutfitId(state.outfit) ? state.outfit : null);
    setBitiLook(state.look);
    loaded = true;
    listeners.forEach((l) => l());
  }
  return state;
}

export function getPrefs(): Prefs {
  return state;
}

export async function setPrefs(patch: Partial<Prefs>): Promise<void> {
  state = { ...state, ...patch };
  if ("outfit" in patch) setWornOutfit(isOutfitId(state.outfit) ? state.outfit : null);
  if ("look" in patch) setBitiLook(state.look);
  listeners.forEach((l) => l());
  await writeRaw(JSON.stringify(state));
  noteLocalWrite();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) void loadPrefs();
  return () => {
    listeners.delete(listener);
  };
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}
