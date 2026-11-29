/**
 * Native: progress lives in SQLite (`biti.db`, table `kv`). On first use, values that older builds
 * kept in SecureStore are copied over and removed from the keychain only after they read back.
 */
import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";
import { healthy, migrateKey, recordWrite, type KvDriver, type StorageHealth } from "./storage-core";

export type { StorageHealth };

/** Keys that moved from SecureStore to SQLite in 1.0. The remote session token stays in SecureStore. */
const MIGRATED_KEYS = ["biti_session_v1", "biti_prefs_v1"];

const secure: KvDriver = {
  name: "secure-store",
  get: (key) => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  remove: (key) => SecureStore.deleteItemAsync(key),
};

let ready: Promise<KvDriver> | null = null;
let health = healthy("sqlite");
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

let checkpointDb: SQLite.SQLiteDatabase | null = null;

/** Copy the WAL into the main database file so a kill cannot drop the latest commit. */
export async function checkpointProgress(): Promise<void> {
  if (!checkpointDb) return;
  try {
    await checkpointDb.execAsync("PRAGMA wal_checkpoint(FULL);");
  } catch {
    /* the statement is already committed */
  }
}

async function open(): Promise<KvDriver> {
  const db = await SQLite.openDatabaseAsync("biti.db");
  checkpointDb = db;
  await db.execAsync(
    "PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);",
  );
  AppState.addEventListener("change", (state) => {
    if (state === "background" || state === "inactive") void checkpointProgress();
  });
  const sqlite: KvDriver = {
    name: "sqlite",
    async get(key) {
      const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM kv WHERE key = ?", key);
      return row ? row.value : null;
    },
    async set(key, value) {
      await db.runAsync("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
      await checkpointProgress();
    },
    async remove(key) {
      await db.runAsync("DELETE FROM kv WHERE key = ?", key);
      await checkpointProgress();
    },
  };
  for (const key of MIGRATED_KEYS) {
    const result = await migrateKey(secure, sqlite, key);
    if (result === "failed") {
      health = recordWrite(health, new Error(`migration failed for ${key}`));
      emit();
    }
  }
  return sqlite;
}

function driver(): Promise<KvDriver> {
  if (!ready) {
    ready = open().catch((error) => {
      // SQLite unavailable: fall back to the keychain so the app still works, and say so.
      health = recordWrite({ ...health, backend: "secure-store" }, error);
      emit();
      return secure;
    });
  }
  return ready;
}

export async function kvGet(key: string): Promise<string | null> {
  try {
    return await (await driver()).get(key);
  } catch {
    return null;
  }
}

export async function kvSet(key: string, value: string | null): Promise<boolean> {
  const d = await driver();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (value == null) await d.remove(key);
      else await d.set(key, value);
      if (!health.ok && d.name === "sqlite") {
        health = recordWrite(health, null);
        emit();
      }
      return true;
    } catch (error) {
      if (attempt === 1) {
        health = recordWrite(health, error);
        emit();
      }
    }
  }
  return false;
}

export function storageHealth(): StorageHealth {
  return health;
}

export function onStorageHealth(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
