/**
 * Friends on the device: thin glue over lib/friends-api.ts with the stored cloud session.
 * Every call answers in data or a problem key; nothing here throws into the screen.
 */
import {
  friendAskRequest,
  friendBlockRequest,
  friendFindRequest,
  friendListRequest,
  friendProblem,
  friendRemoveRequest,
  friendRespondRequest,
  friendUnblockRequest,
  parseFriendCard,
  parseFriendList,
  reportUserRequest,
  type FriendCard,
  type FriendList,
  type FriendProblem,
  type ReportReason,
} from "./friends-api";
import type { HttpCall } from "./cloud-api";
import { cloudCall, socialCloud } from "./progress-cloud";

export type FriendResult<T> = { ok: true; value: T } | { ok: false; problem: FriendProblem | "offline" };

export async function callFriends<T>(build: (ctx: NonNullable<Awaited<ReturnType<typeof socialCloud>>>) => HttpCall, parse: (body: unknown) => T): Promise<FriendResult<T>> {
  const ctx = await socialCloud();
  if (!ctx) return { ok: false, problem: "offline" };
  if (ctx.cloud.anonymous) return { ok: false, problem: "need_account" };
  const res = await cloudCall(build(ctx));
  if (res.status === 0) return { ok: false, problem: "offline" };
  if (res.status >= 200 && res.status < 300) return { ok: true, value: parse(res.body) };
  return { ok: false, problem: friendProblem(res.status, res.body) };
}

export const listFriends = (): Promise<FriendResult<FriendList>> => callFriends((c) => friendListRequest(c.config, c.cloud), parseFriendList);
export const findFriend = (handle: string): Promise<FriendResult<FriendCard | null>> => callFriends((c) => friendFindRequest(c.config, c.cloud, handle), parseFriendCard);
export const askFriend = (handle: string): Promise<FriendResult<FriendCard | null>> => callFriends((c) => friendAskRequest(c.config, c.cloud, handle), parseFriendCard);
export const answerFriend = (handle: string, accept: boolean): Promise<FriendResult<FriendCard | null>> =>
  callFriends((c) => friendRespondRequest(c.config, c.cloud, handle, accept), parseFriendCard);
export const removeFriend = (handle: string): Promise<FriendResult<null>> => callFriends((c) => friendRemoveRequest(c.config, c.cloud, handle), () => null);
export const blockPerson = (handle: string): Promise<FriendResult<null>> => callFriends((c) => friendBlockRequest(c.config, c.cloud, handle), () => null);
export const unblockPerson = (handle: string): Promise<FriendResult<null>> => callFriends((c) => friendUnblockRequest(c.config, c.cloud, handle), () => null);
export const reportPerson = (handle: string, reason: ReportReason): Promise<FriendResult<null>> => callFriends((c) => reportUserRequest(c.config, c.cloud, handle, reason), () => null);
