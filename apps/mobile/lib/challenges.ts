/** Challenges on the device: thin glue over lib/challenges-api.ts. */
import { challengeCancelRequest, challengeListRequest, challengeProblem, challengeRespondRequest, challengeSendRequest, parseChallenges, type Challenge, type ChallengeDays } from "./challenges-api";
import { cloudCall, socialCloud } from "./progress-cloud";

export type ChallengeResult<T> = { ok: true; value: T } | { ok: false; key: string };

const PROBLEM_KEY: Record<string, string> = {
  not_friend: "social.challenge.notFriend",
  exists: "social.challenge.exists",
  too_many: "social.challenge.tooMany",
  not_found: "social.friends.failed",
  failed: "social.friends.failed",
};

async function run<T>(build: Parameters<typeof cloudCall>[0] | ((ctx: NonNullable<Awaited<ReturnType<typeof socialCloud>>>) => Parameters<typeof cloudCall>[0]), parse: (b: unknown) => T): Promise<ChallengeResult<T>> {
  const ctx = await socialCloud();
  if (!ctx || ctx.cloud.anonymous) return { ok: false, key: "social.friends.needAccount" };
  const res = await cloudCall(typeof build === "function" ? build(ctx) : build);
  if (res.status === 0) return { ok: false, key: "social.account.offline" };
  if (res.status >= 200 && res.status < 300) return { ok: true, value: parse(res.body) };
  return { ok: false, key: PROBLEM_KEY[challengeProblem(res.status, res.body)] };
}

export const listChallenges = () => run((c) => challengeListRequest(c.config, c.cloud), parseChallenges) as Promise<ChallengeResult<Challenge[]>>;
export const sendChallenge = (handle: string, days: ChallengeDays) => run((c) => challengeSendRequest(c.config, c.cloud, handle, days), () => null);
export const answerChallenge = (id: number, accept: boolean) => run((c) => challengeRespondRequest(c.config, c.cloud, id, accept), () => null);
export const cancelChallenge = (id: number) => run((c) => challengeCancelRequest(c.config, c.cloud, id), () => null);
