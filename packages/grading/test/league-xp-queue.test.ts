import { test } from "node:test";
import assert from "node:assert/strict";
import { addGain, dropGains } from "../../../apps/mobile/lib/xp-queue.ts";

const gain = (id: string, xp: number, at: string) => ({ id, xp, at });

test("every XP the app gives is queued, a zero too", () => {
  const list = addGain(addGain(undefined, gain("a", 96, "2026-12-13T10:00:00.000Z")), gain("b", 0, "2026-12-13T11:00:00.000Z"));
  assert.deepEqual(list.map((item) => item.xp), [96, 0]);
});

test("XP older than a week is not uploaded later", () => {
  const list = addGain([gain("old", 5, "2026-12-01T10:00:00.000Z")], gain("new", 5, "2026-12-13T10:00:00.000Z"));
  assert.deepEqual(list.map((item) => item.id), ["new"]);
});

test("only the uploaded gains leave the queue", () => {
  const list = [gain("a", 5, "2026-12-13T10:00:00.000Z"), gain("b", 5, "2026-12-13T11:00:00.000Z")];
  assert.deepEqual(dropGains(list, ["a"]).map((item) => item.id), ["b"]);
});
