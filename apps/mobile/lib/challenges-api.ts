/**
 * Supabase calls for challenges between friends (stage 5). Pure builders and parsers for the Node tests.
 * Scores come from the server XP ledger; the app only shows them.
 */
import type { CloudConfig, CloudSession } from "./cloud-api.ts";
import { cleanHandle, rpc } from "./friends-api.ts";
import { isAvatarId, type AvatarId } from "./social-api.ts";

export const CHALLENGE_DAYS = [1, 3, 7] as const;
export type ChallengeDays = (typeof CHALLENGE_DAYS)[number];
export type ChallengeStatus = "pending" | "active" | "finished" | "declined" | "expired";
export type Challenge = {
  id: number;
  sent: boolean;
  handle: string;
  display_name: string;
  avatar: AvatarId;
  days: ChallengeDays;
  status: ChallengeStatus;
  ends_at: string | null;
  my_xp: number | null;
  their_xp: number | null;
  result: "won" | "lost" | "draw" | null;
};
export type ChallengeProblem = "not_friend" | "exists" | "too_many" | "not_found" | "failed";

export const challengeSendRequest = (c: CloudConfig, s: CloudSession, handle: string, days: ChallengeDays) =>
  rpc(c, s, "challenge_send", { p_handle: cleanHandle(handle), p_days: days });
export const challengeRespondRequest = (c: CloudConfig, s: CloudSession, id: number, accept: boolean) => rpc(c, s, "challenge_respond", { p_id: id, p_accept: accept });
export const challengeCancelRequest = (c: CloudConfig, s: CloudSession, id: number) => rpc(c, s, "challenge_cancel", { p_id: id });
export const challengeListRequest = (c: CloudConfig, s: CloudSession) => rpc(c, s, "challenge_list");

const STATUSES: ChallengeStatus[] = ["pending", "active", "finished", "declined", "expired"];
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : null);

export function parseChallenges(value: unknown): Challenge[] {
  if (!Array.isArray(value)) return [];
  const out: Challenge[] = [];
  for (const item of value) {
    const row = item && typeof item === "object" && !Array.isArray(item) ? (item as Record<string, unknown>) : null;
    if (!row || typeof row.id !== "number" || typeof row.handle !== "string") continue;
    if (!STATUSES.includes(row.status as ChallengeStatus)) continue;
    const days = CHALLENGE_DAYS.includes(row.days as ChallengeDays) ? (row.days as ChallengeDays) : 3;
    const result = row.result === "won" || row.result === "lost" || row.result === "draw" ? row.result : null;
    out.push({
      id: row.id,
      sent: row.sent === true,
      handle: row.handle,
      display_name: typeof row.display_name === "string" ? row.display_name : "",
      avatar: isAvatarId(row.avatar) ? row.avatar : "biti",
      days,
      status: row.status as ChallengeStatus,
      ends_at: typeof row.ends_at === "string" ? row.ends_at : null,
      my_xp: num(row.my_xp),
      their_xp: num(row.their_xp),
      result,
    });
  }
  return out;
}

export function challengeProblem(status: number, body: unknown): ChallengeProblem {
  const text = JSON.stringify(body || "").toLowerCase();
  if (text.includes("challenge_not_friend")) return "not_friend";
  if (text.includes("challenge_exists")) return "exists";
  if (text.includes("challenge_too_many")) return "too_many";
  if (text.includes("challenge_not_found")) return "not_found";
  return "failed";
}
