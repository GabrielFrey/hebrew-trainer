import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { mergeCatalog, type Catalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { offlinePractice } from "../../../apps/mobile/lib/offline-content.ts";
import { makePath, type PathCatalog } from "../../../apps/mobile/lib/path-core.ts";
import { examBySlug, examsFor } from "../../../apps/mobile/lib/section-exam.ts";

const app = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile");
const text = (name: string) => readFileSync(join(app, name), "utf8");
const read = (name: string) => JSON.parse(text(`content/${name}`));
const sourced = read("sourced-lessons.json");
const merged = mergeCatalog(read("published.json") as Catalog, read("curriculum.json") as Curriculum, {
  ...sourced,
  lessons: [...sourced.lessons, ...(read("topic-lessons.json").lessons || [])],
});
const catalog = merged.catalog as unknown as PathCatalog;
const core = makePath(catalog);
const gates = catalog.checkpointSlugs as Record<string, string>;

test("60% in a lesson finishes it and opens the next one, 59% does not", () => {
  const next = catalog.lessons.find((row) => row.level === "starter" && row.kind === "lesson" && row.prerequisites?.length === 1)!;
  const before = next.prerequisites[0];
  assert.equal(core.unlocked(next.slug, { [before]: 0.59 }), false);
  assert.equal(core.unlocked(next.slug, { [before]: 0.6 }), true);
  assert.equal(core.unlocked(next.slug, { [before]: 3 / 5 }), true);
  assert.equal(core.passed(before, { [before]: 0.59 }), false);
  assert.equal(core.passed(before, { [before]: 0.6 }), true);
});

test("a stage test and an exam still need 80%", () => {
  assert.equal(core.stageOpen("beginner", { [gates.starter]: 0.79 }), false);
  assert.equal(core.stageOpen("beginner", { [gates.starter]: 0.8 }), true);
  for (const slug of [...Object.values(gates), ...examsFor(catalog.lessons).map((exam) => exam.slug), "exam-beginner-30"]) assert.equal(core.passMark(slug), 0.8, slug);
  for (const row of catalog.lessons) if (!core.isGate(row.kind)) assert.equal(core.passMark(row.slug), 0.6, row.slug);
});

test("the course screen marks lessons and exams by their own score", () => {
  const lesson = catalog.lessons.find((row) => row.level === "beginner" && !core.isGate(row.kind))!.slug;
  const exam = examsFor(catalog.lessons).find((row) => row.level === "beginner")!.slug;
  const session = { source: "local", token: "t", user: { level: "beginner" }, done: { [lesson]: 0.7, [exam]: 0.7 }, attempts: {}, badges: [] };
  const nodes = core.buildPath(session as never).stages.flatMap((stage) => stage.nodes);
  assert.equal(nodes.find((node) => node.slug === lesson)!.completed, true);
  assert.equal(nodes.find((node) => node.slug === exam)!.completed, false);
});

test("practice lists only lessons that still exist", () => {
  const exists = (slug: string) => Boolean(merged.lesson(slug) || examBySlug(catalog.lessons, slug));
  assert.equal(exists("exam-beginner-30"), false);
  const real = catalog.lessons.slice(0, 9).map((row) => row.slug);
  const done = Object.fromEntries(["exam-beginner-30", "exam-beginner-1", ...real].map((slug) => [slug, 0.7]));
  const list = offlinePractice(done, {}, 5, "2026-12-30", exists).weak_lessons;
  assert.deepEqual(list, ["exam-beginner-1", ...real.slice(0, 7)], "a removed one does not take a place in the list");
  assert.match(text("lib/local-api.ts"), /offlinePractice\([^\n]*lessonBySlug\(slug\)/);
});

test("the result screen names the score this lesson needs", () => {
  assert.match(text("components/LessonEngine.tsx"), /engine\.needPass", \{ need: Math\.round\(lesson\.threshold \* 100\) \}/);
  assert.match(text("lib/local-api.ts"), /threshold: passMark\(spec\.slug\)/);
});
