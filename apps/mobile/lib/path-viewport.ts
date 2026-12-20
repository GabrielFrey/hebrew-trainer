/**
 * Tells the path mascots that the Learn screen scrolled, so each can check whether it is on screen.
 * At most one check every 200 ms while scrolling, plus one when the scroll stops: mascots off screen
 * hold still, and a scroll never re-renders the path.
 */
type Listener = () => void;

const listeners = new Set<Listener>();
let last = 0;
let tail: ReturnType<typeof setTimeout> | null = null;

function notify() {
  last = Date.now();
  for (const listener of listeners) listener();
}

export function pathScrolled(): void {
  if (Date.now() - last >= 200) notify();
  if (tail) clearTimeout(tail);
  tail = setTimeout(notify, 150);
}

export function onPathScroll(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A mascot moves only while some of it is on screen. */
export function inView(top: number, height: number, screen: number): boolean {
  return height > 0 && top + height > 0 && top < screen;
}
