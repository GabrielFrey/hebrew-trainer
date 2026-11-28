/**
 * Pure key-value storage helpers (no React Native imports) so they run under node:test.
 *
 * Progress used to live as one JSON string in SecureStore (the iOS keychain / Android keystore),
 * rewritten after every answer. Keychains are meant for small secrets and can reject large values,
 * and the old code swallowed write errors. Progress now lives in SQLite; this module holds the
 * migration, the write-health bookkeeping and the backup format.
 */

export type KvDriver = {
  name: string;
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
};

export type MigrationResult = "none" | "migrated" | "already" | "failed";

/**
 * Copy `key` from `from` to `to` once. The source is removed only after the copy reads back
 * identical, so a failed write never loses the only copy.
 */
export async function migrateKey(from: KvDriver, to: KvDriver, key: string): Promise<MigrationResult> {
  let existing: string | null = null;
  try {
    existing = await to.get(key);
  } catch {
    return "failed";
  }
  let legacy: string | null = null;
  try {
    legacy = await from.get(key);
  } catch {
    legacy = null;
  }
  if (existing != null) {
    if (legacy != null) await from.remove(key).catch(() => undefined);
    return "already";
  }
  if (legacy == null) return "none";
  try {
    await to.set(key, legacy);
    if ((await to.get(key)) !== legacy) return "failed";
  } catch {
    return "failed";
  }
  await from.remove(key).catch(() => undefined);
  return "migrated";
}

export type StorageHealth = { ok: boolean; backend: string; failedWrites: number; lastError: string | null };

export function healthy(backend: string): StorageHealth {
  return { ok: true, backend, failedWrites: 0, lastError: null };
}

export function recordWrite(health: StorageHealth, error: unknown): StorageHealth {
  if (!error) return health.ok ? health : { ...health, ok: true, lastError: null };
  return { ...health, ok: false, failedWrites: health.failedWrites + 1, lastError: String((error as Error)?.message || error) };
}

/** Keep at most `max` unfinished attempts; finished ones are deleted on completion. */
export function pruneAttempts<T>(attempts: Record<string, T>, max = 10): Record<string, T> {
  const keys = Object.keys(attempts);
  if (keys.length <= max) return attempts;
  const out: Record<string, T> = {};
  for (const k of keys.slice(-max)) out[k] = attempts[k];
  return out;
}

export const BACKUP_FORMAT = "biti-progress";
export const BACKUP_VERSION = 1;

export type Backup = { format: typeof BACKUP_FORMAT; version: number; exported_at: string; session: Record<string, unknown>; prefs?: Record<string, unknown> };

/** Serialize progress for the share sheet. The session token is not exported. */
export function makeBackup(session: Record<string, unknown>, prefs: Record<string, unknown> | null, now = new Date()): string {
  const { token: _token, apiBase: _apiBase, ...rest } = session;
  const backup: Backup = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exported_at: now.toISOString(), session: { ...rest, attempts: {} } };
  if (prefs) backup.prefs = prefs;
  return JSON.stringify(backup);
}

export type ParsedBackup = { ok: true; backup: Backup } | { ok: false; reason: "not_json" | "wrong_format" | "newer_version" | "missing_progress" };

export function parseBackup(text: string): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text.trim());
  } catch {
    return { ok: false, reason: "not_json" };
  }
  const b = data as Partial<Backup>;
  if (!b || typeof b !== "object" || b.format !== BACKUP_FORMAT) return { ok: false, reason: "wrong_format" };
  if (typeof b.version !== "number" || b.version > BACKUP_VERSION) return { ok: false, reason: "newer_version" };
  const s = b.session as Record<string, unknown> | undefined;
  if (!s || typeof s !== "object" || typeof s.user !== "object" || typeof s.done !== "object") return { ok: false, reason: "missing_progress" };
  return { ok: true, backup: b as Backup };
}
