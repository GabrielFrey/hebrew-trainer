import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { CloudSession } from "../../../apps/mobile/lib/cloud-api.ts";
import {
  cleanHandle,
  friendAskRequest,
  friendBlockRequest,
  friendFindRequest,
  friendInviteLink,
  friendListRequest,
  friendProblem,
  friendRespondRequest,
  looksLikeHandle,
  parseFriendCard,
  parseFriendList,
  REPORT_REASONS,
  reportUserRequest,
} from "../../../apps/mobile/lib/friends-api.ts";

const config = { url: "https://example.supabase.co", key: "publishable-key" };
const member: CloudSession = { access_token: "acc", refresh_token: "ref", expires_at: 9e9, user_id: "11111111-1111-4111-8111-111111111111", email: "a@b.co", anonymous: false };

test("nickname input: @, spaces and invite links all reduce to the nickname", () => {
  assert.equal(cleanHandle(" @Bob_2 "), "Bob_2");
  assert.equal(cleanHandle(friendInviteLink("Bob_2")), "Bob_2");
  assert.equal(cleanHandle("Add me in Biti: biti://friends?add=carol"), "carol");
  assert.equal(looksLikeHandle("@ab"), false);
  assert.equal(looksLikeHandle("Иван"), false);
  assert.equal(looksLikeHandle("@alice"), true);
});

test("every friend change is a database function call with the user's token", () => {
  for (const call of [
    friendFindRequest(config, member, "@bob"),
    friendAskRequest(config, member, "bob"),
    friendRespondRequest(config, member, "bob", true),
    friendBlockRequest(config, member, "bob"),
    friendListRequest(config, member),
  ]) {
    assert.match(call.url, /^https:\/\/example\.supabase\.co\/rest\/v1\/rpc\/friend_/);
    assert.equal(call.method, "POST");
    assert.equal(call.headers.Authorization, "Bearer acc");
  }
  assert.deepEqual(friendFindRequest(config, member, "@bob").body, { p_handle: "bob" });
  assert.deepEqual(friendRespondRequest(config, member, "bob", false).body, { p_handle: "bob", p_accept: false });
});

test("a friend card keeps only public fields and safe values", () => {
  const card = parseFriendCard({ handle: "bob", display_name: "Bob", avatar: "crown", league_tier: 12, streak: -3, weekly_xp: null, state: "incoming", email: "x@y.z", user_id: "u" });
  assert.deepEqual(card, { handle: "bob", display_name: "Bob", avatar: "crown", league_tier: 8, streak: 0, weekly_xp: null, state: "incoming" });
  assert.equal(parseFriendCard(null), null);
  assert.equal(parseFriendCard({ handle: "x", avatar: "<script>", state: "boss" })?.avatar, "biti");
  assert.equal(parseFriendCard({ handle: "x", state: "boss" })?.state, "none");
});

test("friend list parses people and blocked, skipping junk", () => {
  const list = parseFriendList({ people: [{ handle: "a", state: "friend" }, 5, null], blocked: [{ handle: "z", avatar: "halo" }, {}] });
  assert.equal(list.people.length, 1);
  assert.deepEqual(list.blocked, [{ handle: "z", avatar: "halo" }]);
  assert.deepEqual(parseFriendList(null), { people: [], blocked: [] });
});

test("database errors map to screen messages", () => {
  assert.equal(friendProblem(400, { message: "friends_not_found" }), "not_found");
  assert.equal(friendProblem(400, { message: "friends_slow_down" }), "slow_down", "searching too often");
  assert.equal(friendProblem(400, { message: "friends_need_profile" }), "need_profile");
  assert.equal(friendProblem(403, { message: "friends_need_account" }), "need_account");
  assert.equal(friendProblem(400, { message: "friends_too_many_requests" }), "too_many_requests");
  assert.equal(friendProblem(400, { message: "friends_too_many" }), "too_many");
  assert.equal(friendProblem(400, { message: "reports_too_many" }), "too_many_reports");
  assert.equal(friendProblem(500, {}), "failed");
});

test("a report goes to report_user with the nickname and a reason the database accepts", () => {
  const call = reportUserRequest(config, member, " @Bob_2 ", "abuse");
  assert.match(call.url, /\/rest\/v1\/rpc\/report_user$/);
  assert.deepEqual(call.body, { target: "Bob_2", reason: "abuse" });
  const sql = readFileSync(new URL("../../../supabase/migrations/20261220120000_social_reports.sql", import.meta.url), "utf8");
  const allowed = sql.match(/reports_reason check \(reason in \(([^)]+)\)/)?.[1] ?? "";
  assert.deepEqual([...allowed.matchAll(/'([a-z]+)'/g)].map((m) => m[1]), [...REPORT_REASONS]);
});
