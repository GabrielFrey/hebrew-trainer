import { useIsFocused } from "expo-router";
import { GlassView } from "expo-glass-effect";
import * as Haptics from "expo-haptics";
import { Children, cloneElement, isValidElement, type ComponentRef, type ReactNode, useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  makeMutable,
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useA11y } from "@/lib/a11y";
import { glassBackend } from "@/lib/glass";
import {
  DROP_HEIGHT_RATIO,
  DROP_HOLD_SCALE,
  DROP_LEAD,
  DROP_REST_RATIO,
  DROP_SETTLE,
  DROP_STRETCH_MAX,
  DROP_TRAIL,
  LENS_SCALE,
  dropDragEdges,
  dropNearestCenter,
  dropStretchExtra,
  releaseTabPress,
  springStep,
  suppressTabPress,
} from "@/lib/tab-drop";
import { usePalette, useScheme } from "@/lib/theme";

/**
 * Edges live outside the component. Each screen mounts its own Shell, so a
 * useSharedValue would be thrown away on navigation and the pill would jump.
 * These mutables keep the in-flight spring running across that remount.
 */
function createEdges() {
  return {
    min: makeMutable(0),
    max: makeMutable(0),
    ready: makeMutable(0),
    phase: makeMutable(0),
    settling: makeMutable(-1),
    targetCenter: makeMutable(Number.NaN),
    centers: makeMutable<number[]>([]),
    restW: makeMutable(0),
    restH: makeMutable(0),
    slotW: makeMutable(0),
    barW: makeMutable(0),
    barH: makeMutable(0),
    press: makeMutable(0),
    lead: makeMutable(1),
    finger: makeMutable(0),
    span: makeMutable(0),
    spanV: makeMutable(0),
    worst: makeMutable(0),
    work: makeMutable(0),
  };
}

const EDGES = {
  horizontal: createEdges(),
  vertical: createEdges(),
};

const lastMeasureLog = { horizontal: "", vertical: "" };

type Axis = "horizontal" | "vertical";

/**
 * Selection pill for the phone tab bar and the Duo landscape rail.
 * The bar does not move. While the finger is down the leading edge is written
 * on the UI thread, 1:1 with the finger, and the width eases with finger speed.
 * No spring is allocated per frame. Releasing springs both edges onto the
 * nearest measured tab (stiffness 480, damping ratio ≈ 0.59) with one wobble.
 * A tap changes the page at once and the two edges glide across in about 300ms.
 * Under the pill, the gray row stays put. A sharp copy in the active tint is
 * clipped to the pill and scaled by LENS_SCALE around the pill center, so the
 * part inside the glass reads as active and the part outside stays gray.
 * Glass, when the OS has it, refracts the background only. Nothing inside the
 * pill is blurred.
 */
export function TabDrop({
  index,
  count,
  reduceMotion,
  onCommit,
  selectRef,
  faces,
  axis = "horizontal",
  children,
}: {
  index: number;
  count: number;
  reduceMotion: boolean;
  onCommit: (index: number) => void;
  /** Keyboard and screen-reader activation. Pointer taps belong to the tab Pressable. */
  selectRef?: { current: (index: number) => void };
  /** One glyph per tab, already in the active tint. Clipped to the pill. */
  faces?: ReactNode[];
  axis?: Axis;
  children: ReactNode;
}) {
  const vertical = axis === "vertical";
  const focused = useIsFocused();
  const store = EDGES[axis];
  const edgeMin = store.min;
  const edgeMax = store.max;
  const ready = store.ready;
  const phase = store.phase;
  const settling = store.settling;
  const targetCenter = store.targetCenter;
  const centers = store.centers;
  const restW = store.restW;
  const restH = store.restH;
  const slotW = store.slotW;
  const barW = store.barW;
  const barH = store.barH;
  const press = store.press;
  const lead = store.lead;
  const finger = store.finger;
  const span = store.span;
  const spanV = store.spanV;
  const worst = store.worst;
  const work = store.work;

  const locals = useRef<number[]>([]);
  const sizes = useRef<number[]>([]);
  const originAlong = useRef(0);
  const originReady = useRef(false);
  const barSize = useRef({ width: 0, height: 0 });
  const rowRef = useRef<ComponentRef<typeof View>>(null);
  const indexRef = useRef(index);
  const focusedRef = useRef(focused);
  const reduceRef = useRef(reduceMotion);
  const commitRef = useRef<(target: number) => void>(() => {});
  indexRef.current = index;
  focusedRef.current = focused;
  reduceRef.current = reduceMotion;

  const moved = useSharedValue(0);
  const origin = useSharedValue(0);
  const peakTravel = useSharedValue(0);
  const stamp = useSharedValue(0);
  const here = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    here.value = focused ? 1 : 0;
  }, [focused, here]);

  useFrameCallback((frame) => {
    if (here.value !== 1 || phase.value === 0) return;
    const ms = frame.timeSincePreviousFrame;
    if (ms == null || ms <= 0 || ms > 80) return;
    if (ms > worst.value) worst.value = ms;
  });

  const commit = (target: number) => {
    commitRef.current(target);
  };
  const holdPress = () => {
    suppressTabPress();
  };
  const logRelease = (mid: number, fingerAt: number, nearest: number, frameMs: number, workMs: number) => {
    releaseTabPress();
    if (__DEV__) {
      console.log(`[tab-drop] release mid=${mid.toFixed(1)} finger=${fingerAt.toFixed(1)} nearest=${nearest} worstFrame=${frameMs.toFixed(2)}ms work=${workMs.toFixed(3)}ms`);
    }
  };

  commitRef.current = (target: number) => {
    if (__DEV__) {
      const at = centers.value[target];
      console.log(`[tab-drop] settle ${axis} index=${target} center=${typeof at === "number" ? at.toFixed(1) : "?"}`);
    }
    if (!reduceMotion && target !== indexRef.current) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    onCommit(target);
  };

  const glideTo = (target: number, reduced: number) => {
    "worklet";
    if (phase.value === 1) return;
    if (target < 0) return;
    const dest = centers.value[target];
    const rest = restW.value;
    if (typeof dest !== "number" || !(rest > 0)) return;
    const destMin = dest - rest / 2;
    const destMax = dest + rest / 2;
    if (ready.value === 0) {
      edgeMin.value = destMin;
      edgeMax.value = destMax;
      ready.value = 1;
      phase.value = 0;
      settling.value = target;
      targetCenter.value = dest;
      return;
    }
    // A drag release already started the settle spring toward this tab.
    // Layout noise of a few points must not replace that spring. A real move
    // (a new tap, or a rotation) is much larger and falls through.
    if (phase.value === 2 && settling.value === target && Math.abs(targetCenter.value - dest) < 24) return;
    const mid = (edgeMin.value + edgeMax.value) / 2;
    const width = edgeMax.value - edgeMin.value;
    const centerDelta = Math.abs(mid - dest);
    const widthDelta = Math.abs(width - rest);
    if (phase.value === 0 && centerDelta < 1.5 && widthDelta < 2) {
      targetCenter.value = dest;
      settling.value = target;
      return;
    }
    // A remeasure of a resting pill, or Reduce Motion: move without a spring.
    // A real tab change is a slot or more, so it takes the spring below.
    if (reduced || (phase.value === 0 && centerDelta < 12)) {
      edgeMin.value = destMin;
      edgeMax.value = destMax;
      phase.value = 0;
      settling.value = target;
      targetCenter.value = dest;
      return;
    }
    phase.value = 2;
    settling.value = target;
    targetCenter.value = dest;
    const goingHigh = dest >= mid;
    lead.value = goingHigh ? 1 : -1;
    const done = (finished?: boolean) => {
      "worklet";
      if (finished && phase.value === 2 && settling.value === target) phase.value = 0;
    };
    if (goingHigh) {
      edgeMax.value = withSpring(destMax, DROP_LEAD);
      edgeMin.value = withSpring(destMin, DROP_TRAIL, done);
    } else {
      edgeMin.value = withSpring(destMin, DROP_LEAD);
      edgeMax.value = withSpring(destMax, DROP_TRAIL, done);
    }
  };

  const glideRef = useRef(glideTo);
  glideRef.current = glideTo;

  const publish = () => {
    if (!focusedRef.current) return;
    const { width, height } = barSize.current;
    if (width > 0 && height > 0) {
      barW.value = width;
      barH.value = height;
      const cross = vertical ? width : height;
      restH.value = cross * DROP_HEIGHT_RATIO;
    }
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
    const complete = originReady.current && known >= count && nextC.slice(0, count).every((n) => typeof n === "number");
    if (complete) {
      const slot = sum / known;
      slotW.value = slot;
      restW.value = slot * DROP_REST_RATIO;
      centers.value = nextC;
      if (__DEV__) {
        const line = `${axis} index=${indexRef.current} slot=${slot.toFixed(1)} rest=${(slot * DROP_REST_RATIO).toFixed(1)}x${restH.value.toFixed(1)} origin=${originAlong.current.toFixed(1)} centers=${nextC.slice(0, count).map((n) => n.toFixed(1)).join(",")}`;
        if (lastMeasureLog[axis] !== line) {
          lastMeasureLog[axis] = line;
          console.log(`[tab-drop] measured ${line}`);
          rowRef.current?.measureInWindow((x, y, w, h) => {
            console.log(`[tab-drop] ${axis} row window x=${x.toFixed(1)} y=${y.toFixed(1)} ${w.toFixed(1)}x${h.toFixed(1)}`);
          });
        }
      }
    }
    // Incomplete layout must not erase centers carried from the previous screen.
    if (centers.value.length < count && !complete) return;
    runOnUI(glideRef.current)(indexRef.current, reduceRef.current ? 1 : 0);
  };

  useEffect(() => {
    if (!focused) return;
    press.value = withTiming(0, { duration: 160 });
    publish();
    // publish reads the latest refs. Re-running it on every render would retarget the spring.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, index, reduceMotion]);

  if (selectRef) {
    selectRef.current = (next: number) => {
      if (phase.value === 1) return;
      indexRef.current = next;
      publish();
      onCommit(next);
    };
  }

  const releaseTo = (target: number) => {
    "worklet";
    const dest = centers.value[target];
    const rest = restW.value;
    if (typeof dest !== "number" || !(rest > 0)) return;
    phase.value = 2;
    settling.value = target;
    targetCenter.value = dest;
    const done = (finished?: boolean) => {
      "worklet";
      if (finished && phase.value === 2 && settling.value === target) phase.value = 0;
    };
    // Same spring on both edges. The trailing one has farther to travel, so the
    // stretch contracts as the pill wobbles onto the tab center.
    edgeMin.value = withSpring(dest - rest / 2, DROP_SETTLE, done);
    edgeMax.value = withSpring(dest + rest / 2, DROP_SETTLE);
    runOnJS(commit)(target);
  };

  const pan = Gesture.Pan()
    // A real drag takes the touch. A tap stays with the tab Pressable, which switches the page immediately.
    .activeOffsetX(vertical ? [-400, 400] : [-10, 10])
    .activeOffsetY(vertical ? [-10, 10] : [-400, 400])
    .failOffsetY(vertical ? [-400, 400] : [-24, 24])
    .failOffsetX(vertical ? [-24, 24] : [-400, 400])
    .enabled(!reduceMotion && index >= 0 && focused)
    .onTouchesDown(() => {
      if (reduceMotion) return;
      press.value = withTiming(1, { duration: 120 });
    })
    .onTouchesUp(() => {
      press.value = withTiming(0, { duration: 180 });
    })
    .onTouchesCancelled(() => {
      press.value = withTiming(0, { duration: 180 });
    })
    .onBegin(() => {
      origin.value = (edgeMin.value + edgeMax.value) / 2;
      moved.value = 0;
      peakTravel.value = 0;
      span.value = Math.max(restW.value, edgeMax.value - edgeMin.value);
      spanV.value = 0;
      stamp.value = 0;
      worst.value = 0;
      work.value = 0;
    })
    .onUpdate((event) => {
      if (reduceMotion) return;
      const travel = vertical ? event.translationY : event.translationX;
      const speed = vertical ? event.velocityY : event.velocityX;
      const started = performance.now();
      if (Math.abs(travel) <= 8 && moved.value !== 1) return;
      // A cancelled pointer on web can report translation 0 at the end and yank the pill home.
      if (moved.value === 1 && Math.abs(travel) + 24 < Math.abs(peakTravel.value)) return;
      if (Math.abs(travel) > Math.abs(peakTravel.value)) peakTravel.value = travel;
      if (moved.value !== 1) runOnJS(holdPress)();
      moved.value = 1;
      phase.value = 1;
      const list = centers.value;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (typeof c !== "number") continue;
        if (c < lo) lo = c;
        if (c > hi) hi = c;
      }
      let at = origin.value + travel;
      if (lo !== Infinity) at = Math.max(lo, Math.min(hi, at));
      finger.value = at;
      const rest = restW.value;
      if (!(rest > 0)) return;
      let dir = lead.value >= 0 ? 1 : -1;
      if (speed > 40) dir = 1;
      else if (speed < -40) dir = -1;
      lead.value = dir;
      const slot = slotW.value;
      const cap = slot > 0 ? slot * DROP_STRETCH_MAX : rest * DROP_STRETCH_MAX;
      const extra = dropStretchExtra(speed, slot);
      const now = performance.now();
      const prev = stamp.value;
      const dt = prev > 0 && now > prev ? (now - prev) / 1000 : 1 / 120;
      stamp.value = now;
      const targetSpan = Math.min(cap, rest + extra);
      const stepped = springStep(span.value > 0 ? span.value : rest, spanV.value, targetSpan, dt, 240, 20);
      const nextSpan = Math.max(rest, Math.min(cap, stepped.pos));
      span.value = nextSpan;
      spanV.value = stepped.vel;
      const edges = dropDragEdges(at, rest, nextSpan - rest, dir);
      edgeMin.value = edges.min;
      edgeMax.value = edges.max;
      const spent = performance.now() - started;
      if (spent > work.value) work.value = spent;
    })
    .onFinalize(() => {
      press.value = withTiming(0, { duration: 180 });
      if (reduceMotion || moved.value !== 1) return;
      const list = centers.value;
      if (list.length < count) return;
      for (let i = 0; i < count; i++) {
        if (typeof list[i] !== "number") return;
      }
      // Snap to where the pill actually is. The page changes here, not during the drag.
      const mid = (edgeMin.value + edgeMax.value) / 2;
      const at = Math.abs(finger.value - origin.value) >= Math.abs(mid - origin.value) ? finger.value : mid;
      const nearest = dropNearestCenter(at, list);
      runOnJS(logRelease)(mid, finger.value, nearest, worst.value, work.value);
      releaseTo(nearest);
    });

  // Shared values are read in the style callback itself. A helper that touches
  // `.value` is invisible to the mapper, so the loupe would stay one tab behind the pill.
  const clampedSpan = (a0: number, b0: number, slot: number, leadDir: number, thick: number) => {
    "worklet";
    let a = a0;
    let b = b0;
    if (b < a) {
      const swap = a;
      a = b;
      b = swap;
    }
    const cap = slot > 0 ? slot * DROP_STRETCH_MAX : 0;
    if (cap > 0 && b - a > cap) {
      if (leadDir >= 0) a = b - cap;
      else b = a + cap;
    }
    return { a, b, w: Math.max(0, b - a), h: Math.max(0, thick) };
  };

  const pillStyle = useAnimatedStyle(() => {
    const box = clampedSpan(edgeMin.value, edgeMax.value, slotW.value, lead.value, restH.value);
    const cross = vertical ? barW.value : barH.value;
    const held = phase.value === 0 ? press.value : 0;
    const scale = 1 + (DROP_HOLD_SCALE - 1) * held;
    const shown = here.value === 1 && ready.value === 1 && box.w > 1 && box.h > 1 ? 1 : 0;
    if (vertical) {
      return {
        top: box.a,
        height: box.w,
        width: box.h,
        left: (cross - box.h) / 2,
        opacity: shown,
        borderRadius: 14,
        transform: [{ scale }],
      };
    }
    return {
      left: box.a,
      width: box.w,
      height: box.h,
      top: (cross - box.h) / 2,
      opacity: shown,
      borderRadius: 14,
      transform: [{ scale }],
    };
  });

  const lensFrame = (
    scale: number,
    inset: number,
    a0: number,
    b0: number,
    slot: number,
    leadDir: number,
    barWidth: number,
    barHeight: number,
    thick: number,
  ) => {
    "worklet";
    const box = clampedSpan(a0, b0, slot, leadDir, thick);
    const center = (box.a + box.b) / 2;
    const barAlong = vertical ? barHeight : barWidth;
    const barCross = vertical ? barWidth : barHeight;
    const innerAlong = Math.max(1, box.w - inset * 2);
    const innerCross = Math.max(1, box.h - inset * 2);
    // Scale around the center of the full-bar copy, which is RN's default origin.
    // The cross-axis center of that copy stays on the pill's cross-axis center.
    const alongOffset = innerAlong / 2 - scale * center + (scale - 1) * (barAlong / 2);
    const crossOffset = innerCross / 2 - barCross / 2;
    const frame = {
      width: Math.max(1, barWidth),
      height: Math.max(1, barHeight),
      transformOrigin: "center" as const,
      transform: [{ scale }],
    };
    if (vertical) return { ...frame, left: crossOffset, top: alongOffset };
    return { ...frame, left: alongOffset, top: crossOffset };
  };

  const coreLensStyle = useAnimatedStyle(() =>
    lensFrame(LENS_SCALE, 0, edgeMin.value, edgeMax.value, slotW.value, lead.value, barW.value, barH.value, restH.value),
  );
  const washStyle = useAnimatedStyle(() => ({
    // Pressed glass is clearer. The sharp row above this wash does not fade.
    opacity: 0.14 * (1 - 0.75 * press.value),
  }));

  const glyphs = faces && faces.length > 0 ? faces : [];
  const lens = glyphs.map((glyph, slot) => (
    <LensCell key={slot} slot={slot} axis={axis}>
      {isValidElement(glyph) ? cloneElement(glyph) : glyph}
    </LensCell>
  ));

  return (
    <View style={{ paddingHorizontal: 2, paddingVertical: 2, minHeight: vertical ? 280 : undefined }}>
      <GestureDetector gesture={pan}>
        <View
          accessibilityRole="tablist"
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            barSize.current = { width, height };
            publish();
          }}
          style={{ flex: 1 }}
        >
          <View
            ref={rowRef}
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
              <View
                key={slot}
                style={{ flex: 1 }}
                onLayout={(event) => {
                  const box = event.nativeEvent.layout;
                  const size = vertical ? box.height : box.width;
                  const center = vertical ? box.y + box.height / 2 : box.x + box.width / 2;
                  locals.current[slot] = center;
                  sizes.current[slot] = size;
                  publish();
                }}
              >
                {child}
              </View>
            ))}
          </View>
          <Animated.View testID="tab-drop" pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[styles.drop, pillStyle]}>
            <View collapsable={false} style={styles.clip}>
              <DropGlass />
              <Animated.View pointerEvents="none" style={[styles.wash, washStyle]} />
              <Animated.View pointerEvents="none" style={[vertical ? styles.lensCol : styles.lensRow, styles.coreLens, coreLensStyle]}>
                {lens}
              </Animated.View>
              <View pointerEvents="none" style={styles.chroma} />
              <View pointerEvents="none" style={styles.rim} />
            </View>
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

function LensCell({ slot, axis, children }: { slot: number; axis: Axis; children: ReactNode }) {
  const store = EDGES[axis];
  const style = useAnimatedStyle(() => {
    const c = store.centers.value[slot];
    const a = store.min.value;
    const b = store.max.value;
    const slotW = store.slotW.value;
    if (typeof c !== "number" || !(b > a)) return { opacity: 0 };
    const mid = (a + b) / 2;
    const reach = Math.max(slotW * 0.55, (b - a) / 2);
    const band = slotW > 0 ? slotW * 0.28 : 12;
    const dist = Math.abs(c - mid);
    const t = 1 - Math.min(1, Math.max(0, (dist - (reach - band)) / Math.max(1, band)));
    return { opacity: t };
  });
  return <Animated.View style={[styles.lensCell, style]}>{children}</Animated.View>;
}

function DropGlass({ bare = false }: { bare?: boolean }) {
  const palette = usePalette();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  const liquid = !reduceTransparency && !increaseContrast && glassBackend() === "liquid";
  if (liquid) {
    return <GlassView pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 0 }]} glassEffectStyle="clear" isInteractive={false} colorScheme={scheme} />;
  }
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: palette.sandDeep, borderColor: palette.indigo, borderWidth: bare ? 0 : 1.5, borderRadius: 14, zIndex: 0 },
      ]}
    />
  );
}

const fill = { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };

const styles = StyleSheet.create({
  drop: {
    position: "absolute",
    backgroundColor: "rgba(255,255,255,0.01)",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  clip: { flex: 1, borderRadius: 14, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.02)" },
  wash: { ...fill, backgroundColor: "#fff", zIndex: 1 },
  lensRow: { position: "absolute", flexDirection: "row" },
  lensCol: { position: "absolute", flexDirection: "column" },
  lensCell: { flex: 1, alignItems: "center", justifyContent: "center" },
  coreLens: { zIndex: 2 },
  // 1px chromatic fringe. A hint of bend at the sides; the icon itself stays sharp.
  chroma: {
    ...fill,
    borderRadius: 14,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderLeftColor: "rgba(255,70,60,0.35)",
    borderRightColor: "rgba(70,140,255,0.35)",
    zIndex: 4,
  },
  // Thin white inner rim, strongest along the top edge. Soft shadow lives on the pill.
  rim: {
    ...fill,
    borderRadius: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.75)",
    zIndex: 5,
  },
});
