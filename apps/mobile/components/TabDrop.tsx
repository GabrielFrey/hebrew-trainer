import { GlassView } from "expo-glass-effect";
import * as Haptics from "expo-haptics";
import { Children, type ComponentRef, type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useA11y } from "@/lib/a11y";
import { glassBackend } from "@/lib/glass";
import {
  DROP_BULGE,
  DROP_LEAD,
  DROP_REST_RATIO,
  DROP_TRAIL,
  dropDeform,
  dropNearestCenter,
  pressGlass,
} from "@/lib/tab-drop";
import { usePalette, useScheme } from "@/lib/theme";

/** Tab the drop sat on when the previous screen unmounted, so the next screen's drop flows on from there. */
let lastIndex = -1;
/** How much the drop magnifies the tab under it. */
const LENS = 1.4;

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
  /** Keyboard and screen-reader activation. Pointer taps are owned by the pan gesture. */
  selectRef?: { current: (index: number) => void };
  /** Changes when theme, language, or icon color changes, so the lens retakes its snapshot. */
  stamp?: string;
  /** Second copy of the row. Web magnifies it inside the drop. Native snapshots the live row. */
  mirror?: ReactNode;
  axis?: "horizontal" | "vertical";
  children: ReactNode;
}) {
  const vertical = axis === "vertical";
  const palette = usePalette();
  const [bar, setBar] = useState({ width: 0, height: 0 });
  const rowRef = useRef<ComponentRef<typeof View> | null>(null);
  const placed = useRef(false);
  const startFrom = useRef(lastIndex);
  const owned = useRef(0);
  const committed = useRef(index);
  const finishRef = useRef<(target: number) => void>(() => {});
  const greyRef = useRef<() => void>(() => {});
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
    if (index >= 0) lastIndex = index;
  }, [index]);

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

  finishRef.current = (target: number) => {
    onPaint?.(target);
    if (committed.current === target) return;
    committed.current = target;
    if (!reduceMotion) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    onCommit(target);
  };
  greyRef.current = () => onPaint?.(-1);

  const grey = () => {
    greyRef.current();
  };
  const finish = (target: number) => {
    finishRef.current(target);
  };

  const springTo = (target: number, fromDrag: boolean) => {
    "worklet";
    const dest = centers.value[target];
    if (dest == null) return;
    phase.value = 2;
    runOnJS(grey)();
    if (still.value) {
      pos.value = dest;
      stretch.value = 1;
      vel.value = 0;
      phase.value = 0;
      runOnJS(finish)(target);
      return;
    }
    if (fromDrag) {
      stretch.value = withSequence(withTiming(0.86, { duration: 90 }), withSpring(1, DROP_TRAIL));
    }
    pos.value = withSpring(dest, DROP_LEAD, (finished) => {
      if (!finished) return;
      phase.value = 0;
      vel.value = 0;
      runOnJS(finish)(target);
    });
  };

  if (selectRef) {
    selectRef.current = (next: number) => {
      if (owned.current) return;
      if (reduceMotion) {
        const dest = centers.value[next];
        if (dest != null) pos.value = dest;
        finish(next);
        return;
      }
      runOnUI(springTo)(next, false);
    };
  }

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
    if (phase.value === 1 || phase.value === 2) return;
    if (!placed.current) return;
    if (Math.abs(pos.value - dest) < 0.5) return;
    if (reduceMotion) {
      pos.value = dest;
      return;
    }
    phase.value = 2;
    onPaint?.(-1);
    pos.value = withSpring(dest, DROP_LEAD, (finished) => {
      if (!finished) return;
      phase.value = 0;
      vel.value = 0;
      if (onPaint) runOnJS(onPaint)(index);
    });
  }, [bar.height, bar.width, index, onPaint, phase, pos, reduceMotion, vel]);

  const remember = (slot: number, center: number) => {
    const next = centers.value.slice();
    next[slot] = center;
    centers.value = next;
    if (index < 0 || next[index] == null) return;
    if (!next.slice(0, count).every((n) => typeof n === "number")) return;
    if (!placed.current) {
      placed.current = true;
      const from = startFrom.current;
      const fromPos = from >= 0 && from !== index && from < count ? next[from] : undefined;
      if (typeof fromPos === "number" && !reduceMotion) {
        // Start where the drop was on the previous screen and flow to this tab.
        pos.value = fromPos;
        prev.value = fromPos;
        runOnUI(springTo)(index, false);
        return;
      }
      pos.value = next[index];
      prev.value = next[index];
      return;
    }
    if (phase.value === 0 && slot === index && Math.abs(pos.value - next[index]) > 0.5) {
      pos.value = next[index];
      prev.value = next[index];
    }
  };

  const markOwned = () => {
    owned.current = 1;
    // A gesture that never reports its end must not leave the bar locked.
    setTimeout(() => {
      if (owned.current === 1) owned.current = 0;
    }, 700);
  };
  const clearOwnedLater = () => {
    owned.current = 2;
    setTimeout(() => {
      if (owned.current === 2) owned.current = 0;
    }, 80);
  };

  const pan = Gesture.Pan()
    // Only a real drag takes the touch. A plain tap stays with the tab's own Pressable, so it works even if the
    // gesture or animation layer fails on a device.
    .activeOffsetX(vertical ? [-400, 400] : [-10, 10])
    .activeOffsetY(vertical ? [-10, 10] : [-400, 400])
    .failOffsetY(vertical ? [-400, 400] : [-24, 24])
    .failOffsetX(vertical ? [-24, 24] : [-400, 400])
    .enabled(!reduceMotion && index >= 0)
    .onTouchesDown(() => {
      if (still.value) return;
      press.value = withTiming(1, { duration: 140 });
    })
    .onTouchesUp(() => {
      press.value = withTiming(0, { duration: 180 });
    })
    .onTouchesCancelled(() => {
      press.value = withTiming(0, { duration: 180 });
    })
    .onBegin(() => {
      if (still.value) return;
      origin.value = pos.value;
      moved.value = 0;
    })
    .onStart(() => {
      runOnJS(markOwned)();
    })
    .onUpdate((event) => {
      if (still.value) return;
      const travel = vertical ? event.translationY : event.translationX;
      const speed = vertical ? event.velocityY : event.velocityX;
      const pointer = vertical ? event.y : event.x;
      if (Math.abs(travel) > 8) {
        moved.value = 1;
        phase.value = 1;
      }
      if (moved.value !== 1) return;
      let next = pointer;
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
    .onFinalize((event) => {
      press.value = withTiming(0, { duration: 180 });
      runOnJS(clearOwnedLater)();
      if (still.value || centers.value.length < count || moved.value !== 1) return;
      const pointer = vertical ? event.y : event.x;
      const at = moved.value === 1 ? pos.value : pointer;
      springTo(dropNearestCenter(at, centers.value), moved.value === 1);
    });

  const lensStyle = useAnimatedStyle(() => {
    const rest = alongRest.value;
    const thick = crossSize.value * DROP_BULGE;
    const dropW = vertical ? thick : rest;
    const dropH = vertical ? rest : thick;
    const px = vertical ? crossSize.value / 2 : pos.value;
    const py = vertical ? pos.value : crossSize.value / 2;
    const cx = barW.value / 2;
    const cy = barH.value / 2;
    return {
      width: barW.value,
      height: barH.value,
      transform: [
        { translateX: dropW / 2 - LENS * (px - cx) - cx },
        { translateY: dropH / 2 - LENS * (py - cy) - cy },
        { scale: LENS },
      ],
    };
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

  return (
    <View style={{ paddingHorizontal: 2, paddingVertical: 2, minHeight: vertical ? 280 : undefined }}>
      <GestureDetector gesture={pan}>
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
          <View ref={rowRef} collapsable={false} style={{ flex: 1, flexDirection: vertical ? "column" : "row" }}>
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
              <View style={{ flex: 1, borderRadius: 999, overflow: "hidden" }}>
                {mirror ? (
                  <>
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.sand }]} />
                    <Animated.View
                      pointerEvents="none"
                      style={[{ position: "absolute", left: 0, top: 0, flexDirection: vertical ? "column" : "row" }, lensStyle]}
                    >
                      {mirror}
                    </Animated.View>
                  </>
                ) : null}
                <DropGlass />
              </View>
            </Animated.View>
          ) : null}
        </View>
      </GestureDetector>
    </View>
  );
}

function DropGlass() {
  const palette = usePalette();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  const liquid = !reduceTransparency && !increaseContrast && glassBackend() === "liquid";
  if (liquid) {
    return <GlassView style={StyleSheet.absoluteFill} glassEffectStyle="clear" isInteractive colorScheme={scheme} />;
  }
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.sandDeep, borderColor: palette.indigo, borderWidth: 1.5, borderRadius: 999 }]} />;
}

