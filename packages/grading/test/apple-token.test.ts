import assert from "node:assert/strict";
import test from "node:test";
import { clientSecretParts, formBody, readRequest, revokePlan, signedInWithApple } from "../../../supabase/functions/apple-token/core.ts";

const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

test("only save-with-code and revoke requests are accepted", () => {
  assert.deepEqual(readRequest({ action: "save", code: "c0de.abc-12" }), { action: "save", code: "c0de.abc-12" });
  assert.equal(readRequest({ action: "save" }), null, "save needs a code");
  assert.deepEqual(readRequest({ action: "revoke" }), { action: "revoke", code: null });
  assert.deepEqual(readRequest({ action: "revoke", code: "bad code with spaces" }), { action: "revoke", code: null });
  assert.equal(readRequest({ action: "drop" }), null);
  assert.equal(readRequest(null), null);
});

test("an Apple account is recognised from providers or identities", () => {
  assert.equal(signedInWithApple({ app_metadata: { providers: ["email", "apple"] } }), true);
  assert.equal(signedInWithApple({ identities: [{ provider: "apple" }] }), true);
  assert.equal(signedInWithApple({ app_metadata: { providers: ["email"] }, identities: [{ provider: "email" }] }), false);
  assert.equal(signedInWithApple(null), false);
});

test("revoke uses the stored token first, then a fresh code, and asks Apple only for Apple accounts", () => {
  assert.equal(revokePlan(true, false, true), "token");
  assert.equal(revokePlan(true, true, true), "token");
  assert.equal(revokePlan(false, true, true), "code");
  assert.equal(revokePlan(false, false, true), "ask");
  assert.equal(revokePlan(false, false, false), "none");
});

test("the client secret is a short-lived ES256 token for appleid.apple.com", () => {
  const [header, claims] = clientSecretParts("KEY123", "TEAM456", "app.biti.hebrew", 1000).split(".");
  assert.deepEqual(decode(header), { alg: "ES256", kid: "KEY123" });
  assert.deepEqual(decode(claims), { iss: "TEAM456", iat: 1000, exp: 1300, aud: "https://appleid.apple.com", sub: "app.biti.hebrew" });
  assert.equal(formBody({ token: "a+b/c", token_type_hint: "refresh_token" }), "token=a%2Bb%2Fc&token_type_hint=refresh_token");
});
