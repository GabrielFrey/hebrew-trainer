/**
 * The device-only log of recent mistakes: a ring buffer under its own storage key, outside the session,
 * so it is not in the progress backup, not in the sync snapshot and not sent anywhere. It never keeps
 * what the learner typed. A missing or broken value reads as an empty log. Pure: no React Native imports.
 */
import type { ErrorPattern } from "./progress-core.ts";

export const MISTAKE_LOG_KEY = "biti_mistakes_v1";
export const MISTAKE_LOG_MAX = 100;

export type MistakeEntry = {
  /** Challenge or exercise id (it names the task or the word, never the answer). */
  id: string;
  /** Exercise type or challenge kind, e.g. "freeInput", "type_he". */
  kind: string;
  pattern: ErrorPattern | null;
  /** ISO date-time. */
  at: string;
};

export function parseMistakeLog(raw: string | null | undefined): MistakeEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((row): row is MistakeEntry => Boolean(row) && typeof row === "object" && typeof (row as MistakeEntry).id === "string" && typeof (row as MistakeEntry).at === "string")
      .map((row) => ({ id: row.id, kind: String(row.kind || ""), pattern: row.pattern ?? null, at: row.at }))
      .slice(-MISTAKE_LOG_MAX);
  } catch {
    return [];
  }
}

/** Adds one entry and keeps the newest MISTAKE_LOG_MAX. Only the four fields are stored. */
export function appendMistake(log: MistakeEntry[], entry: MistakeEntry, max = MISTAKE_LOG_MAX): MistakeEntry[] {
  const clean: MistakeEntry = { id: entry.id, kind: entry.kind, pattern: entry.pattern ?? null, at: entry.at };
  return [...log, clean].slice(-max);
}
