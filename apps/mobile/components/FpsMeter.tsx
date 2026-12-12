import { useEffect } from "react";
import { Text, View } from "react-native";
import { runOnJS, useFrameCallback, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addHitches, bumpWorst, closeSwitchWindow, frameStats, noteJsFrame, setFpsReading, SWITCH_WINDOW_MS, switchOpen, useFpsReading, useFpsVisible, useSimpleDrop, useTabCosts } from "@/lib/fps-store";

/** Counts UI-thread frames (a Reanimated frame callback) and publishes them twice a second. */
function UiCounter() {
  const frames = useSharedValue(0);
  const elapsed = useSharedValue(0);
  const worst = useSharedValue(0);
  const slow = useSharedValue(0);
  const swElapsed = useSharedValue(0);
  const swWorst = useSharedValue(0);
  const swSlow = useSharedValue(0);
  const publish = (fps: number, worstMs: number, hitches: number) => {
    setFpsReading({ ui: fps });
    bumpWorst(worstMs, 0);
    addHitches(hitches);
  };
  useFrameCallback((info) => {
    const dt = info.timeSincePreviousFrame ?? 0;
    // Over a second is the app being suspended (background, lock), not a frame.
    if (dt <= 0 || dt > 1000) return;
    frames.value += 1;
    elapsed.value += dt;
    if (dt > worst.value) worst.value = dt;
    if (dt > 25) slow.value += 1;
    if (switchOpen.value === 1) {
      swElapsed.value += dt;
      if (dt > swWorst.value) swWorst.value = dt;
      if (dt > 25) swSlow.value += 1;
      if (swElapsed.value >= SWITCH_WINDOW_MS) {
        runOnJS(closeSwitchWindow)(swWorst.value, swSlow.value);
        switchOpen.value = 0;
        swElapsed.value = 0;
        swWorst.value = 0;
        swSlow.value = 0;
      }
    }
    if (elapsed.value >= 500) {
      runOnJS(publish)(Math.round((frames.value * 1000) / elapsed.value), Math.round(worst.value), slow.value);
      frames.value = 0;
      elapsed.value = 0;
      worst.value = 0;
      slow.value = 0;
    }
  });
  return null;
}

/** Counts JS-thread frames with requestAnimationFrame: a busy JS thread shows up here first. */
function JsCounter() {
  useEffect(() => {
    let raf = 0;
    let last = 0;
    let window: number[] = [];
    let windowStart = 0;
    const tick = (now: number) => {
      if (last && now - last <= 1000) {
        window.push(now - last);
        noteJsFrame(now, now - last);
        bumpWorst(0, Math.round(now - last));
      }
      last = now;
      if (!windowStart) windowStart = now;
      if (now - windowStart >= 500) {
        setFpsReading({ js: frameStats(window).fps });
        window = [];
        windowStart = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return null;
}

/** Overlay for build testing. Hidden until the version line in Profile is tapped three times. */
export function FpsMeter() {
  const visible = useFpsVisible();
  const reading = useFpsReading();
  const insets = useSafeAreaInsets();
  const simple = useSimpleDrop();
  const costs = useTabCosts();
  if (!visible) return null;
  // Per destination tab: worst UI/JS frame in the 800 ms after the tap, and slow frames per switch.
  const short: Record<string, string> = { learn: "Lrn", practice: "Prc", alphabet: "Abc", verbs: "Vrb", profile: "Prf", leagues: "Lea", review: "Rev" };
  const perTab = Object.entries(costs)
    .map(([k, c]) => `${short[k] ?? k} ${c.ui}/${c.js} s${(c.slow / Math.max(1, c.n)).toFixed(1)}`)
    .join("  ");
  const bad = reading.worstMs > 25 || reading.jsWorstMs > 50 || reading.hitches > 0;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: insets.top - 6, alignSelf: "center", zIndex: 9999, backgroundColor: "rgba(0,0,0,0.72)", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
      <UiCounter />
      <JsCounter />
      <Text style={{ color: bad ? "#FFB4A8" : "#B8F5C8", fontSize: 12, fontVariant: ["tabular-nums"] }}>
        {`UI ${reading.ui}  JS ${reading.js}  worst UI ${reading.worstMs} JS ${reading.jsWorstMs}ms  slow ${reading.hitches}  sw ${reading.switchMs}ms${simple ? `  drop S${simple}` : ""}`}
      </Text>
      {perTab ? <Text style={{ color: "#E8ECF4", fontSize: 11, fontVariant: ["tabular-nums"] }}>{perTab}</Text> : null}
    </View>
  );
}
