/**
 * Supabase calls for friends (stage 2). Pure request builders and parsers, no React Native imports,
 * so the Node tests run them as they are. Every change goes through a database function: the app
 * never writes the friend tables, and a friend's card carries only public fields.
 */
import type { CloudConfig, CloudSession, HttpCall } from "./cloud-api.ts";
import { HANDLE_RULE, isAvatarId, type AvatarId } from "./social-api.ts";

export type FriendState = "me" | "friend" | "incoming" | "outgoing" | "none";

export type FriendCard = {
  handle: string;
  display_name: string;
  avatar: AvatarId;
  league_tier: number;
  streak: number;
  /** Arrives with the XP ledger (stage 3). */
  weekly_xp: number | null;
  state: FriendState;
};

export type BlockedPerson = { handle: string; avatar: AvatarId };
export type FriendList = { people: FriendCard[]; blocked: BlockedPerson[] };

/** Why a player is reported. The server accepts only these. */
export const REPORT_REASONS = ["name", "abuse", "cheating", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export type FriendProblem = "too_many_reports" | "need_account" | "need_profile" | "not_found" | "too_many" | "too_many_requests" | "slow_down" | "failed";

export function rpc(config: CloudConfig, cloud: CloudSession, name: string, body: Record<string, unknown> = {}): HttpCall {
  return {
    url: `${config.url}/rest/v1/rpc/${name}`,
    method: "POST",
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${cloud.access_token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body,
  };
}

/** "@Bob_2", " bob_2 " and a pasted invite link all give "bob_2"-style input for the server. */
export function cleanHandle(input: string): string {
  const fromLink = input.match(/[?&]add=([A-Za-z0-9_]+)/);
  const raw = fromLink ? fromLink[1] : input;
  return raw.trim().replace(/^@/, "");
}

export function looksLikeHandle(input: string): boolean {
  return HANDLE_RULE.test(cleanHandle(input));
}

export const reportUserRequest = (c: CloudConfig, s: CloudSession, handle: string, reason: ReportReason) => rpc(c, s, "report_user", { target: cleanHandle(handle), reason });
export const friendFindRequest = (c: CloudConfig, s: CloudSession, handle: string) => rpc(c, s, "friend_find", { p_handle: cleanHandle(handle) });
export const friendAskRequest = (c: CloudConfig, s: CloudSession, handle: string) => rpc(c, s, "friend_request", { p_handle: cleanHandle(handle) });
export const friendRespondRequest = (c: CloudConfig, s: CloudSession, handle: string, accept: boolean) =>
  rpc(c, s, "friend_respond", { p_handle: cleanHandle(handle), p_accept: accept });
export const friendRemoveRequest = (c: CloudConfig, s: CloudSession, handle: string) => rpc(c, s, "friend_remove", { p_handle: cleanHandle(handle) });
export const friendBlockRequest = (c: CloudConfig, s: CloudSession, handle: string) => rpc(c, s, "friend_block", { p_handle: cleanHandle(handle) });
export const friendUnblockRequest = (c: CloudConfig, s: CloudSession, handle: string) => rpc(c, s, "friend_unblock", { p_handle: cleanHandle(handle) });
export const friendListRequest = (c: CloudConfig, s: CloudSession) => rpc(c, s, "friend_list");
/** Friends and me, by XP this week. */
export const friendRatingRequest = (c: CloudConfig, s: CloudSession) => rpc(c, s, "friend_rating");

/** The link a learner shares; it opens the Friends screen with this nickname filled in. */
export function friendInviteLink(handle: string): string {
  return `biti://friends?add=${encodeURIComponent(handle)}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

const STATES: FriendState[] = ["me", "friend", "incoming", "outgoing", "none"];

export function parseFriendCard(value: unknown): FriendCard | null {
  const row = asRecord(value);
  if (!row || typeof row.handle !== "string") return null;
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  return {
    handle: row.handle,
    display_name: typeof row.display_name === "string" ? row.display_name : "",
    avatar: isAvatarId(row.avatar) ? row.avatar : "biti",
    league_tier: Math.min(8, Math.max(1, num(row.league_tier, 1))),
    streak: Math.max(0, num(row.streak, 0)),
    weekly_xp: typeof row.weekly_xp === "number" ? row.weekly_xp : null,
    state: STATES.includes(row.state as FriendState) ? (row.state as FriendState) : "none",
  };
}

export function parseFriendList(value: unknown): FriendList {
  const root = asRecord(value);
  const people = Array.isArray(root?.people) ? root.people.map(parseFriendCard).filter((c): c is FriendCard => c !== null) : [];
  const blocked = Array.isArray(root?.blocked)
    ? root.blocked
        .map((b) => asRecord(b))
        .filter((b): b is Record<string, unknown> => !!b && typeof b.handle === "string")
        .map((b) => ({ handle: b.handle as string, avatar: isAvatarId(b.avatar) ? b.avatar : ("biti" as AvatarId) }))
    : [];
  return { people, blocked };
}

/** Map a database error (raised by the friend_* functions) to a message key the screen shows. */
export function friendProblem(status: number, body: unknown): FriendProblem {
  const text = JSON.stringify(body || "").toLowerCase();
  if (text.includes("friends_need_account")) return "need_account";
  if (text.includes("friends_need_profile")) return "need_profile";
  if (text.includes("friends_not_found")) return "not_found";
  if (text.includes("reports_too_many")) return "too_many_reports";
  if (text.includes("friends_slow_down")) return "slow_down";
  if (text.includes("friends_too_many_requests")) return "too_many_requests";
  if (text.includes("friends_too_many")) return "too_many";
  if (status === 401 || status === 403) return "need_account";
  return "failed";
}

export function parseFriendRating(value: unknown): FriendCard[] {
  return Array.isArray(value) ? value.map(parseFriendCard).filter((c): c is FriendCard => c !== null) : [];
}
