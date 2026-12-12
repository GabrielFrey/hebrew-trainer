import assert from "node:assert/strict";
import test from "node:test";
import type { CloudSession } from "../../../apps/mobile/lib/cloud-api.ts";
import { friendRatingRequest, parseFriendRating } from "../../../apps/mobile/lib/friends-api.ts";
import { leagueMineRequest, leagueZone, parseLeague, parseXpSummary, timeLeft, xpSummaryRequest } from "../../../apps/mobile/lib/league-api.ts";
import { LEAGUES, leagueId, leagueKey } from "../../../apps/mobile/lib/leagues.ts";

const config = { url: "https://example.supabase.co", key: "k" };
const member: CloudSession = { access_token: "acc", refresh_token: "ref", expires_at: 9e9, user_id: "u", email: "a@b.co", anonymous: false };

test("league ladder starts at copper and ends at diamond", () => {
  assert.equal(LEAGUES.length, 8);
  assert.equal(leagueId(1), "copper");
  assert.equal(leagueId(8), "diamond");
  assert.equal(leagueId(0), "copper");
  assert.equal(leagueId(99), "diamond");
  assert.equal(leagueKey(6), "social.league.jade");
});

test("XP and league are read through database functions only", () => {
  for (const call of [xpSummaryRequest(config, member), leagueMineRequest(config, member), friendRatingRequest(config, member)]) {
    assert.match(call.url, /\/rest\/v1\/rpc\/(xp_summary|league_mine|friend_rating)$/);
    assert.equal(call.method, "POST");
  }
});

test("XP summary is clamped to whole non-negative numbers", () => {
  assert.deepEqual(parseXpSummary({ total: 120.4, week: -3, today: "x" }), { total: 120, week: 0, today: 0 });
  assert.deepEqual(parseXpSummary(null), { total: 0, week: 0, today: 0 });
});

test("league standings parse public fields and last week's result", () => {
  const league = parseLeague({
    week_start: "2026-12-13",
    ends_at: "2026-12-19T22:00:00+00:00",
    tier: 3,
    joined: true,
    up: 1,
    down: 1,
    members: [{ handle: "a", xp: 50, me: true, avatar: "crown", user_id: "secret" }, { nope: 1 }],
    last: { week_start: "2026-12-06", tier: 2, rank: 1, result: "up" },
  });
  assert.equal(league?.members.length, 1);
  assert.deepEqual(Object.keys(league!.members[0]).sort(), ["avatar", "display_name", "handle", "me", "xp"]);
  assert.equal(league?.last?.result, "up");
  assert.equal(parseLeague({ week_start: "x" }), null);
  assert.equal(parseLeague({ week_start: "a", ends_at: "b", last: { result: "boss" } })?.last, null);
});

test("standings zones follow the server rule", () => {
  assert.equal(leagueZone(1, 6, 1, 1, 60), "up");
  assert.equal(leagueZone(1, 6, 1, 1, 0), "stay");
  assert.equal(leagueZone(6, 6, 1, 1, 0), "down");
  assert.equal(leagueZone(3, 6, 1, 1, 30), "stay");
});

test("time left until the week closes", () => {
  const now = Date.parse("2026-12-17T10:00:00Z");
  assert.deepEqual(timeLeft("2026-12-19T22:00:00Z", now), { days: 2, hours: 12 });
  assert.deepEqual(timeLeft("2026-12-01T00:00:00Z", now), { days: 0, hours: 0 });
});

test("friend rating keeps me and friends with weekly XP", () => {
  const list = parseFriendRating([{ handle: "a", state: "friend", weekly_xp: 40 }, { handle: "me", state: "me", weekly_xp: 10 }, 3]);
  assert.deepEqual(list.map((c) => [c.handle, c.state, c.weekly_xp]), [["a", "friend", 40], ["me", "me", 10]]);
});
