import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { mergeCatalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { buildExamScript } from "../../../apps/mobile/lib/lesson-engine.ts";
import { makePath, type PathCatalog } from "../../../apps/mobile/lib/path-core.ts";
import { CREDITED_REPLAY_XP, replayXpShare, scaleXp } from "../../../apps/mobile/lib/replay-xp.ts";
import type { LocalSession } from "../../../apps/mobile/lib/session.ts";
import { examBudget, examsFor, waivedSlugs } from "../../../apps/mobile/lib/section-exam.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const published = JSON.parse(readFileSync(join(root, "apps/mobile/content/published.json"), "utf8")) as PathCatalog;
const curriculum = JSON.parse(readFileSync(join(root, "apps/mobile/content/curriculum.json"), "utf8")) as Curriculum;
const sourced = JSON.parse(readFileSync(join(root, "apps/mobile/content/sourced-lessons.json"), "utf8")) as { lessons: PathCatalog["lessons"] };
const catalog = mergeCatalog(published as PathCatalog & { placement: unknown }, curriculum, sourced).catalog as PathCatalog;
const core = makePath(catalog);

function fresh(level = "starter"): LocalSession {
  return {
    source: "local",
    token: "t",
    user: { level } as LocalSession["user"],
    done: {},
    attempts: {},
    badges: [],
  };
}

test("a higher starting level leaves the earlier lessons finished and open", () => {
  const session = fresh();
  core.applyPlacement(session, "intermediate");
  const path = core.buildPath(session);
  for (const level of ["starter", "beginner", "elementary"]) {
    const stage = path.stages.find((row) => row.id === level);
    assert.ok(stage);
    for (const node of [...stage.nodes, stage.checkpoint]) {
      if (node.kind === "exam" || node.status === "planned") continue;
      assert.equal(node.completed && node.unlocked, true, node.slug);
    }
  }
  const current = [...path.stages.flatMap((stage) => [...stage.nodes, stage.checkpoint])].find((node) => node.slug === path.current_slug);
  assert.notEqual(current?.kind, "exam");
  assert.equal(session.credited_migrated, true);
});

test("an old placed session is repaired so skipped lessons stay open", () => {
  const session = fresh("elementary");
  session.done = {};
  assert.equal(core.repairSkippedLevels(session), true);
  const starter = catalog.lessons.filter((lesson) => lesson.level === "starter");
  assert.ok(starter.length > 0);
  for (const lesson of starter) {
    assert.equal(session.done[lesson.slug], 1);
    assert.equal(session.credited?.[lesson.slug], true);
    assert.equal(core.unlocked(lesson.slug, session.done), true);
  }
  assert.equal(core.repairSkippedLevels(session), false);
});

test("a passed exam opens its lessons without marking them done", () => {
  const session = fresh();
  const exam = examsFor(catalog.lessons).find((row) => row.scope === "section" && row.slugs.length > 0);
  assert.ok(exam);
  session.exams = { [exam.slug]: { best: 0.9, passed: true, attempts: 1, retry_at: null } };
  const path = core.buildPath(session);
  const node = path.stages.flatMap((stage) => stage.nodes).find((row) => row.slug === exam.slugs[0]);
  assert.equal(node?.unlocked, true);
  assert.equal(node?.completed, false);
  assert.equal(session.credited?.[exam.slugs[0]], undefined);
});

test("credited replays pay less, and a real first completion pays in full", () => {
  assert.equal(CREDITED_REPLAY_XP, 0.6);
  assert.equal(replayXpShare({ "src-a": true }, "src-a", true), 0.6);
  assert.equal(replayXpShare({ "src-a": true }, "src-a", false), 1);
  assert.equal(replayXpShare({}, "src-a", true), 1);
  assert.equal(scaleXp(10, 0.6), 6);
  const local = readFileSync(join(root, "apps/mobile/lib/local-api.ts"), "utf8");
  assert.match(local, /replayXpShare\(session\.credited/);
});

test("a section exam is 15 to 25 sourced questions and ends early after too many misses", () => {
  const exam = examsFor(catalog.lessons).find((row) => row.scope === "section" && row.vocabulary.length >= 12);
  assert.ok(exam);
  const script = buildExamScript({ slug: exam.slug, vocabulary: exam.vocabulary });
  assert.ok(script);
  assert.ok(script.length >= 15 && script.length <= 25, String(script.length));
  assert.equal(script.some((item) => item.kind === "listening" || item.kind === "listen"), false);
  assert.equal(script.filter((item) => item.kind === "matchPairs").length, 1);
  const hebrew = JSON.stringify(script);
  assert.equal(hebrew.includes("tts"), false);
  assert.equal(examBudget(20), Math.floor(20 * (1 - 0.8)));
  assert.ok(examBudget(25) >= 4);
});

test("an exam passed before lessons moved keeps what it had opened", () => {
  const passed = { best: 0.9, passed: true, attempts: 1, retry_at: null };
  // Alef had 21 section exams then; the 15th no longer exists.
  assert.equal(examsFor(catalog.lessons).some((row) => row.slug === "exam-beginner-15"), false);
  const opened = waivedSlugs({ "exam-beginner-15": passed }, catalog.lessons);
  assert.ok(opened.has("src-beginner-141") && opened.has("src-beginner-150"));
  assert.ok(waivedSlugs({ "exam-beginner": passed }, catalog.lessons).has("src-beginner-200"));
  assert.equal(waivedSlugs({ "exam-beginner-15": { ...passed, passed: false } }, catalog.lessons).size, 0);
  const known = new Set(catalog.lessons.map((row) => row.slug));
  for (const slug of waivedSlugs({ "exam-elementary": passed, "exam-elementary-3": passed }, catalog.lessons)) assert.ok(known.has(slug), slug);
});
