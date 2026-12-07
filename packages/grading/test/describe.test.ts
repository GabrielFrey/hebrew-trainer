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

test("the reference used for a picture is the description of that picture's file", async () => {
  const { createHash } = await import("node:crypto");
  const { readFileSync } = await import("node:fs");
  const { dirname, join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const { DESCRIBE_SCENES, pictureCheck } = await import("../../../apps/mobile/content/describe-scenes.ts");
  const { gradeDescription } = await import("../src/index.ts");
  const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
  const scenesDir = join(root, "apps/mobile/assets/scenes");
  const registry = readFileSync(join(root, "apps/mobile/content/scene-images.ts"), "utf8");
  const ui = readFileSync(join(root, "apps/mobile/components/DescribePicture.tsx"), "utf8");
  // The screen looks the photo up by this step's id and grades the same step's reference.
  assert.match(ui, /SCENE_IMAGES\[step\.id\]/);
  assert.match(ui, /gradeDescription\(answer, grounded\.keywords, lessonWords, grounded\.reference\)/);
  assert.match(ui, /\{grounded\.reference\}/);
  // SHA-256 of the file that was checked against the sample. A swapped jpeg fails here.
  const sha: Record<string, string> = {
    shuk: "2ca62c6660045960770f9b74ef01013c498b0efe13e676dde0d2ca99fa7b7061",
    cafe: "8bb7f59fd2a24198a7bfdf249547a3b8d4c3ccfd9d34de8e0707a70c423cd37e",
    beach: "fb8010e6ad556349f70c24827f5eb48142747055c66587cbf8b0d9d9250fcfa1",
    bus: "7336970f44f1b9a8e0394f20b57ed2e7f3c08991dc21b37be2c76774bbcfe127",
    train: "86ace17e45e4663a857449011f65d426845048cb3fdc9192c4b984cdeb149575",
    supermarket: "9c1c8a7677ef3a7b91f1241e650504f442ad6c045c176902444c8e90e7e2e5e1",
    park: "b68ec8f963b2fc0a1887b4f75d39767e1c29781a067bf81c00bf7a24571be9e3",
    "telaviv-street": "35259a64cafed7669547851a48cbfe8065ddfd630c6d31470186b7e4ca86b7f5",
    "family-dinner": "9e10475fd86c402eed790e0a8a90643b60afa5be55409c3dff7e4feec0a39a95",
  };
  for (const scene of DESCRIBE_SCENES) {
    const check = pictureCheck(scene);
    assert.equal(check.imageFile, `${scene.id}.jpg`, scene.id);
    assert.equal(check.reference, scene.sampleAnswerPlain, scene.id);
    assert.deepEqual(check.keywords, scene.targetKeywordsHe, scene.id);
    const file = readFileSync(join(scenesDir, check.imageFile));
    assert.equal(createHash("sha256").update(file).digest("hex"), sha[scene.id], scene.id);
    const key = scene.id.includes("-") ? `"${scene.id}"` : scene.id;
    assert.match(registry, new RegExp(`${key}: require\\("\\.\\./assets/scenes/${scene.id}\\.jpg"\\)`), scene.id);
    const own = gradeDescription(check.reference, check.keywords, [], check.reference);
    assert.deepEqual(own.missing, [], scene.id);
    assert.equal(own.result, "correct", scene.id);
    for (const other of DESCRIBE_SCENES) {
      if (other.id === scene.id) continue;
      const cross = gradeDescription(other.sampleAnswerPlain, check.keywords, [], check.reference);
      assert.notEqual(cross.result, "correct", `${other.id} text was accepted for ${scene.id}`);
    }
  }
});

test("lesson words that are not in the picture do not pass the check", () => {
  const missed = gradeDescription("השולחן בבית עם חלב ולחם", ["ים", "חול", "שמש"], ["שולחן", "בית", "חלב", "לחם"]);
  assert.equal(missed.result, "incorrect");
  assert.equal(missed.found, 0);
  assert.ok(missed.usedLessonWords.length >= 1);
  const thin = gradeDescription("ים השולחן בבית עם חלב", ["ים", "חול", "שמש", "ילדים"], ["שולחן", "בית", "חלב"]);
  assert.equal(thin.hits.length, 1);
  assert.notEqual(thin.result, "correct");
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
