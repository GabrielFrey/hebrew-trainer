import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  anonymousSignupRequest,
  emailOtpRequest,
  emailStepAfterUpdate,
  linkEmailRequest,
  parseCloudSession,
  readCloudConfig,
  verifyEmailRequest,
  type CloudSession,
  type HttpResult,
} from "../../../apps/mobile/lib/cloud-api.ts";
import {
  applySnapshot,
  mergeProgress,
  planSync,
  prefsPatch,
  snapshotFromSession,
  stampSnapshot,
  type ProgressSnapshot,
} from "../../../apps/mobile/lib/progress-sync.ts";
import { confirmProgressEmail, farewellSync, requestProgressEmail, restoreFromCloud, runSync, type SyncDeps } from "../../../apps/mobile/lib/progress-sync-run.ts";
import type { LocalSession } from "../../../apps/mobile/lib/session.ts";
import type { SrsCard } from "../../../apps/mobile/lib/offline-content.ts";

const root = join(import.meta.dirname, "../../..");
const USER = "11111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-11-30T00:30:00.000Z");
const ENV = {
  EXPO_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-key",
};

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function card(id: string, due: string): SrsCard {
  return { id, kind: "word", prompt: { he: id }, accepted: [id], step: 1, due_day: due };
}

function session(patch: Partial<LocalSession> = {}): LocalSession {
  return {
    source: "local",
    token: "local:tok",
    user: {
      id: "local-user",
      display_name: "Gabriel",
      role: "learner",
      ui_language: "en",
      timezone: "UTC",
      motivation: "aliyah",
      xp_total: 24,
      streak: 2,
      hearts: 4,
      league: "bronze",
      level: "beginner",
      daily_goal_xp: 20,
      daily_goal_lessons: 1,
      niqqud_default: true,
      translit_default: true,
      course_id: "he-en",
    },
    done: { "aleph-1": 1 },
    attempts: { current: { id: "attempt-1", slug: "aleph-1", results: {}, combo: 0, hint_level: 0 } },
    badges: ["beginner"],
    srs: { shalom: card("shalom", "2026-12-01") },
    streak: { count: 2, last_day: "2026-11-29", freeze_week: null },
    daily: { day: "2026-11-30", xp: 24 },
    errors: { meaning: 2 },
    ...patch,
  };
}

function prefs() {
  return { answerMode: "he" as const, translit: true, niqqud: true };
}

function stamped(value: LocalSession = session(), now = "2026-11-30T00:30:00.000Z"): ProgressSnapshot {
  return stampSnapshot(null, snapshotFromSession(value, prefs()), now);
}

type Call = { url: string; method: string; body: unknown };

function harness(opts: {
  env?: Record<string, string | undefined>;
  local?: LocalSession | null;
  cloud?: CloudSession | null;
  reply: (call: Call) => HttpResult;
}) {
  const calls: Call[] = [];
  let local = opts.local === undefined ? session() : opts.local;
  let cloud = opts.cloud === undefined ? null : opts.cloud;
  let baseline: ProgressSnapshot | null = null;
  let saved: LocalSession | null = null;
  const prefWrites: unknown[] = [];
  const deps: SyncDeps = {
    env: opts.env ?? ENV,
    nowMs: () => NOW,
    async fetch(url, init) {
      const call = { url, method: init.method || "GET", body: init.body ? JSON.parse(String(init.body)) : undefined };
      calls.push(call);
      return opts.reply(call);
    },
    async loadSession() {
      return local;
    },
    async saveSession(next) {
      saved = next;
      local = next;
    },
    loadPrefs: prefs,
    async savePrefs(patch) {
      prefWrites.push(patch);
    },
    async loadCloud() {
      return cloud;
    },
    async saveCloud(next) {
      cloud = next;
    },
    async loadBaseline() {
      return baseline;
    },
    async saveBaseline(snap) {
      baseline = snap;
    },
  };
  return { deps, calls, prefWrites, saved: () => saved, cloud: () => cloud, baseline: () => baseline };
}

function cloudSession(patch: Partial<CloudSession> = {}): CloudSession {
  return {
    access_token: "access",
    refresh_token: "refresh",
    expires_at: Math.floor(NOW / 1000) + 3600,
    user_id: USER,
    email: null,
    anonymous: true,
    ...patch,
  };
}

function emptyTables(call: Call): HttpResult | null {
  if (call.method === "GET" && call.url.includes("/rest/v1/")) return { status: 200, body: [] };
  return null;
}

test("sync stays off without both https env vars and does not touch the network", async () => {
  assert.equal(readCloudConfig({}), null);
  assert.equal(readCloudConfig({ EXPO_PUBLIC_SUPABASE_URL: "https://example.supabase.co" }), null);
  assert.equal(readCloudConfig({ EXPO_PUBLIC_SUPABASE_URL: "http://example.supabase.co", EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k" }), null);
  // Plain http is allowed only for a local stack on this machine.
  assert.deepEqual(readCloudConfig({ EXPO_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321/", EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k" }), { url: "http://127.0.0.1:54321", key: "k" });
  for (const url of ["http://127.0.0.1.evil.com", "http://localhost.example.com:54321", "http://192.168.1.5:54321", "http://127.0.0.1:54321/x"]) {
    assert.equal(readCloudConfig({ EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k" }), null, url);
  }
  const box = harness({
    env: {},
    reply() {
      throw new Error("fetch");
    },
  });
  assert.equal(await runSync(box.deps), "disabled");
  assert.equal(box.calls.length, 0);
  assert.equal(box.saved(), null);
});

test("an empty cloud copy uploads local lessons and does not wipe them", async () => {
  const box = harness({
    cloud: cloudSession(),
    reply(call) {
      const empty = emptyTables(call);
      if (empty) return empty;
      return { status: 201, body: {} };
    },
  });
  assert.equal(await runSync(box.deps), "synced");
  assert.equal(box.saved(), null);
  const lessonPost = box.calls.find((call) => call.method === "POST" && call.url.includes("progress_lessons"));
  assert.ok(lessonPost);
  const lessons = lessonPost.body as Array<{ slug: string; score: number }>;
  assert.equal(lessons[0].slug, "aleph-1");
  assert.equal(lessons[0].score, 1);
  const profile = box.calls.find((call) => call.method === "POST" && call.url.includes("progress_profile"));
  assert.equal((profile?.body as { xp_total: number }).xp_total, 24);
  assert.equal(box.calls.some((call) => call.url.includes("/auth/demo")), false);
});

test("a later cloud profile cannot erase a finished lesson or an open attempt", async () => {
  const box = harness({
    cloud: cloudSession(),
    reply(call) {
      if (call.url.includes("progress_profile") && call.method === "GET") {
        return {
          status: 200,
          body: [
            {
              xp_total: 0,
              hearts: 5,
              heart_clock: null,
              streak: null,
              daily: null,
              daily_lessons: null,
              history: [],
              errors: {},
              badges: [],
              settings: { ui_language: "fr", motivation: "travel", daily_goal_xp: 20, daily_goal_lessons: 2, niqqud_default: true, translit_default: true, course_id: "he-fr", display_name: "Gabriel", answer_mode: "latin" },
              updated_at: "2026-11-30T02:00:00.000Z",
            },
          ],
        };
      }
      const empty = emptyTables(call);
      if (empty) return empty;
      return { status: 201, body: {} };
    },
  });
  assert.equal(await runSync(box.deps), "synced");
  const saved = box.saved();
  assert.ok(saved);
  assert.equal(saved.token, "local:tok");
  assert.equal(saved.attempts.current?.id, "attempt-1");
  assert.equal(saved.done["aleph-1"], 1);
  assert.equal(saved.user.xp_total, 24);
  assert.equal(saved.user.ui_language, "fr");
  assert.equal(saved.user.level, "beginner");
  assert.equal(saved.srs?.shalom?.id, "shalom");
  assert.deepEqual(box.prefWrites[0], { answerMode: "latin", translit: true, niqqud: true });
  assert.equal("reminderHour" in (box.prefWrites[0] as object), false);
});

test("merge keeps the higher XP and score, the newer SRS card, and the later streak", () => {
  const local = stamped();
  const remote = stamped();
  remote.xp_total = 80;
  remote.lessons["aleph-1"] = { score: 0.4, credited: false, updated_at: "2026-11-30T01:00:00.000Z" };
  remote.lessons["bet-1"] = { score: 1, credited: false, updated_at: "2026-11-30T01:00:00.000Z" };
  remote.srs.shalom = { card: card("shalom", "2026-11-01"), updated_at: "2026-11-01T00:00:00.000Z" };
  remote.srs.toda = { card: card("toda", "2026-12-02"), updated_at: "2026-11-30T01:00:00.000Z" };
  remote.exams.alef = { best: 0.5, passed: false, attempts: 1, retry_at: null, updated_at: "2026-11-30T01:00:00.000Z" };
  remote.streak = { count: 1, last_day: "2026-11-28", freeze_week: null };
  remote.daily = { day: "2026-11-30", xp: 10 };
  remote.errors = { meaning: 1, final_forms: 3 };
  remote.profile_updated_at = "2026-11-29T00:00:00.000Z";
  remote.settings = { ...remote.settings, ui_language: "ru" };
  const merged = mergeProgress(local, remote);
  assert.equal(merged.xp_total, 80);
  assert.equal(merged.lessons["aleph-1"].score, 1);
  assert.equal(merged.lessons["bet-1"].score, 1);
  assert.equal(merged.srs.shalom.card.due_day, "2026-12-01");
  assert.equal(merged.srs.toda.card.id, "toda");
  assert.equal(merged.streak?.last_day, "2026-11-29");
  assert.equal(merged.streak?.count, 2);
  assert.equal(merged.daily?.xp, 24);
  assert.equal(merged.errors.meaning, 2);
  assert.equal(merged.errors.final_forms, 3);
  assert.equal(merged.settings.ui_language, "en");
  const applied = applySnapshot(session(), merged);
  assert.equal(applied.token, "local:tok");
  assert.equal(applied.attempts.current?.id, "attempt-1");
  assert.equal(applied.user.xp_total, 80);
  assert.equal(applied.done["bet-1"], 1);
  const examLocal = stamped();
  examLocal.exams.alef = { best: 0.9, passed: true, attempts: 2, retry_at: "2026-12-01", updated_at: "2026-11-20T00:00:00.000Z" };
  const examRemote = stamped();
  examRemote.exams.alef = { best: 0.4, passed: false, attempts: 4, retry_at: null, updated_at: "2026-11-30T00:00:00.000Z" };
  const exams = mergeProgress(examLocal, examRemote);
  assert.equal(exams.exams.alef.best, 0.9);
  assert.equal(exams.exams.alef.passed, true);
  assert.equal(exams.exams.alef.attempts, 4);
  assert.equal(mergeProgress(local, null).lessons["aleph-1"].score, 1);
  const plan = planSync(local, null);
  assert.equal(plan.writeLocal, false);
  assert.equal(plan.push, true);
  assert.deepEqual(Object.keys(prefsPatch(merged)).sort(), ["answerMode", "niqqud", "translit"]);
});

test("anonymous sign-in, email link and a code never use the demo route", async () => {
  const config = readCloudConfig(ENV);
  assert.ok(config);
  const signup = anonymousSignupRequest(config);
  assert.equal(signup.method, "POST");
  assert.equal(signup.url, "https://example.supabase.co/auth/v1/signup");
  assert.deepEqual(signup.body, {});
  assert.equal(signup.headers.apikey, "publishable-key");
  const link = linkEmailRequest(config, "access", "learner@example.com");
  assert.equal(link.method, "PUT");
  assert.equal(link.url, "https://example.supabase.co/auth/v1/user");
  assert.deepEqual(link.body, { email: "learner@example.com" });
  assert.equal(emailStepAfterUpdate(422, { error_code: "email_exists" }), "otp");
  // With email confirmation on, Supabase keeps the address in new_email and mails a code: not linked yet.
  assert.equal(emailStepAfterUpdate(200, { email: "", new_email: "learner@example.com" }, "learner@example.com"), "pending");
  assert.equal(emailStepAfterUpdate(200, { email: "Learner@Example.com" }, "learner@example.com"), "linked");
  const otp = emailOtpRequest(config, "learner@example.com");
  assert.equal(otp.url, "https://example.supabase.co/auth/v1/otp");
  assert.equal((otp.body as { create_user: boolean }).create_user, false);
  const verify = verifyEmailRequest(config, "learner@example.com", "123456", "email");
  assert.equal(verify.url, "https://example.supabase.co/auth/v1/verify");
  const parsed = parseCloudSession(
    { access_token: "a", refresh_token: "r", expires_in: 3600, user: { id: USER, is_anonymous: true, email: null } },
    NOW,
  );
  assert.equal(parsed?.user_id, USER);
  assert.equal(parsed?.anonymous, true);

  const box = harness({
    cloud: cloudSession(),
    reply(call) {
      if (call.url.endsWith("/auth/v1/user")) return { status: 422, body: { error_code: "email_exists", msg: "already registered" } };
      if (call.url.endsWith("/auth/v1/otp")) return { status: 200, body: {} };
      return { status: 500, body: {} };
    },
  });
  assert.equal(await requestProgressEmail(box.deps, "learner@example.com"), "sent");
  assert.equal(await requestProgressEmail(box.deps, "not-an-email"), "invalid");
  assert.equal(box.calls.some((call) => call.url.includes("/auth/demo")), false);

  const restore = harness({
    cloud: cloudSession(),
    reply(call) {
      if (call.url.endsWith("/auth/v1/verify")) {
        return {
          status: 200,
          body: { access_token: "next", refresh_token: "next-r", expires_in: 3600, user: { id: USER, email: "learner@example.com", is_anonymous: false } },
        };
      }
      const empty = emptyTables(call);
      if (empty) return empty;
      return { status: 201, body: {} };
    },
  });
  assert.equal(await confirmProgressEmail(restore.deps, "learner@example.com", "123456"), "restored");
  assert.equal(restore.cloud()?.anonymous, false);
  assert.equal(restore.saved(), null);
  assert.equal(restore.calls.some((call) => call.url.includes("/auth/demo")), false);
});

test("the migration is idempotent, locked to the signed-in user, and the project ref is not in the source", () => {
  const sql = read("supabase/migrations/20261130003000_progress_sync.sql");
  assert.match(sql, /create table if not exists public.progress_profile/i);
  assert.match(sql, /create table if not exists public.progress_lessons/i);
  assert.match(sql, /create table if not exists public.progress_srs/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /auth\.uid\(\) = user_id/);
  assert.match(sql, /drop policy if exists progress_profile_own/i);
  assert.match(sql, /drop trigger if exists progress_srs_merge/i);
  const files = [
    "apps/mobile/lib/cloud-api.ts",
    "apps/mobile/lib/progress-sync.ts",
    "apps/mobile/lib/progress-sync-run.ts",
    "apps/mobile/lib/progress-cloud.ts",
    "apps/mobile/components/CloudSyncCard.tsx",
    "apps/mobile/.env.example",
    ".env.example",
    "supabase/migrations/20261130003000_progress_sync.sql",
  ];
  for (const rel of files) {
    const text = read(rel);
    assert.equal(text.includes("qkblncdftevuqvdkxkdx"), false, rel);
    assert.equal(text.includes("/auth/demo"), false, rel);
  }
  const card = read("apps/mobile/components/CloudSyncCard.tsx");
  assert.match(card, /if \(!cloudSyncAvailable\(\)\) return null/);
  for (const code of ["en", "ru", "he", "uk", "es", "fr"]) {
    const dict = read(`packages/i18n/src/${code}.ts`);
    for (const key of ["syncTitle", "syncNote", "syncEmail", "syncSend", "syncCode", "syncConfirm", "syncSent", "syncLinked", "syncRestored", "syncFailed", "syncEmailInvalid"]) {
      assert.match(dict, new RegExp(`${key}: "`), `${code} ${key}`);
    }
  }
  const offline = read("apps/mobile/package.json");
  assert.match(offline, /progress-sync\.test\.ts/);
});

test("a session whose user was deleted elsewhere is recognised", async () => {
  const { cloudUserGone } = await import("../../../apps/mobile/lib/cloud-api.ts");
  assert.equal(cloudUserGone(403, { code: 403, error_code: "user_not_found", msg: "User from sub claim in JWT does not exist" }), true);
  assert.equal(cloudUserGone(403, { error_code: "email_exists" }), false);
  assert.equal(cloudUserGone(500, { error_code: "user_not_found" }), false);
});

test("sign-out uploads the last progress to the old account and writes nothing back to the phone", async () => {
  const box = harness({
    local: null,
    reply(call) {
      return emptyTables(call) ?? { status: 201, body: {} };
    },
  });
  const live = await farewellSync(box.deps, session(), cloudSession({ anonymous: false }), null);
  assert.equal(live?.user_id, USER);
  assert.ok(box.calls.some((call) => call.method === "POST" && call.url.includes("progress_lessons")));
  assert.equal(box.saved(), null);
  assert.equal(box.cloud(), null);
  assert.equal(box.baseline(), null);
});

test("sign-out with a dead session does not create a guest account", async () => {
  const box = harness({
    local: null,
    reply() {
      return { status: 400, body: {} };
    },
  });
  const live = await farewellSync(box.deps, session(), cloudSession({ expires_at: 0 }), null);
  assert.equal(live, null);
  assert.equal(box.calls.length, 1);
  assert.equal(box.cloud(), null);
});

test("sign-out disconnects the cloud account on this phone", () => {
  assert.match(read("apps/mobile/lib/api.ts"), /export function clearToken\(\) \{\s*leaveCloud\(peekSession\(\), unregisterPush\)/);
  const cloud = read("apps/mobile/lib/progress-cloud.ts");
  assert.match(cloud, /await writeSecret\(CLOUD_KEY, null\)/);
  assert.match(cloud, /if \(stale\(\)\) return;/);
});

test("the picture task does not record: no recorder, and the privacy manifest lists what the server keeps", () => {
  const describe = read("apps/mobile/components/DescribePicture.tsx");
  assert.doesNotMatch(describe, /useAudioRecorder|requestRecordingPermissionsAsync|RecordingPresets/);
  const app = JSON.parse(read("apps/mobile/app.json")) as { expo: { ios: { privacyManifests: { NSPrivacyTracking: boolean; NSPrivacyCollectedDataTypes: { NSPrivacyCollectedDataType: string; NSPrivacyCollectedDataTypeTracking: boolean }[] } } } };
  const manifest = app.expo.ios.privacyManifests;
  assert.equal(manifest.NSPrivacyTracking, false);
  const types = manifest.NSPrivacyCollectedDataTypes.map((row) => row.NSPrivacyCollectedDataType);
  for (const t of ["EmailAddress", "Name", "UserID", "ProductInteraction", "DeviceID", "OtherUserContent"]) assert.ok(types.includes(`NSPrivacyCollectedDataType${t}`), t);
  assert.ok(manifest.NSPrivacyCollectedDataTypes.every((row) => row.NSPrivacyCollectedDataTypeTracking === false));
  const plist = read("apps/mobile/ios/Biti/PrivacyInfo.xcprivacy");
  for (const t of types) assert.ok(plist.includes(`<string>${t}</string>`), `${t} is in the native manifest too`);
});

test("sign-out ends the session on the server, also when there is nothing to upload", async () => {
  const { logoutRequest } = await import("../../../apps/mobile/lib/cloud-api.ts");
  const call = logoutRequest({ url: "https://example.supabase.co", key: "k" }, "acc");
  assert.equal(call.url, "https://example.supabase.co/auth/v1/logout?scope=local");
  assert.equal(call.method, "POST");
  assert.equal(call.headers.Authorization, "Bearer acc");
  const cloud = read("apps/mobile/lib/progress-cloud.ts");
  assert.match(cloud, /logoutRequest\(config, cloud\.access_token\)/);
  assert.match(cloud, /if \(!last\?\.user\) \{\s*void endSession\(config, cloud\);/);
  assert.match(cloud, /await endSession\(config, live \?\? cloud\)/);
});

test("a guest who deleted the cloud copy is not copied again until they turn it back on", () => {
  const cloud = read("apps/mobile/lib/progress-cloud.ts");
  assert.match(cloud, /return Boolean\(!paused && flag\("progressSync"\)/);
  const social = read("apps/mobile/lib/social.ts");
  assert.match(social, /export async function deleteCloudCopy[\s\S]*?if \(!ctx \|\| !ctx\.cloud\.anonymous\) return false;[\s\S]*?await setCloudPaused\(true\);\s*await forgetCloud\(\);/);
  assert.match(social, /export async function resumeCloud[\s\S]*?await setCloudPaused\(false\);/);
});

function storedProfile() {
  return {
    xp_total: 1719,
    hearts: 5,
    heart_clock: null,
    streak: { count: 1, last_day: "2026-11-29", freeze_week: null },
    daily: null,
    daily_lessons: null,
    history: [],
    errors: {},
    badges: [],
    settings: { ui_language: "ru", motivation: "work", daily_goal_xp: 20, daily_goal_lessons: 3, niqqud_default: true, translit_default: true, course_id: "he-en", display_name: "Gabi", answer_mode: "he" },
    updated_at: "2026-11-29T20:00:00.000Z",
  };
}

function srsRows(from: number, count: number) {
  return Array.from({ length: count }, (_, i) => ({ card_id: `w${from + i}`, card: card(`w${from + i}`, "2026-12-01"), updated_at: "2026-11-29T20:00:00.000Z" }));
}

function pagedReply(total: number) {
  return (call: Call): HttpResult => {
    if (call.method !== "GET") return { status: 201, body: {} };
    if (call.url.includes("progress_profile")) return { status: 200, body: [storedProfile()] };
    if (call.url.includes("progress_srs")) {
      const offset = Number(/offset=(\d+)/.exec(call.url)?.[1] ?? 0);
      return { status: 200, body: srsRows(offset, Math.max(0, Math.min(1000, total - offset))) };
    }
    return { status: 200, body: [] };
  };
}

test("review cards are read page by page, so more than 1000 cards all come back", async () => {
  const box = harness({ cloud: cloudSession(), local: session({ srs: {} }), reply: pagedReply(1796) });
  assert.equal(await runSync(box.deps), "synced");
  const saved = box.saved();
  assert.ok(saved);
  assert.equal(Object.keys(saved.srs || {}).length, 1796);
  const pages = box.calls.filter((call) => call.method === "GET" && call.url.includes("progress_srs"));
  assert.deepEqual(pages.map((call) => /offset=(\d+)/.exec(call.url)?.[1]), ["0", "1000"]);
  assert.ok(pages.every((call) => call.url.includes("order=card_id.asc") && call.url.includes("limit=1000")));
});

test("signing in to an existing account on a signed-out phone takes everything from the server", async () => {
  let created: unknown = null;
  const box = harness({ cloud: cloudSession({ anonymous: false }), local: null, reply: pagedReply(1796) });
  const result = await restoreFromCloud(box.deps, async (settings) => {
    created = settings;
    await box.deps.saveSession(session({ done: {}, srs: {}, streak: { count: 0, last_day: "2026-11-30", freeze_week: null }, user: { ...session().user, display_name: "Gabriel", course_id: "he-ru", xp_total: 0, streak: 0 } }));
  });
  assert.equal(result, "restored");
  assert.equal((created as { display_name: string }).display_name, "Gabi");
  const saved = box.saved();
  assert.ok(saved);
  assert.equal(saved.user.display_name, "Gabi");
  assert.equal(saved.user.course_id, "he-en");
  assert.equal(saved.user.motivation, "work");
  assert.equal(saved.user.daily_goal_lessons, 3);
  assert.equal(saved.user.xp_total, 1719);
  assert.equal(saved.streak?.count, 1, "the streak comes from the server, not the new local learner");
  assert.equal(Object.keys(saved.srs || {}).length, 1796);
  assert.equal(box.calls.some((call) => call.method === "POST"), false, "nothing is uploaded before the restore");
  assert.equal(box.baseline()?.settings.display_name, "Gabi");
});

test("a brand-new account goes on through onboarding, and a guest with progress keeps merging", async () => {
  const fresh = harness({ cloud: cloudSession({ anonymous: false }), local: null, reply: (call) => emptyTables(call) ?? { status: 201, body: {} } });
  let made = false;
  assert.equal(await restoreFromCloud(fresh.deps, async () => { made = true; }), "new");
  assert.equal(made, false);
  const guest = harness({ cloud: cloudSession(), reply: pagedReply(3) });
  assert.equal(await restoreFromCloud(guest.deps, async () => { throw new Error("must not create"); }), "merged");
  assert.ok(Object.keys(guest.saved()?.srs || {}).length >= 3);
});
