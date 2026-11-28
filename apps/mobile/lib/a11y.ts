import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

function webMatch(query: string): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined" || !window.matchMedia) return false;
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

function watchWeb(query: string, set: (value: boolean) => void): () => void {
  if (Platform.OS !== "web" || typeof window === "undefined" || !window.matchMedia) return () => undefined;
  const mq = window.matchMedia(query);
  const onChange = (event: MediaQueryListEvent) => set(event.matches);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

type Flag = (value: boolean) => void;

function subscribeNative(event: string, set: Flag): { remove: () => void } | null {
  const info = AccessibilityInfo as typeof AccessibilityInfo & {
    addEventListener?: (name: string, listener: Flag) => { remove: () => void };
  };
  if (typeof info.addEventListener !== "function") return null;
  return info.addEventListener(event, set);
}

/**
 * System accessibility flags that change materials and motion.
 * Increase Contrast maps to iOS `isHighTextContrastEnabled` (no public RN name for the
 * Android high-contrast text setting). Missing platform APIs stay false.
 */
export function useA11y() {
  const [reduceTransparency, setReduceTransparency] = useState(() => webMatch("(prefers-reduced-transparency: reduce)"));
  const [reduceMotion, setReduceMotion] = useState(() => webMatch("(prefers-reduced-motion: reduce)"));
  const [increaseContrast, setIncreaseContrast] = useState(
    () => webMatch("(prefers-contrast: more)") || webMatch("(prefers-contrast: high)"),
  );

  useEffect(() => {
    if (Platform.OS === "web") {
      const stop = [
        watchWeb("(prefers-reduced-transparency: reduce)", setReduceTransparency),
        watchWeb("(prefers-reduced-motion: reduce)", setReduceMotion),
        watchWeb("(prefers-contrast: more)", setIncreaseContrast),
      ];
      return () => stop.forEach((fn) => fn());
    }
    let alive = true;
    const info = AccessibilityInfo as typeof AccessibilityInfo & {
      isReduceTransparencyEnabled?: () => Promise<boolean>;
      isHighTextContrastEnabled?: () => Promise<boolean>;
    };
    info.isReduceTransparencyEnabled?.().then((value) => alive && setReduceTransparency(value)).catch(() => undefined);
    AccessibilityInfo.isReduceMotionEnabled().then((value) => alive && setReduceMotion(value)).catch(() => undefined);
    info.isHighTextContrastEnabled?.().then((value) => alive && setIncreaseContrast(value)).catch(() => undefined);
    const subs = [
      subscribeNative("reduceMotionChanged", setReduceMotion),
      subscribeNative("reduceTransparencyChanged", setReduceTransparency),
    ];
    return () => {
      alive = false;
      subs.forEach((sub) => sub?.remove());
    };
  }, []);

  return { reduceTransparency, reduceMotion, increaseContrast };
}
