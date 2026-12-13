/** Debounced hook for progress sync. The job is bound by the app; tests can leave it unset. */

type Job = () => Promise<void>;

const DEBOUNCE_MS = 800;

let job: Job | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let held = 0;
let chain: Promise<void> = Promise.resolve();

export function bindSync(next: Job): void {
  job = next;
}

/** Local writes inside `fn` do not schedule another sync (used while applying a pull). */
export async function withoutSync<T>(fn: () => Promise<T>): Promise<T> {
  held += 1;
  try {
    return await fn();
  } finally {
    held -= 1;
  }
}

function runJob(): Promise<void> {
  const current = job;
  if (!current || held) return Promise.resolve();
  chain = chain.then(() => current()).catch(() => undefined);
  return chain;
}

/** Schedule a push/pull after a burst of local writes. */
export function noteLocalWrite(): void {
  if (held || !job) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runJob();
  }, DEBOUNCE_MS);
}

/** Run now: app launch, foreground, and background. */
export function flushSync(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  return runJob();
}
