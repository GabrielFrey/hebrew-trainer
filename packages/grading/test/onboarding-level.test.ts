import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { mergeCatalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { courseLevelId, ONBOARDING_LEVELS, START_FROM_ALEF, type CourseLevel } from "../../../apps/mobile/lib/level-choice.ts";
import { makePath, type PathCatalog } from "../../../apps/mobile/lib/path-core.ts";
import {
  applySnapshot,
  mergeProgress,
  rowsFromSnapshot,
  snapshotFromRemote,
  snapshotFromSession,
  stampSnapshot,
} from "../../../apps/mobile/lib/progress-sync.ts";
import { runSync, type SyncDeps } from "../../../apps/mobile/lib/progress-sync-run.ts";
import { createSessionCache } from "../../../apps/mobile/lib/session-disk.ts";
import { keptSession } from "../../../apps/mobile/lib/session-keep.ts";
import type { LocalSession } from "../../../apps/mobile/lib/session.ts";

const root = join(import.meta.dirname, "../../..");
const content = join(root, "apps/mobile/content");
const published = JSON.parse(readFileSync(join(content, "published.json"), "utf8")) as PathCatalog;
const curriculum = JSON.parse(readFileSync(join(content, "curriculum.json"), "utf8")) as Curriculum;
const catalog = mergeCatalog(published as unknown as Parameters<typeof mergeCatalog>[0], curriculum).catalog;
const core = makePath(catalog as unknown as PathCatalog);

const USER = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-11-30T00:30:00.000Z";
const NEWER = "2026-12-01T00:00:00.000Z";
const ENV = {
  EXPO_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-key",
};

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function learner(level: string, done: Record<string, number> = { "kept-lesson": 1 }): LocalSession {
  return {
    source: "local",
    token: "local:tok",
    user: {
      id: "local-user",
      display_name: "Gabriel",
      role: "learner",
      ui_language: "en",
      timezone: "UTC",
      motivation: "travel",
      xp_total: 24,
      streak: 2,
      hearts: 4,
      league: "bronze",
      level,
      daily_goal_xp: 20,
      daily_goal_lessons: 1,
      niqqud_default: true,
      translit_default: true,
      course_id: "he-en",
    },
    done: { ...done },
    attempts: { current: { id: "attempt-1", slug: "kept-lesson", results: {}, combo: 0, hint_level: 0 } },
    badges: [],
  };
}

function prefs() {
  return { answerMode: "he" as const, translit: true, niqqud: true };
}

type Row = { value: string };

function openKv(file: string) {
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);");
  return {
    db,
    async get(key: string) {
      const row = db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as Row | undefined;
      return row ? row.value : null;
    },
    async set(key: string, value: string | null) {
      if (value == null) db.prepare("DELETE FROM kv WHERE key = ?").run(key);
      else db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
      return true;
    },
  };
}

function olderProfileWithoutLevel(): Record<string, unknown> {
  return {
    xp_total: 0,
    hearts: 5,
    heart_clock: null,
    streak: null,
    daily: null,
    daily_lessons: null,
    history: [],
    errors: {},
    badges: [],
    settings: {
      ui_language: "fr",
      motivation: "aliyah",
      daily_goal_xp: 20,
      daily_goal_lessons: 2,
      niqqud_default: true,
      translit_default: true,
      course_id: "he-fr",
      display_name: "Gabriel",
      answer_mode: "he",
    },
    updated_at: NEWER,
  };
}

function shippedLabel(lang: string, id: string): string {
  const text = read(`packages/i18n/src/${lang}.ts`);
  const block = text.slice(text.indexOf("\n  level: {"), text.indexOf("\n  chrome:"));
  const match = block.match(new RegExp(`${id}:\\s*"([^"]*)"`));
  assert.ok(match, `${lang} level.${id}`);
  return match[1];
}

test("every shipped level name maps to the id Settings shows", () => {
  assert.equal(START_FROM_ALEF, "beginner");
  assert.equal(courseLevelId("Alef"), "beginner");
  assert.equal(courseLevelId("Aleph"), "beginner");
  assert.equal(courseLevelId("Pre-Alef"), "starter");
  assert.equal(courseLevelId("Pre-Aleph"), "starter");
  assert.equal(courseLevelId("pre-Aleph"), "starter");
  for (const lang of ["en", "ru", "he", "uk", "es", "fr"]) {
    for (const id of ONBOARDING_LEVELS) {
      assert.equal(courseLevelId(shippedLabel(lang, id)), id, `${lang} ${id}`);
    }
  }
});

test("each onboarding level is saved, reopened, and kept across profile sync", async () => {
  for (const level of ONBOARDING_LEVELS) {
    const picked = learner("starter");
    const stage = core.applyPlacement(picked, level);
    assert.equal(stage.id, level, level);
    assert.equal(picked.user.level, level, level);
    assert.equal(picked.done["kept-lesson"], 1, level);
    assert.equal(picked.user.xp_total, 24, level);
    const path = core.buildPath(picked);
    assert.equal(path.stages.find((row) => row.id === level)?.open, true, level);
    if (level === "beginner") {
      const current = catalog.lessons.find((row) => row.slug === path.current_slug);
      assert.equal(current?.level, "beginner");
      assert.notEqual(picked.user.level, "starter");
    }

    const dir = mkdtempSync(join(tmpdir(), "biti-level-"));
    const file = join(dir, "biti.db");
    const first = openKv(file);
    const cache = createSessionCache(first);
    assert.equal(await cache.save(picked), true);
    cache.dropCache();
    first.db.close();
    const again = createSessionCache(openKv(file));
    const loaded = await again.load();
    assert.ok(loaded, level);
    assert.equal(loaded.user.level, level, level);
    assert.equal(loaded.done["kept-lesson"], 1, level);
    assert.equal(loaded.user.xp_total, 24, level);
    assert.equal(loaded.attempts.current?.id, "attempt-1", level);
    again.dropCache();
    const reread = await again.load();
    assert.equal(reread?.user.level, level, level);

    const stamped = stampSnapshot(null, snapshotFromSession(loaded, prefs()), NOW);
    assert.equal(stamped.settings.level, level, level);
    const rows = rowsFromSnapshot(USER, stamped);
    const restored = snapshotFromRemote([rows.profile], rows.lessons, rows.exams, rows.srs);
    assert.ok(restored, level);
    assert.equal(restored.settings.level, level, level);
    const blank = learner("starter", {});
    const fromCloud = applySnapshot(blank, restored);
    assert.equal(fromCloud.user.level, level, level);
    assert.equal(fromCloud.done["kept-lesson"], 1, level);

    const remoteMissing = snapshotFromRemote([olderProfileWithoutLevel()], [], [], []);
    assert.ok(remoteMissing, level);
    assert.equal(remoteMissing.settings.level, null, level);
    const merged = mergeProgress(stamped, remoteMissing);
    assert.equal(merged.settings.level, level, level);
    const kept = applySnapshot(loaded, merged);
    assert.equal(kept.user.level, level, level);
    assert.equal(kept.done["kept-lesson"], 1, level);
    assert.equal(kept.user.xp_total, 24, level);
    assert.equal(kept.attempts.current?.id, "attempt-1", level);
  }
});

test("choosing Alef does not store Pre-Alef, and an unknown name does not reset a saved level", () => {
  const alef = learner("starter");
  core.applyPlacement(alef, "Alef");
  assert.equal(alef.user.level, "beginner");
  const pre = learner("starter");
  core.applyPlacement(pre, "Pre-Alef");
  assert.equal(pre.user.level, "starter");

  const saved = learner("elementary");
  const before = JSON.stringify(saved.done);
  const stage = core.applyPlacement(saved, "not-a-level");
  assert.equal(saved.user.level, "elementary");
  assert.equal(stage.id, "elementary");
  assert.equal(JSON.stringify(saved.done), before);

  const advanced = learner("advanced");
  core.applyPlacement(advanced, "Alef");
  assert.equal(advanced.user.level, "beginner");
  const untouched = learner("advanced");
  const snap = stampSnapshot(null, snapshotFromSession(untouched, prefs()), NOW);
  assert.equal(snap.settings.level, null);
  const applied = applySnapshot(untouched, snap);
  assert.equal(applied.user.level, "advanced");
  const remote = snapshotFromRemote([olderProfileWithoutLevel()], [], [], []);
  assert.ok(remote);
  const merged = mergeProgress(snap, remote);
  assert.equal(applySnapshot(untouched, merged).user.level, "advanced");
});

test("profile sync keeps a level chosen while the pull is in flight", async () => {
  const before = learner("starter", {});
  const chosen = learner("beginner");
  core.applyPlacement(chosen, "beginner");
  let reads = 0;
  let saved: LocalSession | null = null;
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  const deps: SyncDeps = {
    env: ENV,
    nowMs: () => Date.parse(NOW),
    async fetch(url, init) {
      const call = { url, method: init.method || "GET", body: init.body ? JSON.parse(String(init.body)) : undefined };
      calls.push(call);
      if (call.method === "GET" && call.url.includes("progress_profile")) return { status: 200, body: [olderProfileWithoutLevel()] };
      if (call.method === "GET") return { status: 200, body: [] };
      return { status: 201, body: {} };
    },
    async loadSession() {
      reads += 1;
      return reads === 1 ? before : chosen;
    },
    async saveSession(next) {
      saved = next;
    },
    loadPrefs: prefs,
    async savePrefs() {},
    async loadCloud() {
      return {
        access_token: "access",
        refresh_token: "refresh",
        expires_at: Math.floor(Date.parse(NOW) / 1000) + 3600,
        user_id: USER,
        email: null,
        anonymous: true,
      };
    },
    async saveCloud() {},
    async loadBaseline() {
      return null;
    },
    async saveBaseline() {},
  };
  assert.equal(await runSync(deps), "synced");
  assert.ok(saved);
  assert.equal(saved.user.level, "beginner");
  assert.equal(saved.done["kept-lesson"], 1);
  assert.equal(saved.attempts.current?.id, "attempt-1");
  assert.equal(saved.user.ui_language, "fr");
  const pushed = calls.find((call) => call.method === "POST" && call.url.includes("progress_profile"));
  assert.equal((pushed?.body as { settings?: { level?: string } } | undefined)?.settings?.level, "beginner");
});

test("onboarding starts with the letters and does not rewrite an existing save", () => {
  const index = read("apps/mobile/app/index.tsx");
  // The start button must not credit Pre-Alef: the screen promises the letters.
  assert.doesNotMatch(index, /START_FROM_ALEF/);
  const levelScreen = read("apps/mobile/app/level.tsx");
  for (const id of ONBOARDING_LEVELS) assert.match(levelScreen, new RegExp(`"${id}"`));
  const api = read("apps/mobile/lib/api.ts");
  const demo = api.slice(api.indexOf("export async function demoLogin"));
  const guard = demo.indexOf("if (existing?.user) return existing.user");
  const chosen = demo.indexOf("courseLevelId(level)");
  assert.ok(guard >= 0 && chosen > guard);

  const existing = learner("upper");
  const created = learner("starter", {});
  const kept = keptSession(existing, created);
  assert.equal(kept.user.level, "upper");
  assert.equal(kept.done["kept-lesson"], 1);
  assert.equal(keptSession(null, created), created);

  const local = stampSnapshot(null, snapshotFromSession(learner("elementary"), prefs()), NEWER);
  const remote = stampSnapshot(null, snapshotFromSession(learner("beginner"), prefs()), NOW);
  assert.equal(mergeProgress(local, remote).settings.level, "elementary" as CourseLevel);
});
