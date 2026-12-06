/**
 * Tab-drop geometry, spring and SDF. No React Native imports, so node:test can run it.
 * The Skia shader repeats this math; these functions are the source of the uniforms.
 */

/** Share of each tab the drop covers at rest. Wide enough to read as the tab, with a gap on either side. */
<<<<<<< HEAD
export const DROP_REST_RATIO = 0.76;

/** Drop thickness as a share of the bar. Below 1 the drop sits inside the bar instead of towering over it. */
export const DROP_BULGE = 0.9;
=======
export const DROP_REST_RATIO = 0.84;

/** The drop stands taller than the bar so the two glass shapes weld along a meniscus. */
export const DROP_BULGE = 1.08;
>>>>>>> 6cd495dd8e6425bdcd701ae5242d99f256381cf7

/** Phone bar inset from each screen edge. The pill is shorter than a full-bleed bar. */
export const TAB_BAR_INSET = 36;

/** Minimum tab control size. Apple HIG asks for 44pt; the bar is a little taller than that. */
export const TAB_TOUCH_MIN = 56;

/** Switch spring from the glass spec: underdamped (ζ ≈ 0.72) so the drop wobbles as it lands. */
export const DROP_STIFFNESS = 280;
export const DROP_DAMPING = 24;

/** Leading edge uses the switch spring. Trailing edge is softer so a stretch can catch up. */
export const DROP_LEAD = { damping: DROP_DAMPING, stiffness: DROP_STIFFNESS, mass: 1 };
export const DROP_TRAIL = { damping: 16, stiffness: 170, mass: 1 };

/** Pressed size of the drop itself. The bar behind it does not scale. */
export const DROP_HOLD_SCALE = 1.06;
export const DROP_LENS_SCALE = DROP_HOLD_SCALE;

/** Magnification of the tab row sampled under the lens. */
export const DROP_MAGNIFY = 1.25;

export const IOR_R = 0.64;
export const IOR_G = 0.66;
export const IOR_B = 0.68;

export const DROP_MAX_ELEMENTS = 4;
export const DROP_ELEM_STRIDE = 6;

/**
 * A tab press always navigates. `glassReady` is ignored on purpose: a missing
 * shader, snapshot, or Skia runtime must not swallow the tap.
 */
export function commitTabPress(index: number, count: number, glassReady: boolean): number | null {
  void glassReady;
  if (!Number.isInteger(index) || index < 0 || index >= count) return null;
  return index;
}

export function dropRestWidth(tabWidth: number): number {
  return tabWidth * DROP_REST_RATIO;
}

export function dropEdges(index: number, tabWidth: number, inset = 0): { left: number; right: number } {
  const rest = dropRestWidth(tabWidth);
  const left = inset + index * tabWidth + (tabWidth - rest) / 2;
  return { left, right: left + rest };
}

/**
 * Pressed or dragged size of the drop. Reduce Motion keeps the drop at rest.
 * 1.15 sits in the 1.1–1.15 hold range and in the existing lens bound.
 */
export function dropLensScale(active: boolean, reduceMotion: boolean): number {
  if (reduceMotion || !active) return 1;
  return DROP_HOLD_SCALE;
}

/** The capsule shortens a little while it is stretched, then returns to 1 at rest. */
export function dropScaleY(width: number, rest: number): number {
  if (rest <= 0) return 1;
  const extra = Math.max(0, width - rest);
  return Math.max(0.82, 1 - (extra / rest) * 0.18);
}

export function dropNearestIndex(center: number, tabWidth: number, count: number, inset = 0, rtl = false): number {
  if (tabWidth <= 0 || count <= 0) return 0;
  const raw = Math.round((center - inset - tabWidth / 2) / tabWidth);
  const visual = Math.max(0, Math.min(count - 1, raw));
  return rtl ? count - 1 - visual : visual;
}

/** Nearest measured center. Used when tabs are not a perfect equal grid (RTL, Duo widths). */
export function dropNearestCenter(position: number, centers: number[]): number {
  "worklet";
  if (!centers.length) return 0;
  let best = 0;
  let dist = Infinity;
  for (let i = 0; i < centers.length; i++) {
    const d = Math.abs(position - centers[i]);
    if (d < dist) {
      dist = d;
      best = i;
    }
  }
  return best;
}

/**
 * Tab a drag ends on: the nearest centre to where the drop is heading, so a quick flick
 * reaches the next tab in either direction. Velocity is in px/s and projected 0.12 s ahead.
 */
export function dragTarget(position: number, velocity: number, centers: number[]): number {
  "worklet";
  return dropNearestCenter(position + velocity * 0.12, centers);
}

/** Slot origin along the bar. RTL flips the visual order; the icons themselves stay put. */
export function dropSlotLeft(index: number, count: number, tabWidth: number, inset = 0, rtl = false): number {
  const visual = rtl ? count - 1 - index : index;
  return inset + Math.max(0, visual) * tabWidth;
}

export type DropPhase = "rest" | "drag" | "fly";

/**
 * Which tab is painted active.
 * Drag keeps the committed tab. A tap or a release greys every icon until the drop settles.
 */
export function dropPaintIndex(phase: DropPhase, route: number, target: number, settled: boolean): number {
  if (phase === "drag") return route;
  if (phase === "fly" && !settled) return -1;
  if (phase === "fly") return target;
  return route;
}

/** Semi-implicit Euler step of x'' = -stiffness (x - target) - damping x'. */
export function springStep(
  pos: number,
  vel: number,
  target: number,
  dt: number,
  stiffness = DROP_STIFFNESS,
  damping = DROP_DAMPING,
): { pos: number; vel: number } {
  "worklet";
  const step = Math.max(0, Math.min(dt, 0.05));
  const acc = -stiffness * (pos - target) - damping * vel;
  const nextVel = vel + acc * step;
  return { pos: pos + nextVel * step, vel: nextVel };
}

/** Stretch along the motion and squash across it. Velocity is in px/s. */
export function dropDeform(restAlong: number, restCross: number, velocity: number): { along: number; cross: number } {
  "worklet";
  const stretch = Math.min(0.42, Math.abs(velocity) / 1400);
  const along = restAlong * (1 + stretch);
  const cross = restCross * Math.max(0.82, 1 - stretch * 0.45);
  return { along, cross };
}

export function sdRoundedBox(px: number, py: number, hx: number, hy: number, radius: number): number {
  const r = Math.max(0, Math.min(radius, Math.min(hx, hy)));
  const qx = Math.abs(px) - hx + r;
  const qy = Math.abs(py) - hy + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(ox, oy) - r;
}

/** Cubic polynomial smooth-min. Close surfaces merge; distant ones do not. */
export function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * h * k * (1 / 6);
}

export type DropElement = { cx: number; cy: number; hx: number; hy: number; r: number };

export function packElements(elements: DropElement[]): number[] {
  "worklet";
  const out = new Array(DROP_MAX_ELEMENTS * DROP_ELEM_STRIDE).fill(0);
  const n = Math.min(elements.length, DROP_MAX_ELEMENTS);
  for (let i = 0; i < n; i++) {
    const e = elements[i];
    const o = i * DROP_ELEM_STRIDE;
    out[o] = e.cx;
    out[o + 1] = e.cy;
    out[o + 2] = e.hx;
    out[o + 3] = e.hy;
    out[o + 4] = e.r;
    out[o + 5] = 1;
  }
  return out;
}

export function sceneDistance(px: number, py: number, elements: DropElement[], k: number): number {
  let d = 1e5;
  elements.forEach((e, i) => {
    const sd = sdRoundedBox(px - e.cx, py - e.cy, e.hx, e.hy, e.r);
    d = i === 0 ? sd : smin(d, sd, k);
  });
  return d;
}

/** Finite-difference normal. Near the rim the meniscus tilts outward (smaller z). */
export function sceneNormal(px: number, py: number, elements: DropElement[], k: number, epsilon = 0.75): { x: number; y: number; z: number } {
  const s = (x: number, y: number) => sceneDistance(x, y, elements, k);
  const dx = s(px + epsilon, py) - s(px - epsilon, py);
  const dy = s(px, py + epsilon) - s(px, py - epsilon);
  const d = s(px, py);
  const rim = d > -2 ? 1 : 0;
  const nz = rim ? 0.35 : 2.2;
  const len = Math.hypot(dx, dy, nz) || 1;
  return { x: dx / len, y: dy / len, z: nz / len };
}

export function refract(i: { x: number; y: number; z: number }, n: { x: number; y: number; z: number }, eta: number): { x: number; y: number; z: number } | null {
  const dot = i.x * n.x + i.y * n.y + i.z * n.z;
  const k = 1 - eta * eta * (1 - dot * dot);
  if (k < 0) return null;
  const scale = eta * dot + Math.sqrt(k);
  return { x: eta * i.x - scale * n.x, y: eta * i.y - scale * n.y, z: eta * i.z - scale * n.z };
}

export function fresnelRim(normalZ: number): number {
  return Math.pow(1 - Math.min(1, Math.max(0, normalZ)), 4);
}

/** Press deepens the merge (k) and bends the lens a little more (lower IOR). */
export function pressGlass(press: number): { k: number; ior: number; scale: number } {
  "worklet";
  const t = Math.min(1, Math.max(0, press));
  return { k: 10 + t * 22, ior: IOR_G - t * 0.08, scale: 1 + (DROP_HOLD_SCALE - 1) * t };
}

/**
 * Pixel nudge for a bend that stays constant in points.
 * A @3x screen travels 1.5× as many pixels as @2x for the same point offset.
 */
export function refractionOffset(dir: { x: number; y: number }, pixelRatio: number, strength = 18): { x: number; y: number } {
  const px = pixelRatio > 0 ? pixelRatio : 1;
  return { x: dir.x * strength * px, y: dir.y * strength * px };
}

export type DropPose = {
  barW: number;
  barH: number;
  pos: number;
  vertical: boolean;
  rest: number;
  cross: number;
  vel: number;
  press: number;
  stretch: number;
};

/** Bar, drop, and a velocity trail. The shader reads these through `u_elements`. */
export function dropElements(input: DropPose): DropElement[] {
  "worklet";
  const g = pressGlass(input.press);
  const deform = dropDeform(input.rest, input.cross, input.vel);
  const along = (deform.along * g.scale * input.stretch) / 2;
  const crossH = (deform.cross * g.scale * DROP_BULGE) / 2;
  const cx = input.vertical ? input.barW / 2 : input.pos;
  const cy = input.vertical ? input.pos : input.barH / 2;
  const hx = input.vertical ? crossH : along;
  const hy = input.vertical ? along : crossH;
  const bar: DropElement = {
    cx: input.barW / 2,
    cy: input.barH / 2,
    hx: Math.max(1, input.barW / 2 - 1),
    hy: Math.max(1, input.barH / 2 - 1),
    r: Math.min(input.barW, input.barH) / 2,
  };
  const drop: DropElement = { cx, cy, hx: Math.max(1, hx), hy: Math.max(1, hy), r: Math.max(1, Math.min(hx, hy)) };
  const out = [bar, drop];
  const trail = Math.min(input.rest, Math.abs(input.vel) / 28);
  if (trail > 6) {
    const dir = input.vel < 0 ? -1 : 1;
    const shift = dir * trail * 0.45;
    out.push(
      input.vertical
        ? { cx, cy: cy - shift, hx: hx * 0.85, hy: trail / 2, r: Math.max(1, hx * 0.7) }
        : { cx: cx - shift, cy, hx: trail / 2, hy: hy * 0.85, r: Math.max(1, hy * 0.7) },
    );
  }
  return out;
}
