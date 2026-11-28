import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { formatDay, isolateHebrew } from "../../../apps/mobile/lib/bidi.ts";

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
