import { useSyncExternalStore } from "react";
import { makeMutable } from "react-native-reanimated";
import { flag } from "./flags";

/**
 * Hidden performance meter: switched on by tapping the version line in Profile three times. Only in a
 * development build or a build made with EXPO_PUBLIC_FLAGS=debugFpsMeter; tester and store builds never show it.
 */
export function fpsMeterAllowed(): boolean {
  return (typeof __DEV__ !== "undefined" && __DEV__) || flag("debugFpsMeter");
}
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
  if (!fpsMeterAllowed()) return false;
  visible = !visible;
  reading = { ui: 0, js: 0, worstMs: 0, jsWorstMs: 0, hitches: 0, switchMs: 0 };
  perTab = {};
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
  return useSyncExternalStore(subscribe, () => visible && fpsMeterAllowed(), () => false);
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
 * Fixed at 3: the raised solid bar and drop, no native glass. Not user-switchable.
 */
let simpleLevel = 3;
const simpleListeners = new Set<() => void>();
export function initSimpleDrop(on: boolean): void {
  void on;
}
export function useSimpleDrop(): number {
  return useSyncExternalStore(
    (l) => {
      simpleListeners.add(l);
      return () => simpleListeners.delete(l);
    },
    () => simpleLevel,
    () => 3,
  );
}

/**
 * Per-tab switch cost. A tap opens an 800 ms window; the UI-thread and JS-thread frames inside it are charged to
 * the destination tab. The meter shows the worst frame and the slow frames per tab, so the heavy tab is named.
 */
export type TabCost = { n: number; ui: number; js: number; slow: number };
export const SWITCH_WINDOW_MS = 800;
/** 1 while a switch window is open; read by the UI-thread frame callback. */
export const switchOpen = makeMutable(0);
let perTab: Record<string, TabCost> = {};
let switchTab = "";
let switchStart = 0;
let switchJsWorst = 0;

export function openSwitchWindow(tab: string): void {
  if (!visible) return;
  switchTab = tab;
  switchStart = globalThis.performance?.now?.() ?? Date.now();
  switchJsWorst = 0;
  switchOpen.value = 1;
}

/** JS-thread frame inside an open window. */
export function noteJsFrame(now: number, dt: number): void {
  if (switchStart && now - switchStart <= SWITCH_WINDOW_MS && dt > switchJsWorst) switchJsWorst = dt;
}

/** Called from the UI thread when the window closes. */
export function closeSwitchWindow(uiWorst: number, slow: number): void {
  if (!switchTab) return;
  const prev = perTab[switchTab] ?? { n: 0, ui: 0, js: 0, slow: 0 };
  perTab = { ...perTab, [switchTab]: { n: prev.n + 1, ui: Math.max(prev.ui, Math.round(uiWorst)), js: Math.max(prev.js, Math.round(switchJsWorst)), slow: prev.slow + slow } };
  if (__DEV__) console.log(`[switch-cost] ${switchTab} ui=${Math.round(uiWorst)} js=${Math.round(switchJsWorst)} slow=${slow}`);
  switchTab = "";
  switchStart = 0;
  emit();
}

export function useTabCosts(): Record<string, TabCost> {
  return useSyncExternalStore(subscribe, () => perTab, () => perTab);
}
