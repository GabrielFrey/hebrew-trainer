/**
 * Tab-drop geometry, spring and SDF. No React Native imports, so node:test can run it.
 * The Skia shader repeats this math; these functions are the source of the uniforms.
 */

/**
 * Share of one measured tab the pill covers at rest.
 * 85–90% of the slot, centered, so the neighbors stay visible.
 */
export const DROP_REST_RATIO = 0.9;

/** Pill thickness as a share of the bar. 75–80%. Stretch does not change this. */
export const DROP_HEIGHT_RATIO = 0.9;

/**
 * Loupe magnification of the sharp active-color row, around the pill center.
 * The only knob for how big the icon and label look inside the glass.
 * Tune this after a device test. 1.15–1.2.
 */
export const LENS_SCALE = 1.2;


/** Extra scale in the rim ring only, so the edge reads as bent. The center stays at LENS_SCALE. */
export const LENS_EDGE_EXTRA = 0.08;

/** Same number as LENS_SCALE. The row transform is the only magnification; do not also grow the icon. */
export const DROP_FACE_SCALE = LENS_SCALE;

/**
 * Shader-only meniscus. The on-screen pill uses `DROP_HEIGHT_RATIO` so it does not
 * stand proud of the bar; the SDF path still welds a taller blob for the old lens.
 */
export const DROP_BULGE = 1.22;

/** Phone bar inset from each screen edge. Narrow, so six tabs still leave the drop room for its label. */
export const TAB_BAR_INSET = 28;

/** Minimum tab control size. Apple HIG asks for 44pt; the bar is a little taller than that. */
export const TAB_TOUCH_MIN = 56;

/**
 * Release spring. ζ = damping / (2 √stiffness) ≈ 0.59, so the pill overshoots
 * once and settles in about 300ms. Stiffness is in the 400–500 band.
 */
export const DROP_STIFFNESS = 760;
export const DROP_DAMPING = 32;

/** Both edges use this when a drag is released onto the nearest tab. */
export const DROP_SETTLE = { damping: DROP_DAMPING, stiffness: DROP_STIFFNESS, mass: 1 };

/**
 * Leading edge of a tap glide. Fast enough to pull ahead of the trail,
 * so the pill stretches while it crosses.
 */
export const DROP_LEAD = { damping: 56, stiffness: 1600, mass: 1 };

/** Trailing edge. Softer, so it lags. A tap or a drag finishes in about 300ms. */
export const DROP_TRAIL = { damping: 28, stiffness: 560, mass: 1 };

/**
 * Leading edge while the finger is down. Stiff enough that the edge stays
 * on the finger; the trail uses DROP_TRAIL and is what creates the stretch.
 */
export const DROP_TRACK = { damping: 180, stiffness: 9000, mass: 1 };

/** Longest drag or glide, in tab slots. Past this the trailing edge is pulled in. About one tab, so the drop never covers its neighbours' icons. */
export const DROP_STRETCH_MAX = 1.1;

/** Pressed size of the drop itself. The bar behind it does not scale. Height stays put while a drag stretches. */
export const DROP_HOLD_SCALE = 1.15;

/**
 * Uniform scale while the pill is dragged or gliding. It springs back to 1
 * once the pill is resting on a tab. 1.1–1.15, like the glass lifting.
 */
export const DROP_LIFT = 1.12;

/** Scale spring. ζ ≈ 0.62, so the lift eases in and settles without stepping. */
export const DROP_LIFT_SPRING = { damping: 28, stiffness: 700, mass: 1 };
export const DROP_LENS_SCALE = LENS_SCALE;

/** Magnification of the tab row sampled under the lens. */
export const DROP_MAGNIFY = 1.25;

export const IOR_R = 0.64;
export const IOR_G = 0.66;
export const IOR_B = 0.68;

export const DROP_MAX_ELEMENTS = 4;
export const DROP_ELEM_STRIDE = 6;

/**
 * A drag owns the touch until a moment after it ends.
 * The click on the tab where the finger went down must not pull the pill back,
 * including when the drag itself lasts longer than a short timer.
 */
let dragOwnsPress = false;

export function suppressTabPress(): void {
  dragOwnsPress = true;
}

export function releaseTabPress(): void {
  setTimeout(() => {
    dragOwnsPress = false;
  }, 350);
}

export function tabPressSuppressed(): boolean {
  return dragOwnsPress;
}

/** The drop is never narrower than this, so a label such as "League" sits inside it on a six-tab bar. */
export const DROP_MIN_PILL = 68;
/** ...but it never covers more than this share of one tab, so the neighbours stay readable. */
export const DROP_MAX_SLOT_SHARE = 1.1;
/** Label width inside the lens, as a share of the tab: scaled by the loupe it still lands inside the pill. */
export const DROP_LENS_LABEL = 0.82;

/** The pill the finger sees at rest. */
export function dropPillWidth(slot: number): number {
  "worklet";
  return Math.max(slot * DROP_REST_RATIO, Math.min(DROP_MIN_PILL, slot * DROP_MAX_SLOT_SHARE));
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
 * Magnification of the sharp row inside the pill. Reduce Motion keeps it at 1.
 */
export function dropLensScale(active: boolean, reduceMotion: boolean): number {
  if (reduceMotion || !active) return 1;
  return LENS_SCALE;
}

/**
 * Keep the leading edge where it is and pull the trailing edge in
 * so the span stays within maxWidth.
 */
export function dropClampTrailing(lead: number, trail: number, maxWidth: number): number {
  "worklet";
  if (!(maxWidth > 0)) return trail;
  if (trail <= lead) return Math.max(trail, lead - maxWidth);
  return Math.min(trail, lead + maxWidth);
}

/**
 * Extra pill width from finger speed, in px. Zero until the finger is actually
 * moving, then one extra slot by about 940 px/s. Never more than one slot,
 * so the pill stays within DROP_STRETCH_MAX.
 */
export function dropStretchExtra(speed: number, slot: number): number {
  "worklet";
  if (!(slot > 0)) return 0;
  const v = Math.abs(speed);
  if (v <= 40) return 0;
  return Math.min(slot, ((v - 40) / 900) * slot);
}

/**
 * Drag edges. The leading edge is the finger plus or minus half the rest width,
 * written directly so it tracks 1:1. `extra` is added behind the finger.
 */
export function dropDragEdges(finger: number, rest: number, extra: number, dir: number): { min: number; max: number } {
  "worklet";
  const half = rest / 2;
  const width = rest + Math.max(0, extra);
  if (dir >= 0) {
    const max = finger + half;
    return { max, min: max - width };
  }
  const min = finger - half;
  return { min, max: min + width };
}

/**
 * Pill edges while dragging. `center` is the finger. `bias` shifts the stretch
 * behind the motion and is itself eased, so reversing direction does not swap
 * the edges in one frame. Positive bias stretches toward the left.
 */
export function dropDragBox(center: number, width: number, bias: number): { min: number; max: number } {
  "worklet";
  const min = center - width / 2 - bias;
  return { min, max: min + width };
}

/**
 * Unscaled label width, as a fraction of the slot, so a LENS_SCALE loupe
 * still lands inside the rest pill (clear of the corner radius).
 */
export function dropLabelSlotFraction(): number {
  // Wide enough that "Alphabet" at 9px fits before the loupe, and still lands inside the pill after it.
  return Math.min(0.8, (DROP_REST_RATIO / LENS_SCALE) * 0.96);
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

/**
 * Stretch along the motion and squash across it. Velocity is in px/s.
 * 1× at rest, about 1.3× near 840 px/s, capped at 1.5×.
 */
export function dropDeform(restAlong: number, restCross: number, velocity: number): { along: number; cross: number } {
  "worklet";
  const stretch = Math.min(0.5, Math.abs(velocity) / 2800);
  const along = restAlong * (1 + stretch);
  const cross = restCross * Math.max(0.88, 1 - stretch * 0.24);
  return { along, cross };
}

/** Extra length grows in the direction of travel. Zero at rest, so the pill center stays put. */
export function dropLead(extra: number, velocity: number): number {
  "worklet";
  if (!(extra > 0) || Math.abs(velocity) < 30) return 0;
  return (velocity > 0 ? 1 : -1) * extra * 0.45;
}

/** True when the pill covers this tab, so the in-place icon must hide (no double image). */
export function dropCoversSlot(pos: number, center: number, slotWidth: number): boolean {
  "worklet";
  if (!(slotWidth > 0) || typeof center !== "number") return false;
  return Math.abs(pos - center) <= slotWidth * 0.5 + 0.5;
}

/** Glyph drawn in the pill, or -1 until every tab center has been measured. */
export function dropFaceSlot(pos: number, centers: number[], count: number): number {
  "worklet";
  if (count <= 0) return -1;
  for (let i = 0; i < count; i++) {
    if (typeof centers[i] !== "number") return -1;
  }
  return dropNearestCenter(pos, centers);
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

/**
 * What one bar draws of the shared drop: the moving edges if the bar is on screen, being opened or just left,
 * otherwise a resting drop on its own tab (constant, so a hidden bar costs no layout while the drop moves).
 */
export function dropView(own: number, shown: number, target: number, prev: number, centers: number[], rest: number, min: number, max: number, lift: number): { min: number; max: number; lift: number } {
  "worklet";
  const c = centers[own];
  // `shown < 0`: no bar has reported yet (first frame after launch), so nothing is known to be hidden.
  if (shown < 0 || own === shown || own === target || own === prev || typeof c !== "number" || !(rest > 0)) return { min, max, lift };
  return { min: c - rest / 2, max: c + rest / 2, lift: 1 };
}
