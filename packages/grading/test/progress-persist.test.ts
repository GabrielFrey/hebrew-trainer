import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { keptSession } from "../../../apps/mobile/lib/session-keep.ts";
import { createSessionCache, SESSION_KEY } from "../../../apps/mobile/lib/session-disk.ts";
import { deviceFirst } from "../../../apps/mobile/lib/progress-route.ts";

const root = join(import.meta.dirname, "../../..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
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

test("a finished lesson is still there after the database is closed and reopened", async () => {
  const dir = mkdtempSync(join(tmpdir(), "biti-progress-"));
  const file = join(dir, "biti.db");
  const first = openKv(file);
  const cache = createSessionCache(first);
  const fresh = {
    source: "local" as const,
    token: "local:tok",
    user: { id: "u1", display_name: "Gabriel", ui_language: "ru" as const, xp_total: 0, course_id: "he-ru" },
    done: {} as Record<string, number>,
    attempts: {},
    badges: [] as string[],
    srs: {} as Record<string, { id: string }>,
    exams: {},
  };
  assert.equal(await cache.save(fresh), true);

  // What POST /attempts/:id/complete persists: the lesson is done, XP is added, a card is seeded.
  fresh.done["aleph-1"] = 1;
  fresh.user = { ...fresh.user, xp_total: 24 };
  fresh.srs["word-shalom"] = { id: "word-shalom" };
  assert.equal(await cache.save(fresh), true);

  cache.dropCache();
  first.db.close();

  const reopened = openKv(file);
  const again = createSessionCache(reopened);
  const loaded = await again.load();
  assert.ok(loaded);
  assert.equal(loaded.user.xp_total, 24);
  assert.equal(loaded.user.ui_language, "ru");
  assert.equal(loaded.done["aleph-1"], 1);
  assert.equal(loaded.srs?.["word-shalom"]?.id, "word-shalom");
  assert.equal(loaded.token, "local:tok");
  // A second read uses the store, not a cache that was dropped with the process.
  again.dropCache();
  const reread = await again.load();
  assert.equal(reread?.done["aleph-1"], 1);
  reopened.db.close();
});

test("starting again keeps the finished lesson instead of an empty demo session", () => {
  const existing = {
    user: { xp_total: 24, ui_language: "he" },
    done: { "aleph-1": 1 },
    srs: { "word-shalom": { id: "word-shalom" } },
    token: "local:kept",
  };
  const created = { user: { xp_total: 0, ui_language: "en" }, done: {}, srs: {}, token: "local:new" };
  const kept = keptSession(existing, created);
  assert.equal(kept.token, "local:kept");
  assert.equal(kept.user.xp_total, 24);
  assert.equal(kept.user.ui_language, "he");
  assert.equal(kept.done["aleph-1"], 1);
  assert.equal(keptSession(null, created), created);
});

test("lesson routes stay on the device even when a server is reachable", () => {
  assert.equal(deviceFirst("POST", "/attempts/a1/complete", true), true);
  assert.equal(deviceFirst("POST", "/attempts/a1/submit", true), true);
  assert.equal(deviceFirst("GET", "/curriculum/path", true), true);
  assert.equal(deviceFirst("GET", "/auth/me", true), true);
  assert.equal(deviceFirst("POST", "/auth/demo", true), true);
  assert.equal(deviceFirst("POST", "/tutor/explain", true), false);
  assert.equal(deviceFirst("POST", "/attempts/a1/complete", false), false);
});

test("launch restores the session and does not wipe it", () => {
  const api = read("apps/mobile/lib/api.ts");
  const auth = read("apps/mobile/lib/auth.tsx");
  const index = read("apps/mobile/app/index.tsx");
  const local = read("apps/mobile/lib/local-api.ts");
  const native = read("apps/mobile/lib/storage.native.ts");
  const web = read("apps/mobile/lib/storage.ts");
  assert.match(api, /if \(existing\?\.user\) return existing\.user/);
  assert.match(api, /deviceFirst\(method, path, canServeLocally\(path, method\)\)/);
  const refresh = auth.slice(auth.indexOf("const refresh"), auth.indexOf("useEffect"));
  assert.equal(refresh.includes("clearToken"), false);
  assert.match(auth, /signOut\(\) \{\s*clearToken\(\)/);
  assert.match(auth, /AppState/);
  assert.match(auth, /saveSession\(current\)/);
  assert.match(index, /if \(ready && user && !leaving\.current\) router\.replace\("\/learn"\)/);
  assert.match(local, /keptSession\(existing, created\)/);
  assert.match(native, /openDatabaseAsync\("biti\.db"\)/);
  assert.match(native, /PRAGMA wal_checkpoint\(FULL\)/);
  assert.equal(native.includes(":memory:"), false);
  assert.equal(web.includes("new Map"), false);
  assert.match(web, /localStorage/);
  assert.equal(SESSION_KEY, "biti_session_v1");
});

test("web progress uses localStorage and a reload reads it back", async () => {
  const jar = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => jar.get(key) ?? null,
      setItem: (key: string, value: string) => jar.set(key, value),
      removeItem: (key: string) => jar.delete(key),
    },
  });
  const storage = await import("../../../apps/mobile/lib/storage.ts");
  const cache = createSessionCache({
    get: (key) => storage.kvGet(key),
    set: (key, value) => storage.kvSet(key, value),
  });
  await cache.save({
    source: "local",
    token: "local:web",
    user: { id: "u", ui_language: "fr", xp_total: 10 },
    done: { "bet-1": 0.9 },
    attempts: {},
    badges: [],
  } as never);
  cache.dropCache();
  const loaded = await cache.load();
  assert.equal(loaded?.user.xp_total, 10);
  assert.equal(loaded?.user.ui_language, "fr");
  assert.equal(loaded?.done["bet-1"], 0.9);

  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("blocked");
    },
  });
  assert.equal(await storage.kvSet("biti_session_v1", "{}"), false);
});
