/**
 * XP the app has given and not yet uploaded. The league adds exactly these amounts, so it shows what
 * the app shows. A 0 is queued too: it tells the server this phone reports its own XP.
 */
export type XpGain = { id: string; xp: number; at: string };

const KEEP = 500;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Older gains are dropped, so a long offline spell cannot pour old XP into the current week. */
export function addGain(list: XpGain[] | undefined, gain: XpGain): XpGain[] {
  const since = Date.parse(gain.at) - WEEK_MS;
  return [...(list || []).filter((item) => Date.parse(item.at) >= since), gain].slice(-KEEP);
}

export function dropGains(list: XpGain[] | undefined, sent: string[]): XpGain[] {
  const done = new Set(sent);
  return (list || []).filter((item) => !done.has(item.id));
}
