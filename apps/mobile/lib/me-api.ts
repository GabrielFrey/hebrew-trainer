/**
 * Profile modal and League tab: pure request builders, parsers and layout rules (no React Native),
 * so the Node tests run them as they are. Reads league_board() (league_mine() plus course and stage).
 */
import type { CloudConfig, CloudSession, HttpCall } from "./cloud-api.ts";
import { rpc } from "./friends-api.ts";
import { parseLeague, type League, type LeagueMember } from "./league-api.ts";

export type BoardMember = LeagueMember & { course_id: string | null; stage: string | null };
/** `hidden`: places held by players this learner blocked. They are not in `members`, but they still count. */
export type Board = Omit<League, "members"> & { members: BoardMember[]; hidden: number[] };

export const leagueBoardRequest = (c: CloudConfig, s: CloudSession) => rpc(c, s, "league_board");
export const hiddenPlacesRequest = (c: CloudConfig, s: CloudSession) => rpc(c, s, "league_hidden_places");

export function parseHiddenPlaces(value: unknown): number[] {
  return Array.isArray(value) ? value.filter((v): v is number => Number.isInteger(v) && v > 0).sort((a, b) => a - b) : [];
}

/** The place of every listed member and the size of the whole group, with hidden players counted. */
export function boardPlaces(visible: number, hidden: number[]): { ranks: number[]; total: number } {
  const total = visible + hidden.length;
  const taken = new Set(hidden);
  const ranks: number[] = [];
  for (let place = 1; place <= total && ranks.length < visible; place++) if (!taken.has(place)) ranks.push(place);
  // Places past the end (the two calls a moment apart): number the rest on.
  while (ranks.length < visible) ranks.push((ranks[ranks.length - 1] ?? 0) + 1);
  return { ranks, total };
}

const STAGE = /^[a-z0-9_-]{1,24}$/;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function parseBoard(value: unknown): Board | null {
  const league = parseLeague(value);
  if (!league) return null;
  const rows = Array.isArray(asRecord(value)?.members) ? (asRecord(value)!.members as unknown[]) : [];
  const extra = new Map<string, { course_id: string | null; stage: string | null }>();
  for (const row of rows.map(asRecord)) {
    if (!row || typeof row.handle !== "string") continue;
    extra.set(row.handle, {
      course_id: typeof row.course_id === "string" && /^he-[a-z]{2}$/.test(row.course_id) ? row.course_id : null,
      stage: typeof row.stage === "string" && STAGE.test(row.stage) ? row.stage : null,
    });
  }
  return { ...league, hidden: [], members: league.members.map((m) => ({ ...m, ...(extra.get(m.handle) ?? { course_id: null, stage: null }) })) };
}

/** When the profile was made and the stage the server last heard about. Separate from the profile call it extends. */
export function profileMoreRequest(config: CloudConfig, cloud: CloudSession): HttpCall {
  return {
    url: `${config.url}/rest/v1/profiles?select=created_at,stage&user_id=eq.${cloud.user_id}`,
    method: "GET",
    headers: { apikey: config.key, Authorization: `Bearer ${cloud.access_token}`, Accept: "application/json" },
  };
}

export function parseProfileMore(body: unknown): { created_at: string | null; stage: string | null } {
  const row = asRecord(Array.isArray(body) ? body[0] : body);
  return {
    created_at: typeof row?.created_at === "string" && !Number.isNaN(Date.parse(row.created_at)) ? row.created_at : null,
    stage: typeof row?.stage === "string" ? row.stage : null,
  };
}

export function stageSaveRequest(config: CloudConfig, cloud: CloudSession, stage: string): HttpCall | null {
  if (!STAGE.test(stage)) return null;
  return {
    url: `${config.url}/rest/v1/profiles?user_id=eq.${cloud.user_id}`,
    method: "PATCH",
    headers: { apikey: config.key, Authorization: `Bearer ${cloud.access_token}`, "Content-Type": "application/json", Accept: "application/json", Prefer: "return=minimal" },
    body: { stage },
  };
}

/** Month (1-12) and year of a timestamp, in the device's time zone. */
export function sinceParts(iso: string): { month: number; year: number } | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms);
  return { month: d.getMonth() + 1, year: d.getFullYear() };
}

const FLAGS: Record<string, string> = { en: "🇬🇧", ru: "🏳️", uk: "🇺🇦", es: "🇪🇸", fr: "🇫🇷", he: "🇮🇱" };

/**
 * Flag of the language a learner studies from ("he-fr" → French flag).
 * Russian is spoken in many countries, so it gets a neutral white flag, not a state one.
 */
export function courseFlag(courseId: string | null | undefined): string {
  const from = courseId?.match(/^he-([a-z]{2})$/)?.[1];
  return (from && FLAGS[from]) || "🌐";
}

/** Rows after which the promotion line goes, and before which the demotion line goes (0-based), or null. */
export function zoneLines(count: number, up: number, down: number): { afterUp: number | null; beforeDown: number | null } {
  const afterUp = up > 0 && up < count ? up - 1 : null;
  const first = count - down;
  const beforeDown = down > 0 && first > 0 && first > (afterUp ?? -1) ? first : null;
  return { afterUp, beforeDown };
}

/** The same lines as indexes in a list with hidden players left out. */
export function zoneRows(ranks: number[], total: number, up: number, down: number): { afterUp: number | null; beforeDown: number | null } {
  const { afterUp, beforeDown } = zoneLines(total, up, down);
  const lastUp = afterUp === null ? -1 : ranks.filter((r) => r <= afterUp + 1).length - 1;
  const firstDown = beforeDown === null ? -1 : ranks.findIndex((r) => r > beforeDown);
  return { afterUp: lastUp < 0 ? null : lastUp, beforeDown: firstDown < 0 ? null : firstDown };
}

export type RibbonState = "done" | "current" | "locked";

export function ribbonState(tier: number, current: number): RibbonState {
  return tier < current ? "done" : tier === current ? "current" : "locked";
}

/** XP gained since the last look at the same week; nothing for a new week or no growth. */
export function xpGain(prev: { week: string; xp: number } | null, week: string, xp: number): number {
  if (!prev || prev.week !== week) return 0;
  return Math.max(0, xp - prev.xp);
}

/** The week-end result is shown once per closed week. */
export function resultToShow(last: League["last"], seenWeek: string | null): League["last"] {
  return last && last.week_start !== seenWeek ? last : null;
}

/** League a result leaves the learner in. */
export function tierAfter(last: NonNullable<League["last"]>): number {
  return Math.min(8, Math.max(1, last.tier + (last.result === "up" ? 1 : last.result === "down" ? -1 : 0)));
}
