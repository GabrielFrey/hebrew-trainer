import assert from "node:assert/strict";
import test from "node:test";
import { makeBackup, migrateKey, parseBackup, pruneAttempts, recordWrite, healthy, type KvDriver } from "../../../apps/mobile/lib/storage-core.ts";

function mem(name: string, init: Record<string, string> = {}, failSet = false): KvDriver & { data: Map<string, string> } {
  const data = new Map(Object.entries(init));
  return {
    name,
    data,
    async get(k) {
      return data.get(k) ?? null;
    },
    async set(k, v) {
      if (failSet) throw new Error("disk full");
      data.set(k, v);
    },
    async remove(k) {
      data.delete(k);
    },
  };
}

test("migration copies the keychain value to SQLite and removes it only after it reads back", async () => {
  const from = mem("secure", { s: '{"user":{}}' });
  const to = mem("sqlite");
  assert.equal(await migrateKey(from, to, "s"), "migrated");
  assert.equal(to.data.get("s"), '{"user":{}}');
  assert.equal(from.data.has("s"), false);
  assert.equal(await migrateKey(from, to, "s"), "already");
});

test("a failed SQLite write keeps the keychain copy", async () => {
  const from = mem("secure", { s: "x" });
  const to = mem("sqlite", {}, true);
  assert.equal(await migrateKey(from, to, "s"), "failed");
  assert.equal(from.data.get("s"), "x");
});

test("nothing to migrate on a fresh install", async () => {
  assert.equal(await migrateKey(mem("a"), mem("b"), "s"), "none");
});

test("write health turns red on an error and green again on success", () => {
  let h = healthy("sqlite");
  h = recordWrite(h, new Error("full"));
  assert.equal(h.ok, false);
  assert.equal(h.failedWrites, 1);
  h = recordWrite(h, null);
  assert.equal(h.ok, true);
});

test("unfinished attempts are capped", () => {
  const many = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`a${i}`, i]));
  const kept = pruneAttempts(many);
  assert.deepEqual(Object.keys(kept), Array.from({ length: 10 }, (_, i) => `a${i + 15}`));
});

test("backup round trip drops the token and attempts", () => {
  const text = makeBackup({ token: "secret", user: { id: "u" }, done: { a: 1 }, attempts: { x: 1 } }, { niqqud: true }, new Date("2026-11-28T00:00:00Z"));
  assert.equal(text.includes("secret"), false);
  const parsed = parseBackup(text);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.backup.session.attempts, {});
    assert.deepEqual(parsed.backup.prefs, { niqqud: true });
  }
  assert.deepEqual(parseBackup("nope"), { ok: false, reason: "not_json" });
  assert.deepEqual(parseBackup('{"format":"x"}'), { ok: false, reason: "wrong_format" });
});
