/** Web: progress stays in localStorage (it always has); same interface as storage.native.ts. */
import { healthy, recordWrite, type KvDriver, type StorageHealth } from "./storage-core.ts";

export type { StorageHealth };

function ls(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

const driver: KvDriver = {
  name: "localStorage",
  async get(key) {
    const store = ls();
    if (!store) throw new Error("localStorage unavailable");
    return store.getItem(key);
  },
  async set(key, value) {
    const store = ls();
    if (!store) throw new Error("localStorage unavailable");
    store.setItem(key, value);
  },
  async remove(key) {
    const store = ls();
    if (!store) throw new Error("localStorage unavailable");
    store.removeItem(key);
  },
};

let health = healthy(driver.name);
const listeners = new Set<() => void>();

export async function kvGet(key: string): Promise<string | null> {
  try {
    return await driver.get(key);
  } catch {
    return null;
  }
}

/** Returns false when the value could not be written; the health flag drives the in-app warning. */
export async function kvSet(key: string, value: string | null): Promise<boolean> {
  try {
    if (value == null) await driver.remove(key);
    else await driver.set(key, value);
    health = recordWrite(health, null);
    listeners.forEach((l) => l());
    return true;
  } catch (error) {
    health = recordWrite(health, error);
    listeners.forEach((l) => l());
    return false;
  }
}

export function storageHealth(): StorageHealth {
  return health;
}

export function onStorageHealth(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
