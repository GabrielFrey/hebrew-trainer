import { BlurView } from "expo-blur";
import { GlassView } from "expo-glass-effect";
import * as Haptics from "expo-haptics";
import { Children, type ComponentRef, type ReactNode, useEffect, useRef, useState } from "react";
import { PixelRatio, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { TabDropGlass } from "@/components/TabDropGlass";
import { useA11y } from "@/lib/a11y";
import { glassBackend } from "@/lib/glass";
import {
  DROP_BULGE,
  DROP_LEAD,
  DROP_REST_RATIO,
  DROP_TRAIL,
  commitTabPress,
  dropDeform,
  dropNearestCenter,
  pressGlass,
} from "@/lib/tab-drop";
import { usePalette, useScheme } from "@/lib/theme";

/**
 * Selection drop for the phone tab bar and the Duo landscape rail.
 * Icons and labels stay in layout. Only this drop moves.
 * A damped spring (stiffness 280, damping 24) carries it to the next tab.
 * Press-and-hold scales the drop to 1.15 and deepens the glass. Drag follows the finger.
 * Release snaps to the nearest tab and compresses, then springs back.
 * iOS 26 draws the lens with a Skia SDF shader. Web magnifies a copy of the row.
 * Reduce Motion slides with no wobble, no lens, and no haptic.
 */
export function TabDrop({
  index,
  count,
  reduceMotion,
  onCommit,
  onPaint,
  selectRef,
  stamp = "",
  mirror,
  axis = "horizontal",
  children,
}: {
  index: number;
  count: number;
  reduceMotion: boolean;
  onCommit: (index: number) => void;
  /** -1 greys every icon while the drop is in flight. A settled index paints that tab. */
  onPaint?: (index: number) => void;
  /** Keyboard, screen reader, and taps. A tap commits navigation immediately, then the drop animates. */
  selectRef?: { current: (index: number) => void };
  /** Changes when theme, language, or icon color changes, so the lens retakes its snapshot. */
  stamp?: string;
  /** Second copy of the row. Web magnifies it inside the drop. Native snapshots the live row. */
  mirror?: ReactNode;
  axis?: "horizontal" | "vertical";
  children: ReactNode;
}) {
  const vertical = axis === "vertical";
  const [bar, setBar] = useState({ width: 0, height: 0 });
  const rowRef = useRef<ComponentRef<typeof View> | null>(null);
  const placed = useRef(false);
  const committed = useRef(index);
  const pos = useSharedValue(0);
  const vel = useSharedValue(0);
  const prev = useSharedValue(0);
  const press = useSharedValue(0);
  const stretch = useSharedValue(1);
  const phase = useSharedValue(0);
  const moved = useSharedValue(0);
  const origin = useSharedValue(0);
  const centers = useSharedValue<number[]>([]);
  const barW = useSharedValue(0);
  const barH = useSharedValue(0);
  const alongRest = useSharedValue(0);
  const crossSize = useSharedValue(0);
  const indexSV = useSharedValue(index);
  const still = useSharedValue(reduceMotion);

  useEffect(() => {
    still.value = reduceMotion;
    indexSV.value = index;
    committed.current = index;
    if (reduceMotion) {
      press.value = 0;
      stretch.value = 1;
      vel.value = 0;
    }
  }, [index, indexSV, press, reduceMotion, still, stretch, vel]);

  const animateTo = (target: number, fromDrag: boolean) => {
    const dest = centers.value[target];
    if (dest == null) return;
    phase.value = 2;
    if (reduceMotion) {
      pos.value = dest;
      stretch.value = 1;
      vel.value = 0;
      phase.value = 0;
      return;
    }
    if (fromDrag) {
      stretch.value = withSequence(withTiming(0.86, { duration: 90 }), withSpring(1, DROP_TRAIL));
    }
    pos.value = withSpring(dest, DROP_LEAD, (finished) => {
      if (!finished) return;
      phase.value = 0;
      vel.value = 0;
    });
  };

  /** Navigate first. The spring is only the indicator, and it never gates the route change. */
  const pressTab = (target: number) => {
    const next = commitTabPress(target, count, false);
    if (next == null) return;
    onPaint?.(next);
    if (committed.current !== next) {
      committed.current = next;
      if (!reduceMotion) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      onCommit(next);
    }
    animateTo(next, false);
  };
  const pressRef = useRef(pressTab);
  pressRef.current = pressTab;
  const pressFromGesture = (target: number) => pressRef.current(target);
  if (selectRef) selectRef.current = (next: number) => pressRef.current(next);

  useFrameCallback((frame) => {
    if (still.value || phase.value === 1) {
      prev.value = pos.value;
      return;
    }
    const dt = Math.max(0.001, Math.min(0.05, (frame.timeSincePreviousFrame ?? 16) / 1000));
    const next = (pos.value - prev.value) / dt;
    prev.value = pos.value;
    vel.value = Math.abs(next) < 30 ? 0 : next;
  });

  useEffect(() => {
    const dest = centers.value[index];
    if (dest == null || index < 0) return;
    if (phase.value === 1) return;
    if (!placed.current) return;
    if (Math.abs(pos.value - dest) < 0.5) return;
    if (reduceMotion) {
      pos.value = dest;
      return;
    }
    phase.value = 2;
    pos.value = withSpring(dest, DROP_LEAD, (finished) => {
      if (!finished) return;
      phase.value = 0;
      vel.value = 0;
    });
  }, [bar.height, bar.width, index, phase, pos, reduceMotion, vel]);

  const remember = (slot: number, center: number) => {
    const next = centers.value.slice();
    next[slot] = center;
    centers.value = next;
    if (index < 0 || next[index] == null) return;
    if (!next.slice(0, count).every((n) => typeof n === "number")) return;
    if (!placed.current) {
      placed.current = true;
      pos.value = next[index];
      prev.value = next[index];
      return;
    }
    if (phase.value === 0 && slot === index && Math.abs(pos.value - next[index]) > 0.5) {
      pos.value = next[index];
      prev.value = next[index];
    }
  };

  const releasePress = () => {
    "worklet";
    press.value = withTiming(0, { duration: 180 });
  };

  const pan = Gesture.Pan()
    .enabled(!reduceMotion && index >= 0)
    .activeOffsetX(vertical ? [-18, 18] : [-12, 12])
    .activeOffsetY(vertical ? [-12, 12] : [-18, 18])
    .failOffsetX(vertical ? [-14, 14] : [-10000, 10000])
    .failOffsetY(vertical ? [-10000, 10000] : [-14, 14])
    .onTouchesDown(() => {
      if (still.value) return;
      press.value = withTiming(1, { duration: 140 });
    })
    .onTouchesUp(releasePress)
    .onTouchesCancelled(releasePress)
    .onBegin(() => {
      if (still.value) return;
      origin.value = pos.value;
      moved.value = 0;
    })
    .onUpdate((event) => {
      if (still.value) return;
      const travel = vertical ? event.translationY : event.translationX;
      const speed = vertical ? event.velocityY : event.velocityX;
      if (Math.abs(travel) <= 8) return;
      moved.value = 1;
      phase.value = 1;
      let next = origin.value + travel;
      let lo = next;
      let hi = next;
      const list = centers.value;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (typeof c !== "number") continue;
        lo = Math.min(lo, c);
        hi = Math.max(hi, c);
      }
      pos.value = Math.max(lo, Math.min(hi, next));
      vel.value = speed;
    })
    .onEnd((event) => {
      releasePress();
      if (still.value || centers.value.length < count) return;
      const travel = vertical ? event.translationY : event.translationX;
      const at = origin.value + travel;
      const next = dropNearestCenter(at, centers.value);
      runOnJS(pressFromGesture)(next);
    });

  const dropStyle = useAnimatedStyle(() => {
    const rest = alongRest.value;
    const thick = crossSize.value * DROP_BULGE;
    const g = pressGlass(press.value);
    const deform = dropDeform(rest, thick, vel.value);
    const alongScale = rest > 0 ? (deform.along / rest) * g.scale * stretch.value : 1;
    const crossScale = thick > 0 ? (deform.cross / thick) * g.scale : 1;
    if (vertical) {
      return {
        height: rest,
        width: thick,
        top: pos.value - rest / 2,
        left: (crossSize.value - thick) / 2,
        transform: [{ scaleX: crossScale }, { scaleY: alongScale }],
      };
    }
    return {
      width: rest,
      height: thick,
      left: pos.value - rest / 2,
      top: (crossSize.value - thick) / 2,
      transform: [{ scaleX: alongScale }, { scaleY: crossScale }],
    };
  });

  const glassProps = {
    rowRef,
    pos,
    vel,
    press,
    stretch,
    alongRest,
    crossSize,
    vertical,
    barWidth: bar.width,
    barHeight: bar.height,
    pixelRatio: PixelRatio.get(),
    stamp,
    mirror,
  };

  return (
    <View style={{ paddingHorizontal: 2, paddingVertical: 2, minHeight: vertical ? 280 : undefined }}>
      <View
        accessibilityRole="tablist"
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          const along = vertical ? height : width;
          barW.value = width;
          barH.value = height;
          crossSize.value = vertical ? width : height;
          alongRest.value = count > 0 ? (along / count) * DROP_REST_RATIO : 0;
          setBar({ width: Math.round(width), height: Math.round(height) });
        }}
        style={{ flex: 1 }}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {bar.width > 0 && index >= 0 ? (
            <Animated.View
              testID="tab-drop"
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              style={[
                {
                  position: "absolute",
                  borderRadius: 999,
                  overflow: "hidden",
                  shadowColor: "#000",
                  shadowOpacity: 0.18,
                  shadowRadius: 6,
                  shadowOffset: { width: 0, height: 3 },
                  elevation: 4,
                },
                dropStyle,
              ]}
            >
              <View pointerEvents="none" style={{ flex: 1, borderRadius: 999, overflow: "hidden" }}>
                <DropGlass />
                {!reduceMotion ? <TabDropGlass variant="inline" {...glassProps} /> : null}
                <View pointerEvents="none" style={styles.frost} />
                <View pointerEvents="none" style={styles.rim} />
              </View>
            </Animated.View>
          ) : null}
          {!reduceMotion ? <TabDropGlass variant="overlay" {...glassProps} /> : null}
        </View>
        <GestureDetector gesture={pan}>
          <View ref={rowRef} collapsable={false} style={{ flex: 1, zIndex: 1, flexDirection: vertical ? "column" : "row" }}>
            {Children.map(children, (child, slot) => (
              <View
                key={slot}
                style={{ flex: 1 }}
                onLayout={(event) => {
                  const box = event.nativeEvent.layout;
                  remember(slot, vertical ? box.y + box.height / 2 : box.x + box.width / 2);
                }}
              >
                {child}
              </View>
            ))}
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

function DropGlass() {
  const palette = usePalette();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  const liquid = !reduceTransparency && !increaseContrast && glassBackend() === "liquid";
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {reduceTransparency ? null : (
        <BlurView pointerEvents="none" intensity={55} tint={scheme === "dark" ? "dark" : "light"} style={StyleSheet.absoluteFill} />
      )}
      {liquid ? (
        <GlassView pointerEvents="none" style={StyleSheet.absoluteFill} glassEffectStyle="clear" isInteractive={false} colorScheme={scheme} />
      ) : (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: palette.sandDeep, borderColor: palette.indigo, borderWidth: 1.5, borderRadius: 999, opacity: 0.92 }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frost: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(255,255,255,0.16)" },
  rim: {
    position: "absolute",
    top: 1,
    left: 10,
    right: 10,
    height: 1,
    borderRadius: 1,
    backgroundColor: "rgba(255,255,255,0.9)",
  },
});
