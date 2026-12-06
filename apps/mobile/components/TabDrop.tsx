import { GlassView } from "expo-glass-effect";
import * as Haptics from "expo-haptics";
import { Children, type ReactNode, useEffect, useRef, useState } from "react";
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
  type SharedValue,
} from "react-native-reanimated";
import { useA11y } from "@/lib/a11y";
import { glassBackend } from "@/lib/glass";
import {
  DROP_HEIGHT_RATIO,
  DROP_LEAD,
  DROP_REST_RATIO,
  DROP_TRAIL,
  dropDeform,
  dropFaceSlot,
  dropLead,
  dropNearestCenter,
  pressGlass,
} from "@/lib/tab-drop";
import { usePalette, useScheme } from "@/lib/theme";

/** Tab the drop sat on when the previous screen unmounted, so the next screen's drop flows on from there. */
let lastIndex = -1;

const SPRING = { ...DROP_LEAD, restDisplacementThreshold: 0.01, restSpeedThreshold: 0.05 };

/**
 * Selection pill for the phone tab bar and the Duo landscape rail.
 * Icons and labels stay in layout. Only this pill moves.
 * The glass blurs the background. The active tab is drawn again, sharp, on top of the glass
 * (`DROP_FACE_SCALE`). The copy underneath is hidden so the two images cannot ghost.
 * A spring (stiffness 280, damping ratio ≈ 0.6) lands on the measured center of the nearest tab.
 * Press grows the pill to 1.15. Drag follows the finger and stretches up to 1.5× along the motion.
 * Reduce Motion slides with no wobble and no haptic.
 */
export function TabDrop({
  index,
  count,
  reduceMotion,
  onCommit,
  onPaint,
  selectRef,
  faces,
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
  /** One sharp glyph per tab, already in the active tint. Drawn above the glass. */
  faces?: ReactNode[];
  axis?: "horizontal" | "vertical";
  children: ReactNode;
}) {
  const vertical = axis === "vertical";
  const [bar, setBar] = useState({ width: 0, height: 0 });
  const [placedState, setPlacedState] = useState(false);
  const placed = useRef(false);
  const startFrom = useRef(lastIndex);
  const locals = useRef<number[]>([]);
  const sizes = useRef<number[]>([]);
  const originAlong = useRef(0);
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
  const slotSize = useSharedValue(0);
  const still = useSharedValue(reduceMotion);
  const countSV = useSharedValue(count);
  const originReady = useRef(false);

  useEffect(() => {
    if (index >= 0) lastIndex = index;
  }, [index]);

  useEffect(() => {
    still.value = reduceMotion;
    countSV.value = count;
    committed.current = index;
    if (reduceMotion) {
      press.value = 0;
      stretch.value = 1;
      vel.value = 0;
    }
  }, [count, countSV, index, press, reduceMotion, still, stretch, vel]);

  finishRef.current = (target: number) => {
    lastIndex = target;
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
      prev.value = dest;
      stretch.value = 1;
      vel.value = 0;
      phase.value = 0;
      runOnJS(finish)(target);
      return;
    }
    if (fromDrag) {
      stretch.value = withSequence(withTiming(0.86, { duration: 90 }), withSpring(1, DROP_TRAIL));
    }
    pos.value = withSpring(dest, SPRING, (finished) => {
      if (!finished) return;
      // Land on the measured center. The spring's rest threshold can stop a fraction short.
      pos.value = dest;
      prev.value = dest;
      vel.value = 0;
      phase.value = 0;
      runOnJS(finish)(target);
    });
  };

  if (selectRef) {
    selectRef.current = (next: number) => {
      if (owned.current) return;
      if (reduceMotion) {
        const dest = centers.value[next];
        if (dest != null) {
          pos.value = dest;
          prev.value = dest;
        }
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
      prev.value = dest;
      return;
    }
    phase.value = 2;
    onPaint?.(-1);
    pos.value = withSpring(dest, SPRING, (finished) => {
      if (!finished) return;
      pos.value = dest;
      prev.value = dest;
      vel.value = 0;
      phase.value = 0;
      if (onPaint) runOnJS(onPaint)(index);
    });
  }, [bar.height, bar.width, index, onPaint, phase, pos, prev, reduceMotion, vel]);

  const publish = () => {
    const nextC: number[] = [];
    let known = 0;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const local = locals.current[i];
      const size = sizes.current[i];
      if (typeof local === "number") nextC[i] = local + originAlong.current;
      if (typeof size === "number" && size > 0) {
        sum += size;
        known += 1;
      }
    }
    centers.value = nextC;
    if (known > 0) slotSize.value = sum / known;
    // Slot layout fires before the row reports its origin. Wait for a real size
    // and that origin so the center includes the bar's padding.
    if (!originReady.current || known < count) return;
    if (index < 0 || typeof nextC[index] !== "number") return;
    if (!nextC.slice(0, count).every((n) => typeof n === "number")) return;
    if (!placed.current) {
      placed.current = true;
      setPlacedState(true);
      const from = startFrom.current;
      const fromPos = from >= 0 && from !== index && from < count ? nextC[from] : undefined;
      if (typeof fromPos === "number" && !reduceMotion) {
        pos.value = fromPos;
        prev.value = fromPos;
        phase.value = 2;
        runOnUI(springTo)(index, false);
        return;
      }
      pos.value = nextC[index];
      prev.value = nextC[index];
      return;
    }
    if (phase.value === 0 && Math.abs(pos.value - nextC[index]) > 0.5) {
      pos.value = nextC[index];
      prev.value = nextC[index];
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
      // Deltas stay in the same space as the measured centers. Absolute x/y can be
      // relative to the pressed child and leave the pill short of the tab center.
      const travel = vertical ? event.translationY : event.translationX;
      const speed = vertical ? event.velocityY : event.velocityX;
      if (Math.abs(travel) > 8) {
        if (moved.value !== 1) runOnJS(grey)();
        moved.value = 1;
        phase.value = 1;
      }
      if (moved.value !== 1) return;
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
    .onFinalize(() => {
      press.value = withTiming(0, { duration: 180 });
      runOnJS(clearOwnedLater)();
      if (still.value || moved.value !== 1) return;
      const list = centers.value;
      if (list.length < count) return;
      for (let i = 0; i < count; i++) {
        if (typeof list[i] !== "number") return;
      }
      springTo(dropNearestCenter(pos.value, list), true);
    });

  const dropStyle = useAnimatedStyle(() => {
    const alongBar = vertical ? barH.value : barW.value;
    const cross = vertical ? barW.value : barH.value;
    const slot = slotSize.value > 0 ? slotSize.value : count > 0 ? alongBar / count : 0;
    const rest = slot * DROP_REST_RATIO;
    const thick = cross * DROP_HEIGHT_RATIO;
    const g = pressGlass(press.value);
    const deform = dropDeform(rest, thick, vel.value);
    // Rest width stays under one tab. A fast drag may stretch to 1.5×, then springs back.
    const alongScale = rest > 0 ? Math.min(1.5, (deform.along / rest) * g.scale * stretch.value) : 1;
    const crossCap = thick > 0 ? cross / thick : 1;
    const crossScale = thick > 0 ? Math.min(crossCap, (deform.cross / thick) * g.scale) : 1;
    const extra = Math.max(0, rest * alongScale - rest);
    const shift = phase.value === 0 ? 0 : dropLead(extra, vel.value);
    if (vertical) {
      return {
        height: rest,
        width: thick,
        top: pos.value - rest / 2 + shift,
        left: (cross - thick) / 2,
        opacity: rest > 0 ? 1 : 0,
        transformOrigin: "center",
        transform: [{ scaleX: crossScale }, { scaleY: alongScale }],
      };
    }
    return {
      width: rest,
      height: thick,
      left: pos.value - rest / 2 + shift,
      top: (cross - thick) / 2,
      opacity: rest > 0 ? 1 : 0,
      transformOrigin: "center",
      transform: [{ scaleX: alongScale }, { scaleY: crossScale }],
    };
  });

  const glyphs = faces && faces.length > 0 ? faces : Children.toArray(children);

  return (
    <View style={{ paddingHorizontal: 2, paddingVertical: 2, minHeight: vertical ? 280 : undefined }}>
      <GestureDetector gesture={pan}>
        <View
          accessibilityRole="tablist"
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            barW.value = width;
            barH.value = height;
            setBar({ width: Math.round(width), height: Math.round(height) });
          }}
          style={{ flex: 1 }}
        >
          <View
            collapsable={false}
            onLayout={(event) => {
              const box = event.nativeEvent.layout;
              originAlong.current = vertical ? box.y : box.x;
              originReady.current = true;
              publish();
            }}
            style={{ flex: 1, flexDirection: vertical ? "column" : "row" }}
          >
            {Children.map(children, (child, slot) => (
              <TabSlot
                key={slot}
                slot={slot}
                pos={pos}
                centers={centers}
                count={countSV}
                onMeasure={(center, size) => {
                  locals.current[slot] = center;
                  sizes.current[slot] = size;
                  publish();
                }}
                vertical={vertical}
              >
                {child}
              </TabSlot>
            ))}
          </View>
          {bar.width > 0 && placedState && index >= 0 ? (
            <Animated.View
              testID="tab-drop"
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              style={[styles.drop, dropStyle]}
            >
              <View collapsable={false} style={styles.clip}>
                <DropGlass />
                <View pointerEvents="none" style={styles.faces}>
                  {glyphs.map((glyph, slot) => (
                    <DropFace key={slot} slot={slot} pos={pos} centers={centers} count={countSV}>
                      {glyph}
                    </DropFace>
                  ))}
                </View>
                <View pointerEvents="none" style={styles.rim} />
              </View>
            </Animated.View>
          ) : null}
        </View>
      </GestureDetector>
    </View>
  );
}

function TabSlot({
  slot,
  pos,
  centers,
  count,
  vertical,
  onMeasure,
  children,
}: {
  slot: number;
  pos: SharedValue<number>;
  centers: SharedValue<number[]>;
  count: SharedValue<number>;
  vertical: boolean;
  onMeasure: (center: number, size: number) => void;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    // Hide only the glyph that is redrawn inside the pill. Neighbors stay put,
    // so a drag between two tabs does not blank both of them.
    const shown = dropFaceSlot(pos.value, centers.value, count.value);
    return { opacity: shown === slot ? 0 : 1 };
  });
  return (
    <Animated.View
      style={[{ flex: 1 }, style]}
      onLayout={(event) => {
        const box = event.nativeEvent.layout;
        const size = vertical ? box.height : box.width;
        const center = vertical ? box.y + box.height / 2 : box.x + box.width / 2;
        onMeasure(center, size);
      }}
    >
      {children}
    </Animated.View>
  );
}

function DropFace({
  slot,
  pos,
  centers,
  count,
  children,
}: {
  slot: number;
  pos: SharedValue<number>;
  centers: SharedValue<number[]>;
  count: SharedValue<number>;
  children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const shown = dropFaceSlot(pos.value, centers.value, count.value);
    return { opacity: shown === slot ? 1 : 0 };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.face, style]}>
      {children}
    </Animated.View>
  );
}

function DropGlass() {
  const palette = usePalette();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  const liquid = !reduceTransparency && !increaseContrast && glassBackend() === "liquid";
  if (liquid) {
    return <GlassView pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 0 }]} glassEffectStyle="clear" isInteractive colorScheme={scheme} />;
  }
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.sandDeep, borderColor: palette.indigo, borderWidth: 1.5, borderRadius: 18 }]} />;
}

const fill = { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };

const styles = StyleSheet.create({
  drop: {
    position: "absolute",
    borderRadius: 18,
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  clip: { flex: 1, borderRadius: 18, overflow: "hidden" },
  faces: { ...fill, alignItems: "center", justifyContent: "center", zIndex: 2 },
  face: { ...fill, alignItems: "center", justifyContent: "center", paddingHorizontal: 2, zIndex: 2 },
  // 1px inner highlight, ~25% white, stronger on the top and sides than the bottom edge.
  rim: {
    ...fill,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.26)",
    borderBottomColor: "rgba(255,255,255,0.10)",
    zIndex: 3,
  },
});
