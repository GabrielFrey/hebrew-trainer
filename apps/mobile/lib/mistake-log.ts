/** Reads and writes the device-only mistake log (see mistake-log-core.ts). Failures are swallowed: the log is a hint, never progress. */
import { appendMistake, MISTAKE_LOG_KEY, parseMistakeLog, type MistakeEntry } from "./mistake-log-core";
import { kvGet, kvSet } from "./storage";

export async function readMistakes(): Promise<MistakeEntry[]> {
  try {
    return parseMistakeLog(await kvGet(MISTAKE_LOG_KEY));
  } catch {
    return [];
  }
}

export async function logMistake(entry: Omit<MistakeEntry, "at">): Promise<void> {
  try {
    const next = appendMistake(await readMistakes(), { ...entry, at: new Date().toISOString() });
    await kvSet(MISTAKE_LOG_KEY, JSON.stringify(next));
  } catch {
    /* the log is optional */
  }
}
