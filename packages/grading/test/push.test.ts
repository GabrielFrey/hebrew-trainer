import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { apnsBody, apnsJwtParts, apnsUrl, base64url, isDeadToken, pushText, type PushKind, type Strings } from "../../../supabase/functions/push-send/core.ts";

const strings = JSON.parse(readFileSync(new URL("../../../supabase/functions/push-send/strings.json", import.meta.url), "utf8")) as Strings;
const LANGS = ["en", "ru", "he", "uk", "es", "fr"];
const CASES: [PushKind, Record<string, unknown>][] = [
  ["friend_request", { handle: "bob" }],
  ["friend_accepted", { handle: "bob" }],
  ["challenge_new", { handle: "bob", days: 3 }],
  ["challenge_accepted", { handle: "bob", days: 1 }],
  ["challenge_result", { handle: "bob", result: "won" }],
  ["challenge_result", { handle: "bob", result: "lost" }],
  ["challenge_result", { handle: "bob", result: "draw" }],
  ["league_result", { result: "up", tier: 2, rank: 1 }],
  ["league_result", { result: "down", tier: 1, rank: 6 }],
  ["league_result", { result: "stay", tier: 8, rank: 3 }],
  ["badge", { event_id: "e", badge: "🌳", title: { en: "Tu BiShvat", ru: "Ту би-Шват" } }],
];

test("every push has a full text in every language", () => {
  for (const lang of LANGS) {
    for (const [kind, args] of CASES) {
      const text = pushText(kind, args, lang, strings);
      assert.ok(text, `${lang} ${kind}`);
      assert.doesNotMatch(`${text.title} ${text.body}`, /\{\w+\}/, `${lang} ${kind} left a placeholder`);
      assert.ok(text.title && text.body);
    }
  }
});

test("push texts name the person, league and plural days", () => {
  assert.equal(pushText("challenge_new", { handle: "bob", days: 3 }, "ru", strings)?.body.includes("@bob"), true);
  assert.match(pushText("challenge_new", { handle: "bob", days: 3 }, "ru", strings)!.body, /3 дня/);
  assert.match(pushText("league_result", { result: "up", tier: 2, rank: 1 }, "en", strings)!.body, /Bronze/);
  assert.equal(pushText("league_result", { result: "up", tier: 2 }, "en", strings)?.url, "biti://league");
  assert.match(pushText("badge", { badge: "🌳", title: { en: "Tu BiShvat" } }, "fr", strings)!.body, /Tu BiShvat/);
  assert.equal(pushText("friend_request", { handle: "x" }, "xx", strings)?.title, strings.en.push.friend_request.title);
});

test("APNs request shape", () => {
  assert.equal(apnsUrl("ab", true), "https://api.sandbox.push.apple.com/3/device/ab");
  assert.equal(apnsUrl("ab", false), "https://api.push.apple.com/3/device/ab");
  const body = JSON.parse(apnsBody({ title: "T", body: "B", url: "biti://friends" }));
  assert.deepEqual(body, { aps: { alert: { title: "T", body: "B" }, sound: "default" }, url: "biti://friends", body: { url: "biti://friends" } });
  const [h, c] = apnsJwtParts("KEY", "TEAM", 100).split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url").toString()), { alg: "ES256", kid: "KEY" });
  assert.deepEqual(JSON.parse(Buffer.from(c, "base64url").toString()), { iss: "TEAM", iat: 100 });
  assert.equal(base64url(new Uint8Array([251, 255])), "-_8");
});

test("dead tokens are recognised", () => {
  assert.equal(isDeadToken(410, "Unregistered"), true);
  assert.equal(isDeadToken(400, "BadDeviceToken"), true);
  assert.equal(isDeadToken(400, "PayloadTooLarge"), false);
  assert.equal(isDeadToken(500, undefined), false);
});

test("bundled push strings match the translation files", () => {
  const ui = (lang: string) => JSON.parse(readFileSync(new URL(`../../../content/l10n/ui/social.${lang}.json`, import.meta.url), "utf8"));
  for (const lang of LANGS) {
    assert.deepEqual(strings[lang].push, ui(lang).push, `${lang}: run python3 scripts/build_push_strings.py`);
    assert.deepEqual(strings[lang].league, ui(lang).league);
  }
});

test("phone side: tokens and tap routes", async () => {
  const { cleanApnsToken, parsePushSettings, pushRoute, pushRegisterRequest } = await import("../../../apps/mobile/lib/push-api.ts");
  assert.equal(cleanApnsToken("<" + "AB".repeat(32) + ">"), "ab".repeat(32));
  assert.equal(cleanApnsToken("short"), null);
  assert.equal(cleanApnsToken(42), null);
  assert.equal(pushRoute({ url: "biti://friends" }), "/friends");
  assert.equal(pushRoute({ url: "biti://league" }), "/league");
  assert.equal(pushRoute({ url: "https://evil.example" }), null);
  assert.deepEqual(parsePushSettings({ challenges: false, devices: 2 }), { friends: true, challenges: false, leagues: true, events: true, devices: 2 });
  const call = pushRegisterRequest({ url: "https://x.supabase.co", key: "k" }, { access_token: "a", refresh_token: "r", expires_at: 1, user_id: "u", email: "e", anonymous: false }, "ab".repeat(32), "he", false);
  assert.deepEqual(call.body, { p_token: "ab".repeat(32), p_lang: "he", p_sandbox: false });
});
