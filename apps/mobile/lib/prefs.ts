import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { DEFAULTS, parsePrefs, type AnswerMode, type Prefs } from "./prefs-core";

export type { AnswerMode, Prefs };

/**
 * Learner preferences that outlive a session: how typed answers are entered and which reading aids
 * show. Stored on the device only (localStorage on web, the keychain on native).
 */

const KEY = "biti_prefs_v1";

let state: Prefs = DEFAULTS;
let loaded = false;
const listeners = new Set<() => void>();

function webStore(): Storage | null {
  if (Platform.OS !== "web") return null;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

async function readRaw(): Promise<string | null> {
  const web = webStore();
  if (web) return web.getItem(KEY);
  try {
    return await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

async function writeRaw(value: string): Promise<void> {
  const web = webStore();
  if (web) {
    web.setItem(KEY, value);
    return;
  }
  try {
    await SecureStore.setItemAsync(KEY, value);
  } catch {
    /* keychain unavailable: the choice then lasts until the app closes */
  }
}

export async function loadPrefs(): Promise<Prefs> {
  if (!loaded) {
    state = parsePrefs(await readRaw());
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
  listeners.forEach((l) => l());
  await writeRaw(JSON.stringify(state));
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
