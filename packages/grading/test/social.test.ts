import assert from "node:assert/strict";
import test from "node:test";
import type { CloudSession } from "../../../apps/mobile/lib/cloud-api.ts";
import {
  AVATARS,
  appleAlreadyLinked,
  appleCodeSaveRequest,
  appleRevokeRequest,
  appleRevokeResult,
  appleTokenRequest,
  deleteAccountRequest,
  handleAvailableRequest,
  handleProblem,
  myProfileRequest,
  parseProfile,
  saveProblem,
  saveProfileRequest,
} from "../../../apps/mobile/lib/social-api.ts";
import { OUTFITS } from "../../../apps/mobile/lib/outfits.ts";

const config = { url: "https://example.supabase.co", key: "publishable-key" };
const USER = "11111111-1111-4111-8111-111111111111";
const member: CloudSession = { access_token: "acc", refresh_token: "ref", expires_at: 9e9, user_id: USER, email: "a@b.co", anonymous: false };
const guest: CloudSession = { ...member, email: null, anonymous: true };

test("nickname rule matches the database check", () => {
  assert.equal(handleProblem("ab"), "short");
  assert.equal(handleProblem("a".repeat(21)), "long");
  assert.equal(handleProblem("Иван"), "chars");
  assert.equal(handleProblem("with space"), "chars");
  assert.equal(handleProblem("Alice_1"), null);
});

test("every avatar is plain Biti or an existing outfit", () => {
  const outfits = new Set(OUTFITS.map((o) => o.id as string));
  for (const id of AVATARS) assert.ok(id === "biti" || outfits.has(id), id);
  for (const id of AVATARS) assert.match(id, /^[a-z0-9_-]{1,24}$/);
});

test("profile requests read and write only the signed-in user's row", () => {
  const read = myProfileRequest(config, member);
  assert.equal(read.method, "GET");
  assert.ok(read.url.endsWith(`user_id=eq.${USER}`));
  assert.equal(read.headers.Authorization, "Bearer acc");
  const draft = { handle: " Alice_1 ", display_name: "Alice", avatar: "crown", ui_lang: "uk" as const, course_id: "he-uk" };
  const insert = saveProfileRequest(config, member, draft, false);
  assert.equal(insert.method, "POST");
  assert.deepEqual((insert.body as Record<string, unknown>).user_id, USER);
  assert.equal((insert.body as Record<string, unknown>).handle, "Alice_1");
  const patch = saveProfileRequest(config, member, draft, true);
  assert.equal(patch.method, "PATCH");
  assert.ok(!("user_id" in (patch.body as Record<string, unknown>)), "user_id is not updatable");
  assert.ok(!("league_tier" in (patch.body as Record<string, unknown>)), "the client never writes the league");
  assert.deepEqual(handleAvailableRequest(config, member, " bob ").body, { p_handle: "bob" });
  assert.ok(deleteAccountRequest(config, member).url.endsWith("/rest/v1/rpc/delete_my_account"));
});

test("Apple links to the anonymous user, and signs in plainly otherwise", () => {
  const link = appleTokenRequest(config, "idtok", "raw", guest);
  assert.equal(link.url, "https://example.supabase.co/auth/v1/token?grant_type=id_token");
  assert.equal(link.headers.Authorization, "Bearer acc");
  assert.deepEqual(link.body, { provider: "apple", id_token: "idtok", nonce: "raw", link_identity: true });
  const plain = appleTokenRequest(config, "idtok", "raw", null);
  assert.equal(plain.headers.Authorization, "Bearer publishable-key");
  assert.ok(!("link_identity" in (plain.body as Record<string, unknown>)));
  assert.ok(!("link_identity" in (appleTokenRequest(config, "idtok", "raw", member).body as Record<string, unknown>)), "a registered user is not re-linked");
  assert.equal(appleAlreadyLinked(422, { error_code: "identity_already_exists" }), true);
  assert.equal(appleAlreadyLinked(400, { msg: "bad id token" }), false);
  // The Apple ID's email already has a Biti account from an email code: sign in to it instead.
  assert.equal(appleAlreadyLinked(400, { code: 400, error_code: "email_exists", msg: "A user with this email address has already been registered" }), true);
});

test("save errors map to the messages the form shows", () => {
  assert.equal(saveProblem(400, { code: "23514", message: "name_not_allowed" }), "offensive");
  assert.equal(saveProblem(409, { code: "23505", message: "duplicate key value" }), "taken");
  assert.equal(saveProblem(400, { code: "23514", message: "handle_reserved" }), "reserved");
  assert.equal(saveProblem(400, { code: "23514", message: "new row violates check constraint" }), "invalid");
  assert.equal(saveProblem(403, { code: "42501", message: "new row violates row-level security policy" }), "anonymous");
  assert.equal(saveProblem(500, null), "failed");
});

test("profile rows parse defensively", () => {
  assert.equal(parseProfile([]), null);
  const p = parseProfile([{ user_id: USER, handle: "bob", avatar: "unknown-thing", league_tier: 3 }]);
  assert.equal(p?.avatar, "biti");
  assert.equal(p?.league_tier, 3);
  assert.equal(p?.time_zone, "Asia/Jerusalem");
});

test("the Apple token function gets the code once and revokes before deletion", () => {
  const save = appleCodeSaveRequest(config, member, "c0de.abc");
  assert.equal(save.url, "https://example.supabase.co/functions/v1/apple-token");
  assert.equal(save.method, "POST");
  assert.equal(save.headers.Authorization, "Bearer acc");
  assert.deepEqual(save.body, { action: "save", code: "c0de.abc" });
  assert.deepEqual(appleRevokeRequest(config, member).body, { action: "revoke" });
  assert.deepEqual(appleRevokeRequest(config, member, "c0de.abc").body, { action: "revoke", code: "c0de.abc" });
  assert.equal(appleRevokeResult(200, { revoked: true }), "done");
  assert.equal(appleRevokeResult(200, { revoked: false }), "done");
  assert.equal(appleRevokeResult(200, { needs_apple: true }), "needs_apple");
  // Not deployed or not configured yet: the account is still deleted, as the learner asked.
  assert.equal(appleRevokeResult(404, null), "unavailable");
  assert.equal(appleRevokeResult(503, { error: "not_configured" }), "unavailable");
});
