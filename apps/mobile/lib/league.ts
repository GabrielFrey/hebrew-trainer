/** Leagues and server XP on the device: thin glue over lib/league-api.ts. */
import { friendRatingRequest, parseFriendRating, type FriendCard } from "./friends-api";
import type { FriendResult } from "./friends";
import { leagueMineRequest, parseLeague, parseXpSummary, xpSummaryRequest, type League, type XpSummary } from "./league-api";
import { callFriends } from "./friends";

export const loadLeague = (): Promise<FriendResult<League | null>> => callFriends((c) => leagueMineRequest(c.config, c.cloud), parseLeague);
export const loadXp = (): Promise<FriendResult<XpSummary>> => callFriends((c) => xpSummaryRequest(c.config, c.cloud), parseXpSummary);
export const loadRating = (): Promise<FriendResult<FriendCard[]>> => callFriends((c) => friendRatingRequest(c.config, c.cloud), parseFriendRating);
