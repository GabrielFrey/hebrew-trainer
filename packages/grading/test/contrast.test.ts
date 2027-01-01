import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { color, contrastRatio } from "../../../packages/design-tokens/src/index.ts";

const here = dirname(fileURLToPath(import.meta.url));
const src = (p: string) => readFileSync(join(here, "../../../apps/mobile", p), "utf8");

/**
 * Pairs that carry text or a UI boundary.
 * 4.5 is WCAG AA for normal text. 3 is AA for large text and for UI components (1.4.11).
 * `paper` on a fill is the label of a solid button. `paper` on `track` is the switch knob.
 */
const PAIRS: Array<[string, string, number]> = [
  ["ink", "sand", 4.5],
  ["ink", "paper", 4.5],
  ["ink", "sandDeep", 4.5],
  ["inkSoft", "sand", 4.5],
  ["inkSoft", "paper", 4.5],
  ["inkSoft", "sandDeep", 4.5],
  ["ink", "correctBg", 4.5],
  ["ink", "incorrectBg", 4.5],
  ["ink", "almostBg", 4.5],
  ["ink", "selectedBg", 4.5],
  ["indigo", "selectedBg", 3],
  ["correct", "correctBg", 4.5],
  ["incorrect", "incorrectBg", 4.5],
  ["almost", "almostBg", 4.5],
  ["indigo", "sand", 4.5],
  ["indigo", "paper", 4.5],
  ["indigo", "sandDeep", 4.5],
  ["olive", "sand", 4.5],
  ["olive", "paper", 4.5],
  ["pomegranate", "sand", 4.5],
  ["pomegranate", "paper", 4.5],
  ["gold", "sand", 4.5],
  ["gold", "paper", 4.5],
  ["paper", "indigo", 4.5],
  ["paper", "olive", 4.5],
  ["paper", "pomegranate", 4.5],
  ["paper", "gold", 4.5],
  ["secondary", "paper", 4.5],
  ["secondary", "sand", 4.5],
  ["accent", "paper", 4.5],
  ["accent", "sand", 4.5],
  ["line", "paper", 3],
  ["line", "sand", 3],
  ["track", "paper", 3],
  ["track", "sand", 3],
  ["paper", "track", 3],
];

const PALETTES = ["light", "dark", "lightContrast", "darkContrast"] as const;

test("theme tokens meet WCAG AA for text and UI boundaries", () => {
  const failures: string[] = [];
  for (const name of PALETTES) {
    const palette = color[name];
    for (const [fg, bg, min] of PAIRS) {
      const ratio = contrastRatio(palette[fg], palette[bg]);
      if (!(ratio >= min)) failures.push(`${name} ${fg} on ${bg} = ${ratio.toFixed(2)} (need ${min})`);
    }
  }
  assert.deepEqual(failures, []);
});

test("default black text fails on the dark canvas, so Hebrew text sets ink", () => {
  assert.ok(contrastRatio("#000000", color.dark.sand) < 3);
  assert.match(src("components/HebrewText.tsx"), /color: palette\.ink/);
  assert.match(src("app/_layout.tsx"), /style=\{scheme === "dark" \? "light" : "dark"\}/);
  // The navigation screen on top decides the clock's colour on iOS, so it must be told the app's theme too.
  assert.match(src("app/_layout.tsx"), /statusBarStyle: scheme === "dark" \? "light" : "dark"/);
});

test("chrome is glass and content cards stay on opaque paper", () => {
  const shell = src("components/Shell.tsx");
  assert.match(shell, /GlassSurface/);
  assert.match(shell, /testID="tab-bar"/);
  assert.match(shell, /testID="side-nav"/);
  assert.match(src("lib/glass.tsx"), /isReduceTransparencyEnabled|reduceTransparency/);
  assert.match(src("lib/glass.tsx"), /increaseContrast/);
  // Liquid Glass v4: content cards are layered glass too; lib/glass.tsx falls back to opaque paper under Reduce Transparency / Increase Contrast.
  assert.match(src("components/DailyGoal.tsx"), /GlassSurface/);
  assert.match(src("lib/glass.tsx"), /palette\.paper/);
});
