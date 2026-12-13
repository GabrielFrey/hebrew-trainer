import assert from "node:assert/strict";
import test from "node:test";
import type { CloudSession } from "../../../apps/mobile/lib/cloud-api.ts";
import { challengeListRequest, challengeProblem, challengeRespondRequest, challengeSendRequest, parseChallenges } from "../../../apps/mobile/lib/challenges-api.ts";

const config = { url: "https://example.supabase.co", key: "k" };
const member: CloudSession = { access_token: "acc", refresh_token: "ref", expires_at: 9e9, user_id: "u", email: "a@b.co", anonymous: false };

test("challenge calls go through database functions", () => {
  assert.deepEqual(challengeSendRequest(config, member, "@bob", 3).body, { p_handle: "bob", p_days: 3 });
  assert.deepEqual(challengeRespondRequest(config, member, 7, false).body, { p_id: 7, p_accept: false });
  assert.match(challengeListRequest(config, member).url, /\/rpc\/challenge_list$/);
});

test("challenges parse safely", () => {
  const list = parseChallenges([
    { id: 1, sent: true, handle: "bob", days: 3, status: "active", ends_at: "2026-12-20T10:00:00Z", my_xp: 40, their_xp: 25.4, result: null, user_id: "secret" },
    { id: 2, handle: "dan", days: 9, status: "finished", my_xp: -5, their_xp: null, result: "won" },
    { id: 3, handle: "x", status: "hacked" },
    "junk",
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].their_xp, 25);
  assert.equal(list[1].days, 3);
  assert.equal(list[1].my_xp, 0);
  assert.equal(list[1].result, "won");
  assert.ok(!("user_id" in list[0]));
});

test("challenge errors map to messages", () => {
  assert.equal(challengeProblem(400, { message: "challenge_not_friend" }), "not_friend");
  assert.equal(challengeProblem(409, { message: "challenge_exists" }), "exists");
  assert.equal(challengeProblem(400, { message: "challenge_too_many" }), "too_many");
  assert.equal(challengeProblem(500, {}), "failed");
});
