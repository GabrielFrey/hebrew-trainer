/**
 * Says when the first real screen (the lesson path, or onboarding) is on screen under the launch splash,
 * so the splash can leave as soon as there is something to show instead of after a fixed time.
 */
let ready = false;
const waiting = new Set<() => void>();

export function markFirstScreen(): void {
  if (ready) return;
  ready = true;
  for (const run of waiting) run();
  waiting.clear();
}

/** Runs once: when the first screen is ready (at once if it already is), or after `limit` ms at the latest. */
export function whenFirstScreen(run: () => void, limit: number): () => void {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    waiting.delete(once);
    run();
  };
  const timer = setTimeout(once, ready ? 0 : limit);
  if (!ready) waiting.add(once);
  return () => {
    done = true;
    clearTimeout(timer);
    waiting.delete(once);
  };
}
