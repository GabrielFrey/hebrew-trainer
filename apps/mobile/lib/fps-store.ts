import { useSyncExternalStore } from "react";

/** Hidden performance meter: switched on by tapping the version line in Profile three times. */
export type FpsReading = { ui: number; js: number; worstMs: number; jsWorstMs: number; hitches: number; switchMs: number };

let visible = false;
let reading: FpsReading = { ui: 0, js: 0, worstMs: 0, jsWorstMs: 0, hitches: 0, switchMs: 0 };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function toggleFpsMeter(): boolean {
  visible = !visible;
  reading = { ui: 0, js: 0, worstMs: 0, jsWorstMs: 0, hitches: 0, switchMs: 0 };
  emit();
  return visible;
}

export function setFpsReading(next: Partial<FpsReading>): void {
  reading = { ...reading, ...next };
  emit();
}

/** The longest frames seen since the meter was switched on (UI thread, JS thread), in ms. */
export function bumpWorst(uiMs: number, jsMs: number): void {
  if (uiMs > reading.worstMs || jsMs > reading.jsWorstMs) setFpsReading({ worstMs: Math.max(reading.worstMs, uiMs), jsWorstMs: Math.max(reading.jsWorstMs, jsMs) });
}

/** Adds slow frames to the running total (the overlay shows frames slower than 25 ms since it was switched on). */
export function addHitches(n: number): void {
  if (n > 0) setFpsReading({ hitches: reading.hitches + n });
}

export function useFpsVisible(): boolean {
  return useSyncExternalStore(subscribe, () => visible, () => false);
}

export function useFpsReading(): FpsReading {
  return useSyncExternalStore(subscribe, () => reading, () => reading);
}

/** Frame stats from a window of frame durations (ms): average fps, longest frame, frames slower than ~1.5 refreshes at 60 Hz. */
export function frameStats(durations: number[]): { fps: number; worstMs: number; hitches: number } {
  if (!durations.length) return { fps: 0, worstMs: 0, hitches: 0 };
  const total = durations.reduce((a, b) => a + b, 0);
  return {
    fps: total > 0 ? Math.round((durations.length * 1000) / total) : 0,
    worstMs: Math.round(Math.max(...durations)),
    hitches: durations.filter((d) => d > 25).length,
  };
}

/** Tap-to-visible time of the last tab switch, shown on the meter. */
export function setSwitchMs(ms: number): void {
  if (visible) setFpsReading({ switchMs: Math.round(ms) });
}

/**
 * A/B switch for the tab drop. 0 = full drop, 1 = no native glass layer, 2 = also no magnifier copy or rim.
 * Starts from the debugSimpleDrop flag; long-press the version line in Profile to cycle it.
 */
let simpleLevel = 0;
const simpleListeners = new Set<() => void>();
export function initSimpleDrop(on: boolean): void {
  if (on && simpleLevel === 0) simpleLevel = 1;
}
export function cycleSimpleDrop(): number {
  simpleLevel = (simpleLevel + 1) % 4;
  simpleListeners.forEach((l) => l());
  emit();
  return simpleLevel;
}
export function useSimpleDrop(): number {
  return useSyncExternalStore(
    (l) => {
      simpleListeners.add(l);
      return () => simpleListeners.delete(l);
    },
    () => simpleLevel,
    () => 0,
  );
}
