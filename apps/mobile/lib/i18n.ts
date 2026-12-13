import { t as lookup, tp as lookupPlural, type UiLang } from "@biti/i18n";

export type { UiLang };

export function t(lang: UiLang, path: string, vars?: Record<string, string | number>): string {
  return lookup(lang, path, vars);
}

export function tp(lang: UiLang, path: string, count: number): string {
  return lookupPlural(lang, path, count);
}

export function loc(record: Record<string, string> | undefined, lang: UiLang): string {
  if (!record) return "";
  // Russian never borrows the English string. A missing gloss stays blank.
  if (lang === "ru") return record.ru || "";
  return record[lang] || record.en || record.ru || record.he || "";
}

/** A word gloss in the UI language. Russian does not fall back to English. */
export function glossText(record: Record<string, string | null | undefined> | null | undefined, lang: UiLang): string {
  if (!record) return "";
  const value = record[lang];
  if (lang === "ru") return value ? String(value) : "";
  return String(value || record.en || "");
}
