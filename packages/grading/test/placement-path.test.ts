import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { gradePlacement } from "../src/index.ts";
import { mergeCatalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { review as fsrsReview } from "../../../apps/mobile/lib/fsrs.ts";
import { ENGINE_MAX, ENGINE_MIN, buildLessonScript } from "../../../apps/mobile/lib/lesson-engine.ts";
import { applyLessonMigration } from "../../../apps/mobile/lib/lesson-migration.ts";
import { today } from "../../../apps/mobile/lib/offline-content.ts";
import { makePath, type PathCatalog } from "../../../apps/mobile/lib/path-core.ts";
import type { LocalSession } from "../../../apps/mobile/lib/session.ts";

const catalog = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content/published.json"), "utf8"),
) as PathCatalog & {
  placement: {
    items: Array<{ id: string; prompt: Record<string, string> }>;
    accepted: Record<string, string[]>;
    levels: Record<string, string>;
    passRatio: number;
    maxLevel: string;
  };
};
const opts = { levels: catalog.placement.levels, passRatio: catalog.placement.passRatio, maxLevel: catalog.placement.maxLevel };
function answersUpTo(stages: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, lvl] of Object.entries(catalog.placement.levels)) if (stages.includes(lvl)) out[id] = catalog.placement.accepted[id][0];
  return out;
}
const core = makePath(catalog);

function fresh(): LocalSession {
  return { source: "local", token: "t", user: { level: "starter" } as LocalSession["user"], done: {}, attempts: {}, badges: [] };
}

test("start from Alef: no placement keeps the first starter lesson current", () => {
  const path = core.buildPath(fresh());
  assert.equal(path.current_slug, catalog.lessons.find((l) => l.level === "starter")!.slug);
});

test("high placement score tests out of earlier stages and moves the current node", () => {
  const graded = gradePlacement(answersUpTo(["starter"]), catalog.placement.accepted, opts);
  assert.equal(graded.level, "beginner");
  const session = fresh();
  const stage = core.applyPlacement(session, graded.level);
  assert.equal(stage.id, "beginner");
  assert.equal(session.user.level, "beginner");
  assert.ok(session.badges.includes("starter"));
  const path = core.buildPath(session);
  const current = catalog.lessons.find((l) => l.slug === path.current_slug)!;
  assert.equal(current.level, "beginner");
  const starter = path.stages.find((s) => s.id === "starter")!;
  assert.ok(starter.checkpoint.completed);
  assert.ok(path.stages.find((s) => s.id === "beginner")!.open);
});

test("low placement score stays at the start", () => {
  const graded = gradePlacement({}, catalog.placement.accepted, opts);
  const session = fresh();
  core.applyPlacement(session, graded.level);
  assert.deepEqual(session.done, {});
  assert.equal(catalog.lessons.find((l) => l.slug === core.buildPath(session).current_slug)!.level, "starter");
});

test("placement has a graded 15-20 item set spanning four stages", () => {
  const ids = Object.keys(catalog.placement.accepted);
  assert.ok(ids.length >= 15 && ids.length <= 20);
  for (const stage of ["starter", "beginner", "elementary", "intermediate"]) {
    assert.ok(Object.values(catalog.placement.levels).filter((l) => l === stage).length >= 3, stage);
  }
});

for (const [answered, expected] of [
  [["starter", "beginner"], "elementary"],
  [["starter", "beginner", "elementary"], "intermediate"],
  [["starter", "beginner", "elementary", "intermediate"], "intermediate"],
] as const) {
  test(`placement into ${expected} after passing ${answered.join("+")}`, () => {
    const graded = gradePlacement(answersUpTo([...answered]), catalog.placement.accepted, opts);
    assert.equal(graded.level, expected);
    const session = fresh();
    core.applyPlacement(session, graded.level);
    const path = core.buildPath(session);
    const current = catalog.lessons.find((l) => l.slug === path.current_slug)!;
    assert.equal(current.level, expected);
    const order = ["starter", "beginner", "elementary", "intermediate"];
    for (const id of order.slice(0, order.indexOf(expected))) {
      const st = path.stages.find((s) => s.id === id)!;
      assert.ok(st.checkpoint.completed, id);
      assert.ok(st.nodes.every((n) => n.completed), id);
      assert.ok(session.badges.includes(id));
    }
    assert.ok(path.stages.find((s) => s.id === expected)!.open);
  });
}

test("75 percent is not rounded up to 80 percent", () => {
  const five = ["a", "b", "c", "d", "e"];
  const accepted = Object.fromEntries(five.map((id) => [id, ["yes"]]));
  const levels = Object.fromEntries(five.map((id) => [id, "starter"]));
  const opts75 = { levels, passRatio: 0.75, maxLevel: "intermediate" };
  assert.equal(gradePlacement({ a: "yes", b: "yes", c: "yes" }, accepted, opts75).level, "beginner");
  assert.equal(gradePlacement({ a: "yes", b: "yes" }, accepted, opts75).level, "starter");
  const four = ["a", "b", "c", "d"];
  const accepted4 = Object.fromEntries(four.map((id) => [id, ["yes"]]));
  const levels4 = Object.fromEntries(four.map((id) => [id, "starter"]));
  const opts4 = { levels: levels4, passRatio: 0.75, maxLevel: "intermediate" };
  assert.equal(gradePlacement({ a: "yes", b: "yes", c: "yes" }, accepted4, opts4).level, "beginner");
  assert.equal(gradePlacement({ a: "yes", b: "yes" }, accepted4, opts4).level, "starter");
});

test("three of five elementary answers pass that stage", () => {
  const answers = answersUpTo(["starter", "beginner"]);
  const elementary = Object.entries(catalog.placement.levels).filter(([, level]) => level === "elementary").map(([id]) => id);
  assert.equal(elementary.length, 5);
  for (const id of elementary.slice(0, 3)) answers[id] = catalog.placement.accepted[id][0];
  const graded = gradePlacement(answers, catalog.placement.accepted, opts);
  assert.equal(graded.level, "intermediate");
  assert.ok(graded.passed.includes("elementary"));
});

test("hebrew placement prompts do not contain the answer", () => {
  const niqqud = /[\u0591-\u05C7]/g;
  const bare = (value: string) => value.replace(niqqud, "");
  for (const item of catalog.placement.items) {
    const he = bare(item.prompt.he || "");
    for (const form of catalog.placement.accepted[item.id]) {
      const token = bare(form);
      if (token.length >= 2) assert.equal(he.includes(token), false, `${item.id} shows ${token}`);
    }
  }
});

test("skip records starter without deleting progress", () => {
  const session = fresh();
  session.user = { ...session.user, level: "intermediate" };
  session.done["kept-lesson"] = 1;
  session.badges = ["starter"];
  session.srs = {
    "v:keep": {
      id: "v:keep",
      kind: "word",
      prompt: { en: "keep" },
      accepted: ["שמור"],
      step: 2,
      due_day: "2099-01-01",
      fsrs: { s: 9, d: 5, reps: 3, lapses: 0, last: "2026-01-01" },
    },
  };
  core.applyPlacement(session, "starter");
  assert.equal(session.user.level, "starter");
  assert.equal(session.done["kept-lesson"], 1);
  assert.equal(session.srs?.["v:keep"].due_day, "2099-01-01");
  assert.equal(session.srs?.["v:keep"].fsrs?.s, 9);
  assert.ok(session.badges.includes("starter"));
});

test("credited lessons seed FSRS cards and a lower level keeps them", () => {
  const session = fresh();
  core.applyPlacement(session, "beginner");
  const cards = Object.values(session.srs || {});
  assert.ok(cards.length >= 1);
  const day = today();
  const expected = fsrsReview(undefined, 3, day);
  for (const card of cards) {
    assert.equal(card.fsrs?.reps, 1);
    assert.equal(card.fsrs?.s, expected.state.s);
    assert.equal(card.due_day, day);
  }
  const kept = cards[0];
  kept.fsrs = { ...kept.fsrs!, s: 42 };
  core.applyPlacement(session, "elementary");
  assert.equal(session.srs?.[kept.id].fsrs?.s, 42);
  const doneBefore = JSON.stringify(session.done);
  const idsBefore = Object.keys(session.srs || {}).sort();
  core.applyPlacement(session, "starter");
  assert.equal(session.user.level, "starter");
  assert.equal(JSON.stringify(session.done), doneBefore);
  for (const id of idsBefore) assert.ok(session.srs?.[id], id);
});

test("skip control posts a recorded starter level", () => {
  const screen = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/app/placement.tsx"), "utf8");
  assert.match(screen, /skip:\s*true/);
});

test("skipping a lower stage blocks higher placement", () => {
  const graded = gradePlacement(answersUpTo(["elementary", "intermediate"]), catalog.placement.accepted, opts);
  assert.equal(graded.level, "starter");
});

test("Bet and Gimel are published with a checkpoint and valid exercises", () => {
  assert.equal(catalog.lessons.find((l) => l.slug === "gimel-daily-1")?.level, "elementary");
  assert.equal(catalog.lessons.find((l) => l.slug === "gimel-verbs-past-1")?.level, "beginner");
  assert.equal(catalog.lessons.find((l) => l.slug === "gimel-verbs-past-1")?.prerequisites?.[0], "verbs-paal-present");
  assert.equal(catalog.lessons.find((l) => l.slug === "gimel-verbs-future-1")?.level, "elementary");
  assert.equal(catalog.lessons.find((l) => l.slug === "gimel-verbs-future-1")?.prerequisites?.[0], "gimel-daily-3");
  assert.equal(catalog.lessons.find((l) => l.slug === "gimel-phrases")?.level, "elementary");
  assert.equal(catalog.lessons.filter((l) => l.level === "intermediate" && l.kind === "lesson").length, 0);
  for (const stage of ["elementary"]) {
    const rows = catalog.lessons.filter((l) => l.level === stage) as Array<Record<string, any>>;
    assert.ok(rows.filter((l) => l.kind === "lesson").length >= 5);
    const gate = rows.find((l) => l.kind === "checkpoint")!;
    assert.equal(gate.slug, (catalog.checkpointSlugs as Record<string, string>)[stage]);
    for (const l of rows) {
      assert.ok(l.exercises.length >= 5 && l.exercises.length <= 12, l.slug);
      const exIds = l.exercises.map((e: any) => e.id);
      assert.equal(new Set(exIds).size, exIds.length, l.slug);
      for (const e of l.exercises) {
        if (e.type === "match_tap") assert.ok(Object.keys(e.pairs).length >= 2);
        else assert.ok(e.accepted.length > 0, `${l.slug}:${e.id}`);
        if (e.type === "mc" || e.type === "identify_root") assert.ok(e.choices.some((c: any) => e.accepted.includes(c.id)));
        assert.ok(e.prompt.en && e.prompt.ru);
      }
    }
  }
  const slugs = catalog.lessons.map((l) => l.slug);
  assert.equal(new Set(slugs).size, slugs.length);
});

test("placement on the merged path credits published lessons and keeps split slugs", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
  const data = JSON.parse(readFileSync(join(root, "curriculum.json"), "utf8")) as Curriculum;
  const migration = JSON.parse(readFileSync(join(root, "lesson-migration.json"), "utf8")) as Record<string, string[]>;
  const merged = mergeCatalog(catalog as unknown as Parameters<typeof mergeCatalog>[0], data).catalog;
  const offered = merged.levels.filter((row) => !row.section).slice(0, 4).map((row) => row.id);
  assert.deepEqual(offered, ["starter", "beginner", "elementary", "intermediate"]);
  const path = makePath(merged);
  const session = fresh();
  path.applyPlacement(session, "intermediate");
  for (const lesson of catalog.lessons) {
    if (lesson.level === "starter" || lesson.level === "beginner" || lesson.level === "elementary") {
      assert.equal(session.done[lesson.slug], 1, lesson.slug);
    }
  }
  const upper = data.stages.find((stage) => stage.id === "upper");
  assert.ok(upper && upper.lessons.length > 1);
  assert.equal(session.done[upper.lessons[0].slug], undefined);
  const migrated = applyLessonMigration({ ...session.done, "slang-1": 1 }, migration);
  const child = migration["slang-1"][0];
  assert.equal(migrated.done[child], 1);
  session.done = migrated.done;
  const cards = Object.keys(session.srs || {});
  assert.ok(cards.length > 0);
  path.applyPlacement(session, "starter");
  assert.equal(session.user.level, "starter");
  assert.equal(session.done[child], 1);
  assert.equal(session.done[catalog.lessons.find((lesson) => lesson.level === "starter")!.slug], 1);
  for (const id of cards) assert.ok(session.srs?.[id]);
  const spec = mergeCatalog(catalog as unknown as Parameters<typeof mergeCatalog>[0], data).lesson("words-yes-no");
  assert.ok(spec);
  const script = buildLessonScript(spec);
  assert.ok(script);
  assert.ok(script.length >= ENGINE_MIN && script.length <= ENGINE_MAX);
  assert.equal(script.some((item) => item.kind === "listening"), false);
});
