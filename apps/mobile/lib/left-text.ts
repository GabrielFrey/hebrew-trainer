import { t, tp, type UiLang } from "./i18n";

/**
 * "Ends in {days} {hours}"-style text without a zero part: "2 hours", "3 days", "1 day 4 hours".
 * Every such template puts {days} and {hours} side by side, so an empty part only leaves a double space.
 */
export function leftText(lang: UiLang, key: string, left: { days: number; hours: number }, vars: Record<string, string | number> = {}): string {
  const days = left.days > 0 ? tp(lang, "social.leagueScreen.days", left.days) : "";
  const hours = left.hours > 0 || left.days === 0 ? tp(lang, "social.leagueScreen.hours", left.hours) : "";
  return t(lang, key, { ...vars, days, hours }).replace(/\s{2,}/g, " ").trim();
}
