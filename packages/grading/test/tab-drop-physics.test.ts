import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { TAB_DROP_SKSL } from "../../../apps/mobile/lib/tab-drop-shader.ts";
import {
  DROP_DAMPING,
  DROP_HOLD_SCALE,
  DROP_MAX_ELEMENTS,
  DROP_REST_RATIO,
  dragTarget,
  DROP_STIFFNESS,
  commitTabPress,
  IOR_B,
  IOR_G,
  IOR_R,
  TAB_BAR_INSET,
  TAB_TOUCH_MIN,
  dropDeform,
  dropElements,
  dropNearestCenter,
  dropNearestIndex,
  dropPaintIndex,
  dropSlotLeft,
  fresnelRim,
  packElements,
  pressGlass,
  refract,
  refractionOffset,
  sceneNormal,
  sdRoundedBox,
  smin,
  springStep,
} from "../../../apps/mobile/lib/tab-drop.ts";

const here = dirname(fileURLToPath(import.meta.url));
const src = (p: string) => readFileSync(join(here, "../../../apps/mobile", p), "utf8");

test("the switch spring is underdamped and settles on the chosen tab", () => {
  assert.equal(DROP_STIFFNESS, 280);
  assert.equal(DROP_DAMPING, 24);
  const zeta = DROP_DAMPING / (2 * Math.sqrt(DROP_STIFFNESS));
  assert.ok(zeta > 0 && zeta < 1);
  let pos = 0;
  let vel = 0;
  let peak = 0;
  for (let i = 0; i < 360; i++) {
    const step = springStep(pos, vel, 100, 1 / 120);
    pos = step.pos;
    vel = step.vel;
    peak = Math.max(peak, pos);
  }
  assert.ok(peak > 100, `expected overshoot, peak ${peak}`);
  assert.ok(Math.abs(pos - 100) < 1, `settled at ${pos}`);
  assert.ok(Math.abs(vel) < 8, `velocity ${vel}`);
});

test("smooth-min merges nearby surfaces and leaves distant ones alone", () => {
  assert.ok(smin(0, 0, 8) < 0);
  assert.equal(smin(0, 100, 8), 0);
  assert.equal(smin(4, -2, 0), -2);
  assert.ok(sdRoundedBox(0, 0, 10, 8, 4) < 0);
  assert.ok(sdRoundedBox(40, 0, 10, 8, 4) > 0);
});

test("element packing, refraction, and the fresnel rim match the shader", () => {
  const packed = packElements([{ cx: 1, cy: 2, hx: 3, hy: 4, r: 5 }]);
  assert.equal(packed.length, DROP_MAX_ELEMENTS * 6);
  assert.deepEqual(packed.slice(0, 6), [1, 2, 3, 4, 5, 1]);
  assert.equal(packed[11], 0);
  const n = { x: 0.35, y: 0, z: Math.sqrt(1 - 0.35 * 0.35) };
  const incident = { x: 0, y: 0, z: -1 };
  const red = refract(incident, n, IOR_R);
  const blue = refract(incident, n, IOR_B);
  assert.ok(red && blue);
  assert.notEqual(red.x, blue.x);
  assert.equal(fresnelRim(1), 0);
  assert.equal(fresnelRim(0), 1);
  assert.equal(IOR_R, 0.64);
  assert.equal(IOR_G, 0.66);
  assert.equal(IOR_B, 0.68);
  const hi = refractionOffset({ x: 1, y: 0 }, 3);
  const lo = refractionOffset({ x: 1, y: 0 }, 2);
  assert.equal(hi.x / lo.x, 1.5);
});

test("velocity stretches the drop and a press deepens the glass", () => {
  const still = dropDeform(40, 56, 0);
  assert.equal(still.along, 40);
  const moving = dropDeform(40, 56, 1400);
  assert.ok(moving.along > still.along);
  assert.ok(moving.cross < still.cross);
  const rest = pressGlass(0);
  const held = pressGlass(1);
  assert.ok(held.k > rest.k);
  assert.ok(held.ior < rest.ior);
  assert.equal(held.scale, DROP_HOLD_SCALE);
  assert.equal(DROP_HOLD_SCALE, 1.06);
});

test("icon color waits for the drop, and the nearest slot follows the finger", () => {
  assert.equal(dropPaintIndex("drag", 1, 3, false), 1);
  assert.equal(dropPaintIndex("fly", 1, 3, false), -1);
  assert.equal(dropPaintIndex("fly", 1, 3, true), 3);
  assert.equal(dropPaintIndex("rest", 1, 3, true), 1);
  assert.equal(dropNearestIndex(40, 80, 5, 0, false), 0);
  assert.equal(dropNearestIndex(40, 80, 5, 0, true), 4);
  assert.equal(dropNearestCenter(90, [10, 50, 100, 140]), 2);
  assert.equal(dropSlotLeft(0, 5, 10, 0, true), 40);
  assert.equal(dropSlotLeft(0, 5, 10, 0, false), 0);
});

test("the sdf pose stretches along the spring velocity and keeps a convex rim", () => {
  const calm = dropElements({ barW: 300, barH: 56, pos: 40, vertical: false, rest: 50, cross: 56, vel: 0, press: 0, stretch: 1 });
  const fast = dropElements({ barW: 300, barH: 56, pos: 40, vertical: false, rest: 50, cross: 56, vel: 900, press: 0, stretch: 1 });
  assert.equal(calm.length, 2);
  assert.equal(fast.length, 3);
  assert.ok(fast[2].cx < fast[1].cx);
  assert.ok(fast[1].hx > calm[1].hx);
  const drop = calm[1];
  const center = sceneNormal(drop.cx, drop.cy, calm, 16);
  const rim = sceneNormal(drop.cx, drop.cy - drop.hy, calm, 16);
  assert.ok(drop.hy < calm[0].hy, "the drop sits inside the bar, it does not tower over it");
  assert.ok(center.z > rim.z);
});

test("the shader source carries the glass spec, and the bar no longer wears a count", () => {
  assert.match(TAB_DROP_SKSL, /sdRoundedBox/);
  assert.match(TAB_DROP_SKSL, /smin/);
  assert.match(TAB_DROP_SKSL, /0\.64/);
  assert.match(TAB_DROP_SKSL, /0\.66/);
  assert.match(TAB_DROP_SKSL, /0\.68/);
  assert.match(TAB_DROP_SKSL, /pow\(1\.0 - clamp\(n\.z, 0\.0, 1\.0\), 4\.0\)/);
  assert.match(TAB_DROP_SKSL, /u_elems/);
  assert.match(TAB_DROP_SKSL, /u_px/);
  assert.match(TAB_DROP_SKSL, /refractVec\(rd, n/);
  const shell = src("components/Shell.tsx");
  assert.equal(shell.includes("99+"), false);
  assert.equal(shell.includes("due_cards"), false);
  assert.match(shell, /TAB_BAR_INSET/);
  assert.match(shell, /TAB_TOUCH_MIN/);
  assert.ok(TAB_BAR_INSET >= 28);
  assert.ok(TAB_TOUCH_MIN >= 44);
  assert.ok(DROP_REST_RATIO >= 0.7 && DROP_REST_RATIO <= 0.96);
  // One vector lens on every platform: no raster snapshot, no blur.
  for (const file of ["components/TabDropGlass.tsx", "components/TabDropGlass.native.tsx"]) {
    assert.match(src(file), /TabDropLens/);
  }
  const lens = src("components/TabDropLens.tsx");
  assert.match(lens, /DROP_MAGNIFY/);
  assert.match(lens, /pointerEvents="none"/);
  assert.equal(lens.includes("makeImageFromView"), false);
  assert.match(src("components/Shell.tsx"), /mirror=\{!reduceMotion/);
});

test("a tab press navigates whether or not the glass shader is ready", () => {
  assert.equal(commitTabPress(2, 5, false), 2);
  assert.equal(commitTabPress(2, 5, true), 2);
  assert.equal(commitTabPress(0, 5, false), 0);
  assert.equal(commitTabPress(-1, 5, false), null);
  assert.equal(commitTabPress(5, 5, false), null);
  assert.equal(commitTabPress(1.5, 5, false), null);
  const drop = src("components/TabDrop.tsx");
  const press = drop.slice(drop.indexOf("const pressTab"), drop.indexOf("const pressRef"));
  assert.match(press, /commitTabPress/);
  assert.ok(press.indexOf("onCommit(next)") < press.indexOf("animateTo"), "navigation is not waiting on the spring");
  assert.equal(drop.includes("minDistance(0)"), false);
  assert.equal(drop.includes("owned.current"), false);
  assert.equal(drop.includes("shaderReady ? 0"), false);
  assert.match(drop, /pointerEvents="none"/);
  assert.equal(drop.includes("BlurView"), false, "the drop body is clear glass, not a blur");
  assert.match(drop, /onFinalize/);
  assert.match(drop, /zIndex: 1/);
  const shell = src("components/Shell.tsx");
  assert.match(shell, /onPress=\{copy \? undefined : \(\) => selectRef\.current\(i\)\}/);
});

test("the tab lens SkSL compiles with CanvasKit", async () => {
  const { createRequire } = await import("node:module");
  const { dirname, join } = await import("node:path");
  const require = createRequire(import.meta.url);
  const init = require("canvaskit-wasm/full");
  const wasmDir = dirname(require.resolve("canvaskit-wasm/full"));
  const ck = await init({ locateFile: (file: string) => join(wasmDir, file) });
  const effect = ck.RuntimeEffect.Make(TAB_DROP_SKSL);
  assert.ok(effect, "RuntimeEffect.Make returned null");
  effect.delete();
});

test("a drag ends on the tab it is heading to, in both directions", () => {
  const centers = [30, 90, 150, 210, 270];
  assert.equal(dragTarget(150, 0, centers), 2);
  assert.equal(dragTarget(130, 900, centers), 3);
  assert.equal(dragTarget(170, -900, centers), 1);
  assert.equal(dragTarget(10, -2000, centers), 0);
  assert.equal(dragTarget(300, 2000, centers), 4);
});
