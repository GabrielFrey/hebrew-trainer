import assert from "node:assert/strict";
import test from "node:test";
import type { CloudSession } from "../../../apps/mobile/lib/cloud-api.ts";
import { badgesRequest, eventShare, eventsRequest, parseBadges, parseEvents } from "../../../apps/mobile/lib/events-api.ts";

const config = { url: "https://example.supabase.co", key: "k" };
const member: CloudSession = { access_token: "acc", refresh_token: "ref", expires_at: 9e9, user_id: "u", email: null, anonymous: true };

test("events are asked in the interface language", () => {
  assert.deepEqual(eventsRequest(config, member, "he").body, { p_lang: "he" });
  assert.match(badgesRequest(config, member, "ru").url, /\/rpc\/my_badges$/);
});

test("events parse with progress clamped to the goal", () => {
  const list = parseEvents([
    { id: "sprint", title: "Sprint", body: "Earn 30 XP", badge: "🔥", goal_xp: 30, progress: 45, earned: true, state: "active", starts_at: "a", ends_at: "b" },
    { id: "x", title: "X", goal_xp: -1, progress: -3, state: "weird" },
    { title: "no id" },
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].progress, 30);
  assert.equal(eventShare(list[0]), 1);
  assert.equal(list[1].goal_xp, 1);
  assert.equal(list[1].state, "active");
  assert.equal(list[1].badge, "⭐");
});

test("badges parse safely", () => {
  assert.deepEqual(parseBadges([{ event_id: "sprint", badge: "🔥", title: "Sprint", earned_at: "t" }, 5]), [{ event_id: "sprint", badge: "🔥", title: "Sprint", earned_at: "t" }]);
  assert.deepEqual(parseBadges(null), []);
});
