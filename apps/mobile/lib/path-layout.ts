/**
 * Vertical lesson trail. Label height changes the step, so a wrapped title
 * cannot cover the next node or the line between them.
 */

export const PATH_LINE = 18;
export const PATH_GAP = 36;

/** Height of one band of the trail line, in points: far under the largest layer iOS draws (8192 px at 3x). */
export const LINE_BAND = 1024;

/** Splits a trail of `height` points into bands of at most LINE_BAND points, top to bottom, with no gap. */
export function lineBands(height: number): Array<{ top: number; height: number }> {
  const out: Array<{ top: number; height: number }> = [];
  for (let top = 0; top < height; top += LINE_BAND) out.push({ top, height: Math.min(LINE_BAND, height - top) });
  return out;
}

/** How far above and below the screen the trail is kept drawn, so a normal scroll never meets an empty stretch. */
export const PATH_OVERSCAN = 1536;
/** The drawn stretch moves in steps of this many points, so most scroll events change nothing. */
export const PATH_STEP = 512;

export type PathRange = { from: number; to: number };

/** The stretch of a trail to draw while the screen shows `top`…`top + screen` (in trail coordinates). */
export function drawnRange(top: number, screen: number): PathRange {
  return {
    from: Math.floor((top - PATH_OVERSCAN) / PATH_STEP) * PATH_STEP,
    to: Math.ceil((top + screen + PATH_OVERSCAN) / PATH_STEP) * PATH_STEP,
  };
}

export function inRange(range: PathRange, top: number, height: number): boolean {
  return top + height >= range.from && top <= range.to;
}

export const PATH_FONT = 13;

export type PathLayoutItem = {
  id: string;
  title: string;
  subtitle?: string;
  status?: string;
  current?: boolean;
  gate?: boolean;
  /** Real block height after layout. Used when the font is larger than the estimate. */
  measured?: number;
};

export type PathNodeLayout = {
  id: string;
  x: number;
  y: number;
  r: number;
  top: number;
  height: number;
  labelWidth: number;
  labelTop: number;
  labelHeight: number;
  mascot: number;
};

export type PathLayout = {
  width: number;
  height: number;
  labelWidth: number;
  nodes: PathNodeLayout[];
};

function charWidth(font = PATH_FONT): number {
  return font * 0.62;
}

/** Lines a string needs. The result is the full wrap, never an ellipsis. */
export function wrapLines(text: string, labelWidth: number, font = PATH_FONT): number {
  const per = Math.max(1, Math.floor(Math.max(8, labelWidth - 8) / charWidth(font)));
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  let lines = 1;
  let col = 0;
  for (const word of words) {
    const need = [...word].length;
    if (need > per) {
      if (col > 0) {
        lines += 1;
        col = 0;
      }
      lines += Math.ceil(need / per) - 1;
      const rest = need % per;
      col = rest === 0 ? 0 : rest;
      continue;
    }
    if (col === 0) col = need;
    else if (col + 1 + need <= per) col += 1 + need;
    else {
      lines += 1;
      col = need;
    }
  }
  return Math.max(1, lines);
}

export function labelWidthFor(trailWidth: number): number {
  return Math.round(Math.min(176, Math.max(140, trailWidth * 0.5)));
}

/** `fontScale` is the system text size: a lesson that is not on screen yet must reserve its real height. */
function blockEstimate(item: PathLayoutItem, labelWidth: number, fontScale: number): { mascot: number; r: number; labelHeight: number; height: number } {
  const mascot = item.current ? 48 : 0;
  const r = item.gate ? 38 : 32;
  const titleLines = wrapLines(item.title || " ", labelWidth, PATH_FONT * fontScale);
  const subLines = item.subtitle ? wrapLines(item.subtitle, labelWidth, PATH_FONT * fontScale) : 0;
  const statusLines = item.status ? 1 : 0;
  const labelHeight = Math.ceil((titleLines + subLines + statusLines) * PATH_LINE * fontScale);
  const height = mascot + r * 2 + 8 + labelHeight;
  return { mascot, r, labelHeight, height };
}

export function layoutPath(items: PathLayoutItem[], width: number, rtl = false, fontScale = 1): PathLayout {
  const labelWidth = labelWidthFor(width);
  const amp = Math.max(24, Math.min(88, (width - labelWidth) / 2 - 12));
  const nodes: PathNodeLayout[] = [];
  let cursor = 12;
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const est = blockEstimate(item, labelWidth, fontScale);
    const height = Math.max(est.height, item.measured || 0);
    const side = (index % 2 === 0 ? -1 : 1) * (rtl ? -1 : 1);
    const x = width / 2 + side * amp;
    const top = cursor;
    nodes.push({
      id: item.id,
      x,
      y: top + est.mascot + est.r,
      r: est.r,
      top,
      height,
      labelWidth,
      labelTop: top + est.mascot + est.r * 2 + 8,
      labelHeight: Math.max(PATH_LINE, height - (est.mascot + est.r * 2 + 8)),
      mascot: est.mascot,
    });
    cursor += height + PATH_GAP;
  }
  return { width, height: Math.max(cursor, 12), labelWidth, nodes };
}

function outsideX(x: number, width: number, labelWidth: number): number {
  const half = labelWidth / 2 + 18;
  if (x <= width / 2) return Math.max(2, x - half);
  return Math.min(width - 2, x + half);
}

/**
 * Leave from the outer side of the circle, drop in the gutter beside the
 * label, cross in the gap under the text, and enter the next circle from above.
 */
export function connectorSegments(layout: PathLayout): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = [];
  for (let i = 0; i < layout.nodes.length - 1; i++) out.push(connectorSegment(layout, i));
  return out;
}

/** The line from lesson `i` to the next one. */
function connectorSegment(layout: PathLayout, i: number): Array<[number, number]> {
  const a = layout.nodes[i];
  const b = layout.nodes[i + 1];
  const dir = a.x <= layout.width / 2 ? -1 : 1;
  const x1 = outsideX(a.x, layout.width, layout.labelWidth);
  const labelBottom = a.labelTop + a.labelHeight;
  const by = b.y - b.r;
  const channel = Math.min(by - 6, Math.max(labelBottom + 8, (labelBottom + by) / 2));
  const raw: Array<[number, number]> = [
    [a.x + dir * a.r, a.y],
    [x1, a.y],
    [x1, channel],
    [b.x, channel],
    [b.x, by],
  ];
  const points: Array<[number, number]> = [raw[0]];
  for (let k = 1; k < raw.length - 1; k++) points.push(...fillet(raw[k - 1], raw[k], raw[k + 1], 16).slice(1));
  points.push(raw[raw.length - 1]);
  return points;
}

/** Room for the stroke and its round caps, which reach past the points of the line. */
const LINE_PAD = 4;

/**
 * SVG path of the line inside one band: only the connectors that touch it. Giving every band the line of
 * the whole stage made the drawing work grow with the square of the lessons (seconds on a 500-lesson stage).
 */
export function bandLine(layout: PathLayout, band: { top: number; height: number }): string {
  const out: string[] = [];
  for (let i = 0; i < layout.nodes.length - 1; i++) {
    if (layout.nodes[i + 1].y + LINE_PAD < band.top) continue;
    if (layout.nodes[i].y - LINE_PAD > band.top + band.height) break;
    for (const [k, point] of connectorSegment(layout, i).entries()) out.push(`${k === 0 ? "M" : "L"} ${point[0]} ${point[1]}`);
  }
  return out.join(" ");
}

function fillet(prev: [number, number], corner: [number, number], next: [number, number], radius: number): Array<[number, number]> {
  const vx1 = corner[0] - prev[0];
  const vy1 = corner[1] - prev[1];
  const len1 = Math.hypot(vx1, vy1) || 1;
  const vx2 = next[0] - corner[0];
  const vy2 = next[1] - corner[1];
  const len2 = Math.hypot(vx2, vy2) || 1;
  const r = Math.min(radius, len1 / 2, len2 / 2);
  if (r < 2) return [corner];
  const a: [number, number] = [corner[0] - (vx1 / len1) * r, corner[1] - (vy1 / len1) * r];
  const b: [number, number] = [corner[0] + (vx2 / len2) * r, corner[1] + (vy2 / len2) * r];
  const center: [number, number] = [a[0] + b[0] - corner[0], a[1] + b[1] - corner[1]];
  const start = Math.atan2(a[1] - center[1], a[0] - center[0]);
  let delta = Math.atan2(b[1] - center[1], b[0] - center[0]) - start;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 6; i++) {
    const t = start + (delta * i) / 6;
    pts.push([center[0] + Math.cos(t) * r, center[1] + Math.sin(t) * r]);
  }
  return pts;
}

export type Box = { x: number; y: number; w: number; h: number };

export function boxesOverlap(a: Box, b: Box, pad = 0): boolean {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

export function nodeBox(n: PathNodeLayout): Box {
  return { x: n.x - n.labelWidth / 2, y: n.top, w: n.labelWidth, h: n.height };
}

export function labelBox(n: PathNodeLayout): Box {
  return { x: n.x - n.labelWidth / 2, y: n.labelTop, w: n.labelWidth, h: n.labelHeight };
}

export type MascotMood = "idle" | "happy" | "think" | "streak";

export type PathMascotSlot = {
  /** The lesson the mascot stands beside. */
  id: string;
  /** Centre of the mascot's square, in trail coordinates (already flipped for Hebrew). */
  x: number;
  y: number;
  size: number;
  mood: MascotMood;
  /** Mirror the drawing so Biti faces the lesson it stands beside. */
  faceLeft: boolean;
};

const MASCOT_MOODS: MascotMood[] = ["happy", "think", "idle", "streak"];
export const MASCOT_EVERY = 3;
const MASCOT_MAX = 76;
const MASCOT_MIN = 52;

/** Circle and label of a lesson, the area the mascot must keep clear of. */
export function pathNodeBoxes(node: PathNodeLayout): Box[] {
  return [
    { x: node.x - node.r, y: node.y - node.r - node.mascot, w: node.r * 2, h: node.r * 2 + node.mascot },
    { x: node.x - node.labelWidth / 2, y: node.labelTop, w: node.labelWidth, h: node.labelHeight },
  ];
}

export function mascotBox(slot: PathMascotSlot): Box {
  return { x: slot.x - slot.size / 2, y: slot.y - slot.size / 2, w: slot.size, h: slot.size };
}

/**
 * Decorative Biti mascots on the free side of the trail, about one per `every` lessons (like the
 * characters beside a Duolingo path). A slot is dropped when it would touch a lesson, a label or the
 * line between lessons, so the trail stays readable at any width and font size.
 */
export function mascotSlots(layout: PathLayout, every = MASCOT_EVERY, skip: ReadonlySet<string> = new Set()): PathMascotSlot[] {
  const out: PathMascotSlot[] = [];
  for (let i = every - 1; i < layout.nodes.length; i += every) {
    const node = layout.nodes[i];
    if (skip.has(node.id)) continue;
    const onLeft = node.x < layout.width / 2;
    const edge = onLeft ? node.x + node.labelWidth / 2 : node.x - node.labelWidth / 2;
    const free = onLeft ? layout.width - edge - 8 : edge - 8;
    const size = Math.min(MASCOT_MAX, free - 8);
    if (size < MASCOT_MIN) continue;
    const mirror = layout.width - node.x;
    const lo = onLeft ? edge + 8 + size / 2 : size / 2 + 4;
    const hi = onLeft ? layout.width - size / 2 - 4 : edge - 8 - size / 2;
    const slot: PathMascotSlot = {
      id: node.id,
      x: Math.round(Math.min(hi, Math.max(lo, mirror))),
      y: Math.round(node.y + node.r * 0.25),
      size: Math.round(size),
      mood: MASCOT_MOODS[Math.floor(i / every) % MASCOT_MOODS.length],
      faceLeft: !onLeft,
    };
    const box = mascotBox(slot);
    if (box.y < 0 || box.y + box.h > layout.height) continue;
    // Lessons stand one under another, so only the nearest ones can touch the slot.
    const near = [i - 2, i - 1, i, i + 1, i + 2].filter((k) => k >= 0 && k < layout.nodes.length);
    const blocked = near.flatMap((k) => pathNodeBoxes(layout.nodes[k]));
    const line = near.filter((k) => k < layout.nodes.length - 1).flatMap((k) => connectorSegment(layout, k));
    if (blocked.some((b) => boxesOverlap(box, b, 6))) continue;
    if (line.some(([x, y]) => x > box.x - 8 && x < box.x + box.w + 8 && y > box.y - 8 && y < box.y + box.h + 8)) continue;
    out.push(slot);
  }
  return out;
}
