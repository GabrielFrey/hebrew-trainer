/** Pure geometry for the tab-bar drop. No Reanimated import, so node:test can run it. */

/** The resting pill nearly fills its tab, like the iOS 26 tab bar. */
export const DROP_REST_RATIO = 0.94;

/** Leading edge: quicker, so the blob stretches toward the target. */
export const DROP_LEAD = { damping: 16, stiffness: 220, mass: 0.6 };
/** Trailing edge: slower, so the blob settles back into a drop. */
export const DROP_TRAIL = { damping: 20, stiffness: 140, mass: 0.9 };

export function dropRestWidth(tabWidth: number): number {
  return tabWidth * DROP_REST_RATIO;
}

export function dropEdges(index: number, tabWidth: number, inset = 0): { left: number; right: number } {
  const rest = dropRestWidth(tabWidth);
  const left = inset + index * tabWidth + (tabWidth - rest) / 2;
  return { left, right: left + rest };
}

/**
 * Pressed or dragged size of the drop. It grows past the bar, then springs back to 1.
 * Reduce Motion keeps the drop at rest.
 */
export const DROP_LENS_SCALE = 1.3;

export function dropLensScale(active: boolean, reduceMotion: boolean): number {
  if (reduceMotion || !active) return 1;
  return DROP_LENS_SCALE;
}

/** The capsule shortens a little while it is stretched, then returns to 1 at rest. */
export function dropScaleY(width: number, rest: number): number {
  if (rest <= 0) return 1;
  const extra = Math.max(0, width - rest);
  return Math.max(0.82, 1 - (extra / rest) * 0.18);
}

export function dropNearestIndex(center: number, tabWidth: number, count: number, inset = 0): number {
  if (tabWidth <= 0 || count <= 0) return 0;
  const raw = Math.round((center - inset - tabWidth / 2) / tabWidth);
  return Math.max(0, Math.min(count - 1, raw));
}
