import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { formatDay, isolateHebrew } from "../../../apps/mobile/lib/bidi.ts";
import { DROP_LEAD, DROP_LENS_SCALE, DROP_TRAIL, dropEdges, dropLensScale, dropNearestIndex, dropScaleY } from "../../../apps/mobile/lib/tab-drop.ts";

const here = dirname(fileURLToPath(import.meta.url));
const src = (p: string) => readFileSync(join(here, "../../../apps/mobile", p), "utf8");

test("Hebrew runs inside Latin or Cyrillic text are isolated, Hebrew-only text is left alone", () => {
  assert.equal(isolateHebrew("What does שָׁלוֹם mean?"), "What does \u2068שָׁלוֹם\u2069 mean?");
  assert.equal(isolateHebrew("Final letters (ך ם ן ף ץ)"), "Final letters (\u2068ך ם ן ף ץ\u2069)");
  assert.equal(isolateHebrew("Что значит מה נשמע?"), "Что значит \u2068מה נשמע\u2069?");
  assert.equal(isolateHebrew("מה שלומך?"), "מה שלומך?");
  assert.equal(isolateHebrew("hello"), "hello");
});

test("review dates are shown as local short dates", () => {
  assert.match(formatDay("2026-11-29", "en"), /29/);
  assert.equal(formatDay("bad", "en"), "bad");
});

test("service and debug labels are gone from the screens", () => {
  const screens = ["app/index.tsx", "app/review.tsx", "app/learn/[slug].tsx", "app/profile.tsx", "components/Shell.tsx"].map(src).join("\n");
  for (const key of ["review.srsHint", "onboarding.reviewFlag", "onboarding.demoNote", "lesson.speechUnavailable", "lesson.needsReview"]) {
    assert.ok(!screens.includes(`"${key}"`), key);
  }
  // The connection badge only appears when a server is configured.
  assert.match(src("components/Shell.tsx"), /if \(!remoteEnabled\(\)\) return;/);
});

test("phone uses a bottom tab bar, wide screens a side navigation, lessons are focused", () => {
  const shell = src("components/Shell.tsx");
  assert.ok(shell.includes('testID="tab-bar"') && shell.includes('testID="side-nav"'));
  assert.match(src("app/learn/[slug].tsx"), /<Shell focused wideContent>/);
});

test("recognition choices hide transliteration until the answer is revealed", () => {
  const lesson = src("app/learn/[slug].tsx");
  const choice = lesson.split("\n").filter((line) => line.includes("<Translit") && line.includes("c.translit"));
  assert.equal(choice.length, 1);
  assert.match(choice[0], /show=\{translit && revealed\}/);
});

test("the 56px Hebrew prompt keeps line height room for niqqud", () => {
  assert.match(src("app/learn/[slug].tsx"), /fontSize: 56, lineHeight: 84/);
});

test("the tab drop stretches toward the next tab, then settles", () => {
  const from = dropEdges(0, 80, 4);
  const to = dropEdges(3, 80, 4);
  assert.ok(to.left > from.right);
  const rest = from.right - from.left;
  assert.equal(dropScaleY(rest, rest), 1);
  assert.ok(dropScaleY(to.right - from.left, rest) < 1);
  assert.equal(dropNearestIndex(to.left + rest / 2, 80, 5, 4), 3);
  assert.equal(dropNearestIndex(-40, 80, 5, 4), 0);
  assert.ok(DROP_LEAD.stiffness > DROP_TRAIL.stiffness);
  const drop = src("components/TabDrop.tsx");
  assert.match(drop, /withSpring/);
  assert.match(drop, /GlassView/);
  assert.match(drop, /isInteractive/);
  assert.match(drop, /reduceMotion/);
  assert.ok(DROP_LENS_SCALE >= 1.0 && DROP_LENS_SCALE <= 1.3);
  assert.equal(dropLensScale(true, false), DROP_LENS_SCALE);
  assert.equal(dropLensScale(true, true), 1);
  assert.equal(dropLensScale(false, false), 1);
  assert.match(src("components/Shell.tsx"), /<TabDrop/);
  assert.match(src("components/Shell.tsx"), /testID="tab-bar"/);
});

test("graded answers show the mascot, a new word only offers Next, and a choice fills in when selected", () => {
  const player = src("components/LessonEngine.tsx");
  assert.match(player, /selectedBg/);
  assert.match(player, /engine\.next/);
  assert.match(player, /BitiReaction/);
  assert.match(player, /tapMatchTile/);
  assert.match(player, /key=\{current\.id\}/);
  const reaction = src("components/BitiReaction.tsx");
  assert.match(reaction, /reduceMotion/);
  assert.match(reaction, /BitiMascot/);
  assert.match(reaction, /biti-cheer/);
  assert.match(reaction, /biti-sorry/);
});

test("tab screens swap instantly and reopen with their last data", () => {
  const layout = src("app/_layout.tsx");
  assert.match(layout, /animation: "none"/);
  for (const route of ["learn/index", "practice", "alphabet", "verbs", "profile"]) assert.ok(layout.includes(`"${route}"`), route);
  for (const file of ["app/practice.tsx", "app/alphabet.tsx", "app/verbs.tsx", "app/learn/index.tsx"]) assert.match(src(file), /peekScreen/);
  assert.match(src("lib/screen-cache.ts"), /userId/);
});

test("the glass light follows the device on the UI thread and ProMotion is enabled", () => {
  const motion = src("lib/glass-motion.tsx");
  assert.match(motion, /useAnimatedSensor\(SensorType\.GRAVITY/);
  assert.match(motion, /useFrameCallback/);
  assert.match(motion, /reduceMotion/);
  assert.equal(motion.includes("setState"), false, "no React state per frame");
  assert.match(src("app/_layout.tsx"), /GlassMotionProvider/);
  assert.match(src("lib/glass.tsx"), /LiveLight/);
  assert.match(src("components/AmbientBackground.tsx"), /useGlassTilt/);
  const app = JSON.parse(src("app.json"));
  assert.equal(app.expo.ios.infoPlist.CADisableMinimumFrameDurationOnPhone, true);
});
