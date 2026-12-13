import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import type { User } from "./api";
import { newId } from "./id";
import { kvGet, kvSet } from "./storage";
import { applyLessonMigration } from "./lesson-migration";
import lessonMigration from "../content/lesson-migration.json";
import { createSessionCache, SESSION_KEY } from "./session-disk";
import { noteLocalWrite } from "./sync-schedule";

export { newId };

const LEGACY_TOKEN = "biti_token";

const cache = createSessionCache(
  { get: (key) => kvGet(key), set: (key, value) => kvSet(key, value) },
  (done) => applyLessonMigration(done, lessonMigration as Record<string, string[]>),
  SESSION_KEY,
);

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
  /** Cards repeated at the start of this lesson, fixed when it started so grading asks the same questions. */
  review?: string[];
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
  /** Finished lessons per hour of the day (24 slots), used to time the reminder to the learner's habit. */
  study_hours?: number[];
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
  /** XP given on this phone and not yet uploaded to the league. */
  xp_gains?: import("./xp-queue").XpGain[];
  apiBase?: string;
};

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
  const session = await cache.load();
  if (session) return session;
  // A leftover keychain token is not a session. Leave the stored row alone.
  await readRaw(LEGACY_TOKEN);
  return null;
}

/**
 * Persist progress. Returns false when the device refused the write: the in-memory copy stays
 * current and the shell shows a "progress not saved" banner (see lib/storage health).
 */
export async function saveSession(next: LocalSession | null, opts?: { sync?: boolean }): Promise<boolean> {
  const ok = await cache.save(next);
  await writeRaw(LEGACY_TOKEN, next?.token || null);
  if (ok && next && opts?.sync !== false) noteLocalWrite();
  return ok;
}

export function peekSession(): LocalSession | null {
  return cache.peek();
}

export async function loadToken(): Promise<string | null> {
  const session = await loadSession();
  if (session?.token) return session.token;
  return readRaw(LEGACY_TOKEN);
}

export async function saveToken(value: string | null): Promise<void> {
  if (!value) {
    const current = peekSession();
    if (current) await saveSession({ ...current, token: null, source: "local" });
    else await writeRaw(LEGACY_TOKEN, null);
    return;
  }
  await writeRaw(LEGACY_TOKEN, value);
}

