/** Export and restore progress without an account (share sheet out, paste in). */
import { getPrefs, setPrefs, type Prefs } from "./prefs";
import { parsePrefs } from "./prefs-core";
import { newId, peekSession, saveSession, type LocalSession } from "./session";
import { makeBackup, parseBackup } from "./storage-core";

export function exportProgress(): string | null {
  const session = peekSession();
  if (!session) return null;
  return makeBackup(session as unknown as Record<string, unknown>, getPrefs() as unknown as Record<string, unknown>);
}

export async function restoreProgress(text: string): Promise<{ ok: boolean; reason?: string }> {
  const parsed = parseBackup(text);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  const restored = {
    ...(parsed.backup.session as unknown as LocalSession),
    source: "local",
    token: `local:${newId("tok")}`,
    attempts: {},
  } as LocalSession;
  const saved = await saveSession(restored);
  if (parsed.backup.prefs) await setPrefs(parsePrefs(JSON.stringify(parsed.backup.prefs)) as Prefs);
  return saved ? { ok: true } : { ok: false, reason: "write_failed" };
}
