import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import type { User } from "./api";
import { newId } from "./id";
import { kvGet, kvSet } from "./storage";
import { pruneAttempts } from "./storage-core";
import { applyLessonMigration } from "./lesson-migration";
import lessonMigration from "../content/lesson-migration.json";

export { newId };

const KEY = "biti_session_v1";
const LEGACY_TOKEN = "biti_token";

export type LocalAttempt = {
  id: string;
  slug: string;
  results: Record<string, { result: string; score?: number; rule_ids?: string[]; diff?: unknown[] }>;
  combo: number;
  hint_level: number;
  /** Set when this attempt is played by lesson engine v2. Absent on older saves. */
  engine?: "v2";
  /** First answer for each challenge. Later retries do not overwrite it. */
  first?: Record<string, "correct" | "incorrect">;
  /** XP earned inside the lesson, including combo bonuses. Awarded on pass. */
  banked_xp?: number;
};

export type LocalSession = {
  source: "remote" | "local";
  token: string | null;
  user: User;
  done: Record<string, number>;
  attempts: Record<string, LocalAttempt>;
  badges: string[];
  srs?: Record<string, import("./offline-content").SrsCard>;
  daily?: import("./offline-content").DailyXp;
  daily_lessons?: import("./progress-core").DailyLessons;
  streak?: import("./progress-core").StreakState;
  /** Heart regeneration clock (ms epoch of the last heart change). */
  heart_clock?: number;
  /** Accuracy of recent lessons (adaptive difficulty), newest last. */
  history?: number[];
  /** Error-pattern counts for personalised practice. */
  errors?: Record<string, number>;
  /** Skip-ahead exam scores. Passing does not mark the section's lessons finished. */
  exams?: Record<string, { best: number; passed: boolean; attempts: number; retry_at: string | null }>;
  /** Lessons marked done without a real play. Replays of these pay a reduced XP share. */
  credited?: Record<string, boolean>;
  /** Set once the stored placement credit has been repaired. */
  credited_migrated?: boolean;
  apiBase?: string;
};

let memory: LocalSession | null = null;

function webStore(): Storage | null {
  if (Platform.OS !== "web") return null;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

async function readRaw(key: string): Promise<string | null> {
  const web = webStore();
  if (web) return web.getItem(key);
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeRaw(key: string, value: string | null): Promise<void> {
  const web = webStore();
  if (web) {
    if (value) web.setItem(key, value);
    else web.removeItem(key);
    return;
  }
  try {
    if (value) await SecureStore.setItemAsync(key, value);
    else await SecureStore.deleteItemAsync(key);
  } catch {
    /* keychain unavailable */
  }
}

export async function loadSession(): Promise<LocalSession | null> {
  if (memory) return memory;
  const raw = await kvGet(KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as LocalSession;
      parsed.attempts = pruneAttempts(parsed.attempts || {});
      const migrated = applyLessonMigration(parsed.done || {}, lessonMigration as Record<string, string[]>);
      if (migrated.changed) {
        parsed.done = migrated.done;
        memory = parsed;
        await saveSession(parsed);
        return memory;
      }
      memory = parsed;
      return memory;
    } catch {
      /* ignore */
    }
  }
  const legacy = await readRaw(LEGACY_TOKEN);
  if (legacy) {
    memory = null;
    return null;
  }
  return null;
}

/**
 * Persist progress. Returns false when the device refused the write: the in-memory copy stays
 * current and the shell shows a "progress not saved" banner (see lib/storage health).
 */
export async function saveSession(next: LocalSession | null): Promise<boolean> {
  memory = next;
  const ok = await kvSet(KEY, next ? JSON.stringify(next) : null);
  await writeRaw(LEGACY_TOKEN, next?.token || null);
  return ok;
}

export function peekSession(): LocalSession | null {
  return memory;
}

export async function loadToken(): Promise<string | null> {
  const session = await loadSession();
  if (session?.token) return session.token;
  return readRaw(LEGACY_TOKEN);
}

export async function saveToken(value: string | null): Promise<void> {
  if (!value) {
    if (memory) {
      memory = { ...memory, token: null, source: "local" };
      await kvSet(KEY, JSON.stringify(memory));
    }
    await writeRaw(LEGACY_TOKEN, null);
    return;
  }
  await writeRaw(LEGACY_TOKEN, value);
}

