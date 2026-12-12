/**
 * Supabase calls for server XP and weekly leagues (stages 3-4). Pure builders and parsers for the Node tests.
 * The server awards XP from synced progress; the app only reads it.
 */
import type { CloudConfig, CloudSession } from "./cloud-api.ts";
import { rpc } from "./friends-api.ts";
import { isAvatarId, type AvatarId } from "./social-api.ts";

export type XpSummary = { total: number; week: number; today: number };
export type LeagueMember = { handle: string; display_name: string; avatar: AvatarId; xp: number; me: boolean };
export type LeagueResult = "up" | "down" | "stay";
export type League = {
  week_start: string;
  ends_at: string;
  tier: number;
  joined: boolean;
  up: number;
  down: number;
  members: LeagueMember[];
  last: { week_start: string; tier: number; rank: number; result: LeagueResult } | null;
};

export const xpSummaryRequest = (c: CloudConfig, s: CloudSession) => rpc(c, s, "xp_summary");
export const leagueMineRequest = (c: CloudConfig, s: CloudSession) => rpc(c, s, "league_mine");

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
const int = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback);
const tierOf = (v: unknown) => Math.min(8, Math.max(1, int(v, 1)));

export function parseXpSummary(value: unknown): XpSummary {
  const row = asRecord(value);
  return { total: Math.max(0, int(row?.total)), week: Math.max(0, int(row?.week)), today: Math.max(0, int(row?.today)) };
}

export function parseLeague(value: unknown): League | null {
  const row = asRecord(value);
  if (!row || typeof row.week_start !== "string" || typeof row.ends_at !== "string") return null;
  const members = Array.isArray(row.members)
    ? row.members
        .map(asRecord)
        .filter((m): m is Record<string, unknown> => !!m && typeof m.handle === "string")
        .map((m) => ({
          handle: m.handle as string,
          display_name: typeof m.display_name === "string" ? m.display_name : "",
          avatar: isAvatarId(m.avatar) ? m.avatar : ("biti" as AvatarId),
          xp: Math.max(0, int(m.xp)),
          me: m.me === true,
        }))
    : [];
  const last = asRecord(row.last);
  const result = last?.result;
  return {
    week_start: row.week_start,
    ends_at: row.ends_at,
    tier: tierOf(row.tier),
    joined: row.joined === true,
    up: Math.max(0, int(row.up)),
    down: Math.max(0, int(row.down)),
    members,
    last:
      last && typeof last.week_start === "string" && (result === "up" || result === "down" || result === "stay")
        ? { week_start: last.week_start, tier: tierOf(last.tier), rank: Math.max(1, int(last.rank, 1)), result }
        : null,
  };
}

/** Zone of a place in the standings: the first `up` go up (only with XP), the last `down` go down. */
export function leagueZone(rank: number, count: number, up: number, down: number, xp: number): LeagueResult {
  if (rank <= up && xp > 0) return "up";
  if (rank > count - down) return "down";
  return "stay";
}

/** Whole days and hours left until the week closes, never negative. */
export function timeLeft(endsAt: string, now = Date.now()): { days: number; hours: number } {
  const ms = Math.max(0, Date.parse(endsAt) - now);
  const hours = Math.floor(ms / 3_600_000);
  return { days: Math.floor(hours / 24), hours: hours % 24 };
}
