import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { foldPosture, sideTabs, lessonColumns } from "../../../apps/mobile/lib/fold-posture.ts";

const root = join(import.meta.dirname, "../../..");

test("a normal iPhone and an iPad stay on today's layout", () => {
  assert.equal(foldPosture({ width: 390, height: 844 }), "compact");
  assert.equal(foldPosture({ width: 844, height: 390 }), "compact");
  assert.equal(foldPosture({ width: 1024, height: 768, model: "iPad" }), "compact");
  assert.equal(foldPosture({ width: 430, height: 932, model: "iPhone Duo", state: "closed" }), "compact");
});

test("an open iPhone Duo picks landscape, portrait, or book from the window", () => {
  assert.equal(foldPosture({ width: 1200, height: 700, model: "iPhone Duo" }), "landscape");
  assert.equal(foldPosture({ width: 780, height: 1200, model: "iPhone Duo" }), "portrait");
  assert.equal(foldPosture({ width: 900, height: 820, model: "iPhone Duo" }), "book");
  assert.equal(lessonColumns("landscape"), 4);
  assert.equal(lessonColumns("portrait"), 2);
  assert.equal(lessonColumns("compact"), 1);
});

test("a half fold is tabletop or a book, and a preview wins", () => {
  assert.equal(foldPosture({ width: 780, height: 1200, model: "iPhone Duo", state: "half-opened", hinge: "horizontal" }), "tabletop");
  assert.equal(foldPosture({ width: 900, height: 820, model: "iPhone Duo", state: "half-opened", hinge: "vertical" }), "book");
  assert.equal(foldPosture({ width: 390, height: 844, preview: "landscape" }), "landscape");
});

test("the shell keeps the phone tab bar and adds a rail for the open landscape screen", () => {
  const shell = readFileSync(join(root, "apps/mobile/components/Shell.tsx"), "utf8");
  const engine = readFileSync(join(root, "apps/mobile/components/LessonEngine.tsx"), "utf8");
  assert.match(shell, /testID="tab-bar"/);
  assert.match(shell, /testID="tab-rail"/);
  assert.match(shell, /axis=\{vertical \? "vertical" : "horizontal"\}/);
  assert.match(engine, /hinge-gap/);
  assert.match(readFileSync(join(root, "apps/mobile/components/LearningPath.tsx"), "utf8"), /path-hero/);
  assert.match(readFileSync(join(root, "apps/mobile/app/(tabs)/learn.tsx"), "utf8"), /book-split/);
});

test("Duo stands the tab bar on the right; an ordinary iPhone keeps it at the bottom", () => {
  assert.equal(sideTabs(0, 85), true);
  assert.equal(sideTabs(0, 0), false);
  assert.equal(sideTabs(62, 62), false);
});
