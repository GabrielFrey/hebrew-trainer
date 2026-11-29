import type { LocalSession } from "./session";
import type { UiLang } from "./i18n";

/** Native names, in the order shown in Profile. Hebrew is included; welcome still omits it. */
export const UI_LANGUAGE_OPTIONS: Array<{ code: UiLang; label: string }> = [
  { code: "en", label: "English" },
  { code: "ru", label: "Русский" },
  { code: "he", label: "עברית" },
  { code: "uk", label: "Українська" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
];

export function isUiLang(value: string): value is UiLang {
  return UI_LANGUAGE_OPTIONS.some((option) => option.code === value);
}

export function uiDirection(lang: string): "rtl" | "ltr" {
  return lang === "he" ? "rtl" : "ltr";
}

/**
 * Change only the interface language. Course, XP, finished lessons, attempts,
 * badges and review cards stay the same objects.
 */
export function applyUiLanguage(session: LocalSession, lang: string): LocalSession {
  if (!isUiLang(lang)) throw new Error("unknown_language");
  return {
    ...session,
    done: session.done,
    attempts: session.attempts,
    badges: session.badges,
    srs: session.srs,
    user: { ...session.user, ui_language: lang },
  };
}
