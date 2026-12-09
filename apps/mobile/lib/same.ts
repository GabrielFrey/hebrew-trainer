/**
 * True when two API payloads carry the same data. Tab screens stay mounted and refresh on every visit;
 * keeping the old object when nothing changed lets React skip re-rendering the whole screen.
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
