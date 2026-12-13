/**
 * A second demo login must not replace a session that already has a learner.
 * Launch and onboarding both call this so a relaunch cannot wipe finished lessons.
 */
export function keptSession<T extends { user?: unknown }>(existing: T | null, created: T): T {
  if (existing?.user) return existing;
  return created;
}
