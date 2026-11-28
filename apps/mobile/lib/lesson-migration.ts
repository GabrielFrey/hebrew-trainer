/** Copy a passed lesson's accuracy onto the new slugs that contain only items from that lesson. */
export function applyLessonMigration(
  done: Record<string, number>,
  map: Record<string, string[]>,
  pass = 0.8,
): { done: Record<string, number>; changed: boolean } {
  const out = { ...done };
  let changed = false;
  for (const [slug, children] of Object.entries(map)) {
    const score = out[slug];
    if (score == null || score + 1e-9 < pass) continue;
    for (const child of children) {
      if (child === slug || out[child] != null) continue;
      out[child] = score;
      changed = true;
    }
  }
  return { done: out, changed };
}
