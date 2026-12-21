import assert from "node:assert/strict";
import test from "node:test";
import type { CloudSession } from "../../../apps/mobile/lib/cloud-api.ts";
import { LEAGUE_BOTS, LEAGUE_HEBREW, LEAGUES, leagueBot } from "../../../apps/mobile/lib/leagues.ts";
import {
  boardPlaces,
  courseFlag,
  leagueBoardRequest,
  parseBoard,
  parseHiddenPlaces,
  parseProfileMore,
  profileMoreRequest,
  resultToShow,
  ribbonState,
  sinceParts,
  stageSaveRequest,
  tierAfter,
  xpGain,
  zoneLines,
  zoneRows,
} from "../../../apps/mobile/lib/me-api.ts";

const config = { url: "https://example.supabase.co", key: "k" };
const member: CloudSession = { access_token: "acc", refresh_token: "ref", expires_at: 9e9, user_id: "u1", email: "a@b.co", anonymous: false };

test("every league has a robot look and a Hebrew word", () => {
  for (const id of LEAGUES) {
    const look = LEAGUE_BOTS[id];
    for (const color of [look.body, look.plate, look.outline, look.accent, look.backdrop]) assert.match(color, /^#[0-9A-F]{6}$/i);
    assert.match(LEAGUE_HEBREW[id], /[֐-׿]/);
  }
  assert.equal(new Set(LEAGUES.map((id) => LEAGUE_BOTS[id].antenna)).size, 8, "each league has its own antenna");
  assert.equal(new Set(LEAGUES.map((id) => LEAGUE_BOTS[id].eyes)).size, 8, "and its own eyes");
  assert.equal(leagueBot(0), LEAGUE_BOTS.copper);
  assert.equal(leagueBot(9), LEAGUE_BOTS.diamond);
});

test("the board is read through league_board and keeps league_mine's fields", () => {
  const call = leagueBoardRequest(config, member);
  assert.match(call.url, /\/rest\/v1\/rpc\/league_board$/);
  assert.equal(call.method, "POST");
  const board = parseBoard({
    week_start: "2026-12-14",
    ends_at: "2026-12-20T22:00:00Z",
    tier: 3,
    joined: true,
    up: 7,
    down: 5,
    members: [
      { handle: "a", display_name: "A", avatar: "cap", xp: 50, me: false, course_id: "he-ru", stage: "beginner" },
      { handle: "b", display_name: "", avatar: "nope", xp: 10, me: true, course_id: "<x>", stage: "Bad Stage" },
    ],
    last: null,
  });
  assert.ok(board);
  assert.equal(board.tier, 3);
  assert.deepEqual(board.members.map((m) => [m.handle, m.course_id, m.stage, m.avatar]), [
    ["a", "he-ru", "beginner", "cap"],
    ["b", null, null, "biti"],
  ]);
  assert.equal(parseBoard({ members: [] }), null);
});

test("profile extras and the stage write", () => {
  assert.match(profileMoreRequest(config, member).url, /select=created_at,stage&user_id=eq\.u1$/);
  assert.deepEqual(parseProfileMore([{ created_at: "2026-11-29T23:12:11Z", stage: "beginner" }]), { created_at: "2026-11-29T23:12:11Z", stage: "beginner" });
  assert.deepEqual(parseProfileMore([]), { created_at: null, stage: null });
  const save = stageSaveRequest(config, member, "elementary");
  assert.equal(save?.method, "PATCH");
  assert.deepEqual(save?.body, { stage: "elementary" });
  assert.match(save!.url, /profiles\?user_id=eq\.u1$/);
  assert.equal(stageSaveRequest(config, member, "Not A Stage"), null);
});

test("since date, flags", () => {
  assert.deepEqual(sinceParts("2026-11-15T12:00:00Z"), { month: 11, year: 2026 });
  assert.equal(sinceParts("never"), null);
  assert.equal(courseFlag("he-ru"), "🏳️"); // neutral, not a state flag
  assert.equal(courseFlag("he-fr"), "🇫🇷");
  assert.equal(courseFlag(null), "🌐");
});

test("zone lines follow the server's up and down counts", () => {
  assert.deepEqual(zoneLines(30, 7, 5), { afterUp: 6, beforeDown: 25 });
  assert.deepEqual(zoneLines(30, 0, 0), { afterUp: null, beforeDown: null });
  assert.deepEqual(zoneLines(5, 7, 0), { afterUp: null, beforeDown: null }, "everyone goes up: no line");
  assert.deepEqual(zoneLines(4, 2, 3), { afterUp: 1, beforeDown: null }, "zones never cross");
  assert.deepEqual(zoneLines(10, 3, 2), { afterUp: 2, beforeDown: 8 });
});

test("ribbon, XP gain, week result", () => {
  assert.deepEqual([1, 3, 4, 8].map((t) => ribbonState(t, 3)), ["done", "current", "locked", "locked"]);
  assert.equal(xpGain(null, "w1", 40), 0);
  assert.equal(xpGain({ week: "w0", xp: 10 }, "w1", 40), 0);
  assert.equal(xpGain({ week: "w1", xp: 10 }, "w1", 40), 30);
  assert.equal(xpGain({ week: "w1", xp: 50 }, "w1", 40), 0);
  const last = { week_start: "w0", tier: 2, rank: 3, result: "up" as const };
  assert.equal(resultToShow(last, null), last);
  assert.equal(resultToShow(last, "w0"), null);
  assert.equal(resultToShow(null, null), null);
  assert.equal(tierAfter(last), 3);
  assert.equal(tierAfter({ ...last, tier: 1, result: "down" }), 1);
  assert.equal(tierAfter({ ...last, tier: 8, result: "up" }), 8);
});

test("a blocked player leaves the table, and everyone else keeps their place and zone", () => {
  assert.deepEqual(parseHiddenPlaces([3, 1, "x", 0, 2.5]), [1, 3]);
  assert.deepEqual(parseHiddenPlaces({ message: "no such function" }), []);
  assert.deepEqual(boardPlaces(3, []), { ranks: [1, 2, 3], total: 3 });
  assert.deepEqual(boardPlaces(4, [1, 3]), { ranks: [2, 4, 5, 6], total: 6 });
  assert.deepEqual(boardPlaces(2, [9]), { ranks: [1, 2], total: 3 }, "a stale place never breaks the list");
  const lines = (hidden: number[], count: number, up: number, down: number) => {
    const { ranks, total } = boardPlaces(count - hidden.length, hidden);
    return zoneRows(ranks, total, up, down);
  };
  assert.deepEqual(lines([], 10, 3, 2), zoneLines(10, 3, 2), "nobody hidden: the same lines");
  assert.deepEqual(lines([2], 10, 3, 2), { afterUp: 1, beforeDown: 7 });
  assert.deepEqual(lines([9], 10, 3, 2), { afterUp: 2, beforeDown: 8 });
  assert.deepEqual(lines([1], 10, 1, 1), { afterUp: null, beforeDown: 8 }, "the only promotion place is hidden");
});
