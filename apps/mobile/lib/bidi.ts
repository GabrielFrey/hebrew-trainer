/** Wrap each Hebrew run in FSI…PDI so it keeps its own direction inside Latin/Cyrillic text (and punctuation stays put). */
const RUN = /[\u0590-\u05FF\uFB1D-\uFB4F](?:[\u0590-\u05FF\uFB1D-\uFB4F\s'"״׳־-]*[\u0590-\u05FF\uFB1D-\uFB4F])?/g;

export function isolateHebrew(text: string): string {
  if (!text || !/[\u0590-\u05FF]/.test(text)) return text;
  // Text that is mostly Hebrew (Hebrew UI) needs no isolation.
  const he = (text.match(/[\u05D0-\u05EA]/g) || []).length;
  const latin = (text.match(/[A-Za-z\u0400-\u04FF\u00C0-\u024F]/g) || []).length;
  if (latin === 0) return text;
  if (he > latin * 3) return text;
  return text.replace(RUN, (run) => `\u2068${run}\u2069`);
}

/** "2026-11-29" → a short local date ("29 Nov", "29 нояб."), falling back to the ISO day. */
export function formatDay(day: string, lang: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  try {
    return new Date(y, m - 1, d).toLocaleDateString(lang, { day: "numeric", month: "short" });
  } catch {
    return day;
  }
}
