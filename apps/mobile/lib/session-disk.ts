import { pruneAttempts } from "./storage-core.ts";
import type { LocalSession } from "./session.ts";

export const SESSION_KEY = "biti_session_v1";

export type SessionKv = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string | null): Promise<boolean>;
};

export type DoneMigration = (done: Record<string, number>) => { done: Record<string, number>; changed: boolean };

/**
 * Session cache over a durable key-value store.
 * `dropCache` is a process restart: the next `load` must read the store, not the previous memory.
 */
export function createSessionCache(
  kv: SessionKv,
  migrate: DoneMigration = (done) => ({ done, changed: false }),
  key = SESSION_KEY,
) {
  let memory: LocalSession | null = null;
  return {
    peek(): LocalSession | null {
      return memory;
    },
    dropCache() {
      memory = null;
    },
    async load(): Promise<LocalSession | null> {
      if (memory) return memory;
      const raw = await kv.get(key);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as LocalSession;
        parsed.attempts = pruneAttempts(parsed.attempts || {});
        const migrated = migrate(parsed.done || {});
        if (migrated.changed) {
          parsed.done = migrated.done;
          memory = parsed;
          await kv.set(key, JSON.stringify(parsed));
          return memory;
        }
        memory = parsed;
        return memory;
      } catch {
        return null;
      }
    },
    async save(next: LocalSession | null): Promise<boolean> {
      memory = next;
      return kv.set(key, next ? JSON.stringify(next) : null);
    },
  };
}
