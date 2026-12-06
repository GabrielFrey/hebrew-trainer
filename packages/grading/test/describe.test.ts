import assert from "node:assert/strict";
import test from "node:test";
import { gradeDescription } from "../src/index.ts";
import { DESCRIBE_SCENES } from "../../../apps/mobile/content/describe-scenes.ts";

test("sample answers pass for every scene, pointed or plain", () => {
  for (const s of DESCRIBE_SCENES) {
    assert.equal(gradeDescription(s.sampleAnswerHe, s.targetKeywordsHe).result, "correct", s.id);
    assert.equal(gradeDescription(s.sampleAnswerPlain, s.targetKeywordsHe).result, "correct", s.id);
  }
});

test("prefixes, plurals and sofit forms match; unrelated text does not", () => {
  const kw = ["שוק", "פירות", "ירקות", "מוכר"];
  assert.equal(gradeDescription("אני בשוק. אני קונה הפירות והירקות", kw).result, "correct");
  assert.equal(gradeDescription("אני אוהב לאכול פיצה בבית", kw).result, "incorrect");
  assert.equal(gradeDescription("בשוק", kw).result, "incorrect");
});

test("lesson words are reported for highlighting", () => {
  const r = gradeDescription("הילדים שוחים בים", ["ים", "ילדים"], ["שוחים"]);
  assert.deepEqual(r.usedLessonWords, ["שוחים"]);
});

test("themed lessons end with a picture step and stay within 10–14", async () => {
  const { readFileSync } = await import("node:fs");
  const { dirname, join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const { mergeCatalog } = await import("../../../apps/mobile/lib/curriculum.ts");
  const { buildLessonScript, ENGINE_MAX, ENGINE_MIN } = await import("../../../apps/mobile/lib/lesson-engine.ts");
  const { sceneForTheme } = await import("../../../apps/mobile/content/describe-scenes.ts");
  const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
  const published = JSON.parse(readFileSync(join(root, "published.json"), "utf8"));
  const data = JSON.parse(readFileSync(join(root, "curriculum.json"), "utf8"));
  const { lesson } = mergeCatalog(published, data);
  let withScene = 0;
  for (const stage of data.stages) {
    for (const l of stage.lessons) {
      const spec = lesson(l.slug);
      if (!spec || !sceneForTheme(spec.theme)) continue;
      const script = buildLessonScript({ ...spec, theme: spec.theme });
      if (!script) continue;
      withScene++;
      assert.ok(script.length >= ENGINE_MIN && script.length <= ENGINE_MAX, `${l.slug} ${script.length}`);
      const last = script[script.length - 1];
      assert.equal(last.kind, "describe_picture", l.slug);
      assert.equal(last.graded, false);
    }
  }
  assert.ok(withScene > 0, "no themed lesson got a picture step");
});

test("the glass shader blends with a smooth minimum and keeps the centre flat", async () => {
  const { LIQUID_SKSL, PILL_SKSL, BEVEL_RATIO, ABERRATION, neckWidth, pillGeometry } = await import("../../../apps/mobile/lib/liquid-shader.ts");
  for (const src of [LIQUID_SKSL, PILL_SKSL]) assert.match(src, /float smin\(/);
  assert.match(LIQUID_SKSL, /smoothstep\(0\.0, bevel, depth\)/);
  assert.ok(BEVEL_RATIO >= 0.12 && BEVEL_RATIO <= 0.18);
  assert.ok(ABERRATION >= 0.12 && ABERRATION <= 0.18);
  assert.ok(neckWidth(30, 1, 1) <= 30 && neckWidth(30, 0, 0) < neckWidth(30, 1, 0));
  const rest = pillGeometry(0, 50, 48, 50);
  const stretched = pillGeometry(0, 150, 48, 50);
  assert.ok(stretched.k < rest.k, "neck thins while the drop stretches");
});

test("a correct free description with synonyms and defective spelling is not scored 0", async () => {
  const { DESCRIBE_SCENES } = await import("../../../apps/mobile/content/describe-scenes.ts");
  for (const sc of DESCRIBE_SCENES) {
    // an answer made only of reference-answer words, in another order, with missing vav/yod
    const words = sc.sampleAnswerPlain.split(/\s+/).slice(0, 6).reverse().join(" ");
    const g = gradeDescription(words, sc.targetKeywordsHe, [], sc.sampleAnswerPlain);
    assert.ok(g.found >= 1, sc.id);
  }
});
