/**
 * Profile modal and League tab on the device: thin glue over lib/me-api.ts.
 * The league tier is kept on the phone so the tab icon draws without a network call.
 */
import { api } from "./api";
import { callFriends, type FriendResult } from "./friends";
import { boardPlaces, hiddenPlacesRequest, leagueBoardRequest, parseBoard, parseHiddenPlaces, parseProfileMore, profileMoreRequest, stageSaveRequest, type Board } from "./me-api";
import { cloudCall, socialCloud } from "./progress-cloud";
import { kvGet, kvSet } from "./storage";
import { leagueZone } from "./league-api";
import { setLeagueTier, setLeagueZone } from "./league-tier";

export { loadLeagueTier, setLeagueTier, useLeagueTier } from "./league-tier";

let boardCache: Board | null = null;

export function cachedBoard(): Board | null {
  return boardCache;
}

export async function loadBoard(): Promise<FriendResult<Board | null>> {
  const [res, hidden] = await Promise.all([
    callFriends((c) => leagueBoardRequest(c.config, c.cloud), parseBoard),
    callFriends((c) => hiddenPlacesRequest(c.config, c.cloud), parseHiddenPlaces),
  ]);
  if (res.ok && res.value) {
    if (hidden.ok) res.value.hidden = hidden.value;
    boardCache = res.value;
    setLeagueTier(res.value.tier);
    const { members, up, down, joined } = res.value;
    const { ranks, total } = boardPlaces(members.length, res.value.hidden);
    const mine = members.findIndex((m) => m.me);
    const zone = joined && mine >= 0 ? leagueZone(ranks[mine], total, up, down, members[mine].xp) : "stay";
    setLeagueZone(zone === "stay" ? null : zone);
  }
  return res;
}

export async function loadProfileMore(): Promise<{ created_at: string | null; stage: string | null } | null> {
  const res = await callFriends((c) => profileMoreRequest(c.config, c.cloud), parseProfileMore);
  return res.ok ? res.value : null;
}

type PathStage = { id: string; nodes: Array<{ slug: string }>; checkpoint?: { slug: string } | null };

/** The stage of the lesson the learner is on now, from the local path. */
async function currentStage(): Promise<string | null> {
  try {
    const path = await api<{ stages: PathStage[]; current_slug?: string }>("/curriculum/path");
    const slug = path.current_slug;
    const stage = path.stages.find((s) => s.nodes.some((n) => n.slug === slug) || s.checkpoint?.slug === slug) ?? path.stages[path.stages.length - 1];
    return stage?.id ?? null;
  } catch {
    return null;
  }
}

let stageSent: string | null = null;

/** Tell the server the learner's stage for the league table, at most once per change on this run. */
export async function syncStage(serverStage: string | null): Promise<void> {
  const stage = await currentStage();
  if (!stage || stage === serverStage || stage === stageSent) return;
  const ctx = await socialCloud();
  if (!ctx || ctx.cloud.anonymous) return;
  const call = stageSaveRequest(ctx.config, ctx.cloud, stage);
  if (!call) return;
  const res = await cloudCall(call);
  if (res.status >= 200 && res.status < 300) stageSent = stage;
}

const SEEN_XP_KEY = "biti_league_seen_xp_v1";
const SEEN_RESULT_KEY = "biti_league_seen_result_v1";

/** Sign-out: nothing about the previous account's league stays on the phone. */
export function forgetMe(): void {
  boardCache = null;
  stageSent = null;
  setLeagueTier(1);
  setLeagueZone(null);
  void kvSet(SEEN_XP_KEY, null);
  void kvSet(SEEN_RESULT_KEY, null);
}

export async function seenXp(): Promise<{ week: string; xp: number } | null> {
  try {
    const raw = await kvGet(SEEN_XP_KEY);
    const v = raw ? (JSON.parse(raw) as { week?: unknown; xp?: unknown }) : null;
    return v && typeof v.week === "string" && typeof v.xp === "number" ? { week: v.week, xp: v.xp } : null;
  } catch {
    return null;
  }
}

export function rememberXp(week: string, xp: number): void {
  void kvSet(SEEN_XP_KEY, JSON.stringify({ week, xp }));
}

export function seenResult(): Promise<string | null> {
  return kvGet(SEEN_RESULT_KEY);
}

export function rememberResult(week: string): void {
  void kvSet(SEEN_RESULT_KEY, week);
}
