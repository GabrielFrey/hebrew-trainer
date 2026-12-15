import { Settings } from "react-native";
import { THEME_DEFAULTS_KEY, parseThemePref, type ThemePref } from "./prefs-core";

/** Synchronous: Settings constants are the UserDefaults snapshot from process start. */
export function readCachedTheme(): ThemePref | null {
  try {
    return parseThemePref(Settings.get(THEME_DEFAULTS_KEY));
  } catch {
    return null;
  }
}

export function writeCachedTheme(theme: ThemePref): void {
  try {
    Settings.set({ [THEME_DEFAULTS_KEY]: theme });
  } catch {
    // SQLite remains the source of truth. The cache only paints the next cold start.
  }
}
