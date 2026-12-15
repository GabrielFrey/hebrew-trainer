/** Pure part of the preference store (no React Native imports) so it can run under node:test. */
import { DEFAULT_LOOK, parseLook, type BitiLook } from "./biti-look.ts";

export type AnswerMode = "he" | "latin";
export type ThemePref = "system" | "light" | "dark";

/**
 * NSUserDefaults key. SceneDelegate reads it before the splash view exists, and JS writes it
 * whenever the saved theme changes. Keep the string identical in both places.
 */
export const THEME_DEFAULTS_KEY = "biti_theme";

export function parseThemePref(value: unknown): ThemePref | null {
  return value === "light" || value === "dark" || value === "system" ? value : null;
}

/** The saved choice wins. "system" follows the device, so a dark app on a light phone stays dark. */
export function resolvedScheme(theme: ThemePref, systemIsDark: boolean): "light" | "dark" {
  if (theme === "light" || theme === "dark") return theme;
  return systemIsDark ? "dark" : "light";
}

export type Prefs = {
  /** null until the learner has picked; typing exercises then use Hebrew and show a hint. */
  answerMode: AnswerMode | null;
  translit: boolean;
  niqqud: boolean;
  /** True after the learner accepts or dismisses the reminder, so the app does not ask again. */
  reminderAsked: boolean;
  /** null while the daily reminder is off. */
  reminderHour: number | null;
  reminderMinute: number;
  /** Colour scheme: follow the system or force light or dark. */
  theme: ThemePref;
  /** Chosen Biti outfit id, or null for none. Only worn while it is unlocked. */
  outfit: string | null;
  /** How Biti looks: boy or girl, hair, facial hair. */
  look: BitiLook;
};

export const DEFAULTS: Prefs = {
  answerMode: null,
  translit: true,
  niqqud: true,
  reminderAsked: false,
  reminderHour: null,
  reminderMinute: 0,
  theme: "system",
  outfit: null,
  look: DEFAULT_LOOK,
};

function clockHour(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 23 ? value : null;
}

function clockMinute(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 59 ? value : 0;
}

export function parsePrefs(raw: string | null): Prefs {
  if (!raw) return DEFAULTS;
  try {
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      answerMode: p.answerMode === "he" || p.answerMode === "latin" ? p.answerMode : null,
      translit: typeof p.translit === "boolean" ? p.translit : true,
      niqqud: typeof p.niqqud === "boolean" ? p.niqqud : true,
      reminderAsked: p.reminderAsked === true,
      reminderHour: clockHour(p.reminderHour),
      reminderMinute: clockMinute(p.reminderMinute),
      theme: parseThemePref(p.theme) ?? "system",
      outfit: typeof p.outfit === "string" ? p.outfit : null,
      look: parseLook(p.look),
    };
  } catch {
    return DEFAULTS;
  }
}
