import { useSyncExternalStore } from "react";
import { DEFAULTS, parsePrefs, type AnswerMode, type Prefs, type ThemePref } from "./prefs-core";
import { kvGet, kvSet } from "./storage";
import { noteLocalWrite } from "./sync-schedule";
import { setBitiLook, setWornOutfit } from "./outfit-store";
import { isOutfitId } from "./outfits";
import { readCachedTheme, writeCachedTheme } from "./theme-cache";

export type { AnswerMode, Prefs, ThemePref };

/**
 * Learner preferences that outlive a session: how typed answers are entered and which reading aids
 * show. Stored on the device only (localStorage on web, SQLite on native).
 */

const KEY = "biti_prefs_v1";

// The saved theme is also in UserDefaults, so the first frame can match it before SQLite opens.
const cachedTheme = readCachedTheme();
/** True when the first frame already has the saved theme, so nothing has to wait for SQLite to choose colours. */
export const themeCached = cachedTheme !== null;
let state: Prefs = cachedTheme ? { ...DEFAULTS, theme: cachedTheme } : DEFAULTS;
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
    try {
      state = parsePrefs(await readRaw());
      setWornOutfit(isOutfitId(state.outfit) ? state.outfit : null);
      setBitiLook(state.look);
      writeCachedTheme(state.theme);
    } finally {
      // A failed read must still release the launch splash. The cached theme (or defaults) stays.
      loaded = true;
      listeners.forEach((l) => l());
    }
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
  if ("theme" in patch) writeCachedTheme(state.theme);
  noteLocalWrite();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) void loadPrefs().catch(() => undefined);
  return () => {
    listeners.delete(listener);
  };
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}

function prefsHaveLoaded(): boolean {
  return loaded;
}

/** False until SQLite has been read. The launch splash stays up so a default theme cannot paint. */
export function usePrefsLoaded(): boolean {
  return useSyncExternalStore(subscribe, prefsHaveLoaded, prefsHaveLoaded);
}
