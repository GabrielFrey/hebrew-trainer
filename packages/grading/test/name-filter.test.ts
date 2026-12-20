import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NAME_WORDS, nameBlocked } from "../../../apps/mobile/lib/name-filter.ts";

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

test("the app and the database refuse the same words", () => {
  const sql = read("supabase/migrations/20261220130000_social_names.sql");
  for (const list of ["anywhere", "starts", "whole"] as const) {
    const body = sql.match(new RegExp(`when '${list}' then array\\[([^\\]]+)\\]`))?.[1] ?? "";
    assert.deepEqual([...body.matchAll(/'([^']+)'/g)].map((m) => m[1]), NAME_WORDS[list], list);
  }
});

test("offensive names are caught and ordinary ones pass, with the cases the database test uses", () => {
  const sql = read("supabase/tests/10_names.test.sql");
  const [bad, good] = [...sql.matchAll(/unnest\(array\[([^\]]+)\]/g)].map((m) => [...m[1].matchAll(/'([^']*)'/g)].map((v) => v[1]));
  assert.ok(bad.length >= 30 && good.length >= 30);
  assert.deepEqual(bad.filter((name) => !nameBlocked(name)), []);
  assert.deepEqual(good.filter((name) => nameBlocked(name)), []);
});
