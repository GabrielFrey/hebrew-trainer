import { openSwitchWindow, setSwitchMs } from "./fps-store";

let tapAt = 0;

/** Call from the tab press, before navigation. One log per tap, never per frame. */
export function markTabTap(href: string): void {
  tapAt = globalThis.performance?.now?.() ?? Date.now();
  openSwitchWindow(href.replace(/^\//, "") || "learn");
  if (__DEV__) console.log(`[tab-switch] tap ${href}`);
}

/** Call when the destination screen is focused. Logs the tap-to-visible gap once. */
export function markTabVisible(name: string): void {
  if (!tapAt) return;
  const start = tapAt;
  tapAt = 0;
  // Measured at the next frame, after the committed screen has been drawn, not when its effect runs.
  const done = () => {
    const dt = (globalThis.performance?.now?.() ?? Date.now()) - start;
    setSwitchMs(dt);
    if (__DEV__) console.log(`[tab-switch] ${name} visible ${dt.toFixed(1)}ms`);
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(done);
  else done();
}

/**
 * Run after the first paint. The route itself does not wait on this.
 * InteractionManager left React Native, so this is a timer the caller can cancel.
 */
export function afterDrop(work: () => void): { cancel: () => void } {
  let dead = false;
  const id = setTimeout(() => {
    if (!dead) work();
  }, 320);
  return {
    cancel: () => {
      dead = true;
      clearTimeout(id);
    },
  };
}
