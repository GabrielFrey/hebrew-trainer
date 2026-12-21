import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { TAB_DROP_SKSL } from "../../../apps/mobile/lib/tab-drop-shader.ts";
import {
  dropView,
  DROP_DAMPING,
  DROP_FACE_SCALE,
  DROP_HEIGHT_RATIO,
  DROP_HOLD_SCALE,
  DROP_LEAD,
  DROP_LIFT,
  DROP_MAX_ELEMENTS,
  DROP_REST_RATIO,
  DROP_STIFFNESS,
  DROP_TRAIL,
  IOR_B,
  IOR_G,
  IOR_R,
  LENS_SCALE,
  TAB_BAR_INSET,
  TAB_TOUCH_MIN,
  dropClampTrailing,
  dropDragBox,
  dropDragEdges,
  dropLabelSlotFraction,
  dropStretchExtra,
  dropCoversSlot,
  dropDeform,
  dropElements,
  dropFaceSlot,
  dropLead,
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
  assert.equal(DROP_STIFFNESS, 760);
  assert.equal(DROP_DAMPING, 32);
  const zeta = DROP_DAMPING / (2 * Math.sqrt(DROP_STIFFNESS));
  assert.ok(zeta > 0.55 && zeta < 0.65, `damping ratio ${zeta}`);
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
  assert.ok(moving.along / still.along >= 1.3 && moving.along / still.along <= 1.5);
  assert.equal(dropDeform(40, 56, 2800).along, 60);
  assert.ok(moving.cross < still.cross);
  assert.equal(dropLead(10, 0), 0);
  assert.equal(dropLead(10, 200), 4.5);
  assert.equal(dropLead(10, -200), -4.5);
  const rest = pressGlass(0);
  const held = pressGlass(1);
  assert.ok(held.k > rest.k);
  assert.ok(held.ior < rest.ior);
  assert.equal(held.scale, DROP_HOLD_SCALE);
  assert.equal(DROP_HOLD_SCALE, 1.15);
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
  assert.ok(drop.hy > calm[0].hy, "the drop stands proud of the bar");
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
  assert.ok(DROP_REST_RATIO >= 0.85 && DROP_REST_RATIO <= 0.9);
  assert.ok(DROP_HEIGHT_RATIO >= 0.75 && DROP_HEIGHT_RATIO <= 0.92);
  assert.ok(LENS_SCALE >= 1.15 && LENS_SCALE <= 1.2);
  assert.equal(DROP_FACE_SCALE, LENS_SCALE);
  assert.equal(dropClampTrailing(100, 40, 50), 50);
  assert.equal(dropClampTrailing(100, 60, 50), 60);
  assert.equal(dropClampTrailing(40, 110, 50), 90);
  assert.equal(dropStretchExtra(0, 60), 0);
  assert.equal(dropStretchExtra(40, 60), 0);
  assert.equal(dropStretchExtra(940, 60), 60);
  assert.ok(Math.abs(dropStretchExtra(490, 60) - 30) < 1e-6);
  const dragRight = dropDragEdges(100, 50, 20, 1);
  assert.equal(dragRight.max, 125);
  assert.equal(dragRight.min, 55);
  const dragLeft = dropDragEdges(100, 50, 20, -1);
  assert.equal(dragLeft.min, 75);
  assert.equal(dragLeft.max, 145);
  const box = dropDragBox(100, 70, 10);
  assert.equal(box.min, 55);
  assert.equal(box.max, 125);
  assert.ok(DROP_LIFT >= 1.1 && DROP_LIFT <= 1.15);
  assert.ok(dropLabelSlotFraction() * LENS_SCALE < DROP_REST_RATIO);
  assert.equal(dropCoversSlot(100, 100, 60), true);
  assert.equal(dropCoversSlot(140, 100, 60), false);
  assert.equal(dropCoversSlot(100, 100, 0), false);
  assert.equal(dropFaceSlot(90, [10, 50, 100], 3), 2);
  assert.equal(dropFaceSlot(90, [10, 50], 3), -1);
  let lead = 0;
  let leadV = 0;
  let trail = 0;
  let trailV = 0;
  let gap = 0;
  for (let i = 0; i < 30; i++) {
    const a = springStep(lead, leadV, 80, 1 / 60, DROP_LEAD.stiffness, DROP_LEAD.damping);
    const b = springStep(trail, trailV, 80, 1 / 60, DROP_TRAIL.stiffness, DROP_TRAIL.damping);
    lead = a.pos;
    leadV = a.vel;
    trail = b.pos;
    trailV = b.vel;
    gap = Math.max(gap, lead - trail);
  }
  assert.ok(gap > 8, `leading edge should pull ahead, gap ${gap}`);
  const drop = src("components/TabDrop.tsx");
  assert.match(drop, /makeMutable/);
  assert.match(drop, /LENS_SCALE/);
  assert.match(drop, /translationX/);
  assert.match(drop, /dropDragBox/);
  assert.equal(drop.includes("DROP_TRACK"), false);
  assert.match(drop, /withSpring/);
  assert.match(drop, /rgba\(255,255,255,0\.75\)/);
  assert.equal(drop.includes("pos.value = dest"), false);
  assert.equal(drop.includes("onPaint"), false);
  assert.match(shell, /faces=\{/);
  assert.equal(shell.includes("onPaint"), false);
  const native = src("components/TabDropGlass.native.tsx");
  assert.match(native, /makeImageFromView/);
  assert.match(native, /RuntimeEffect/);
  assert.match(native, /useDerivedValue/);
});

test("only the bars in play follow the moving drop, hidden ones rest on their own tab", () => {
  const centers = [30, 90, 150, 210, 270, 330];
  const moving = { min: 100, max: 160, lift: 1.12 };
  const view = (own: number, shown: number, target: number, prev: number, c = centers) => dropView(own, shown, target, prev, c, 60, moving.min, moving.max, moving.lift);
  assert.deepEqual(view(1, 1, 4, -1), moving, "the bar on screen follows");
  assert.deepEqual(view(4, 1, 4, -1), moving, "the bar being opened follows before it is shown");
  assert.deepEqual(view(1, 4, 4, 1), moving, "the bar just left follows while it may still be drawn");
  assert.deepEqual(view(2, 1, 4, -1), { min: 120, max: 180, lift: 1 }, "any other bar rests on its own tab");
  assert.deepEqual(view(2, -1, -1, -1), moving, "before the first report nothing is treated as hidden");
  assert.deepEqual(view(2, 1, 4, -1, []), moving, "unmeasured centers fall back to the shared edges");
});
