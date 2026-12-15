import type { ThemePref } from "./prefs-core";

/** Web and Android have no synchronous UserDefaults. The splash waits for SQLite instead. */
export function readCachedTheme(): ThemePref | null {
  return null;
}

export function writeCachedTheme(_theme: ThemePref): void {}
