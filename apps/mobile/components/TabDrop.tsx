import { useIsFocused } from "expo-router";
import { GlassView } from "expo-glass-effect";
import * as Haptics from "expo-haptics";
import { Children, cloneElement, isValidElement, type ComponentRef, type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector, State } from "react-native-gesture-handler";
import Animated, {
  makeMutable,
  type SharedValue,
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useA11y } from "@/lib/a11y";
import { useFromLeft } from "@/lib/from-left";
import { flag } from "@/lib/flags";
import { Gradient as LinearGradient } from "@/lib/gradient";
import { initSimpleDrop, useSimpleDrop } from "@/lib/fps-store";
import { glassBackend } from "@/lib/glass";
import {
  DROP_HEIGHT_RATIO,
  DROP_LIFT,
  DROP_LIFT_SPRING,
  DROP_SETTLE,
  DROP_STRETCH_MAX,
  LENS_SCALE,
  dropDragBox,
  dropNearestCenter,
  dropPillWidth,
  dropStretchExtra,
  dropView,
  releaseTabPress,
  springStep,
  suppressTabPress,
} from "@/lib/tab-drop";
import { useScheme } from "@/lib/theme";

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
    bias: makeMutable(0),
    biasV: makeMutable(0),
    lift: makeMutable(1),
    follow: makeMutable(-1),
    worst: makeMutable(0),
    work: makeMutable(0),
  };
}

/**
 * Which kept bars follow the moving drop. All six tab screens stay mounted and share the edges above, so without this
 * every frame of a glide moved and laid out six bars, five of them detached: a switch got slower with each opened tab.
 * Live: the bar on screen, the one a tap or drag is opening, and for a moment the one just left (it may still be drawn).
 * Any other bar holds its drop at rest on its own tab, a constant that costs no layout and is right when it returns.
 */
const LIVE = { shown: makeMutable(-1), target: makeMutable(-1), prev: makeMutable(-1) };
let shownBar = -1;

/** The bar on screen changed. Called from the focused bar only. */
function showBar(own: number): () => void {
  if (shownBar !== own) {
    LIVE.prev.value = shownBar;
    LIVE.shown.value = own;
    shownBar = own;
  }
  const id = setTimeout(() => {
    LIVE.prev.value = -1;
  }, 120);
  return () => clearTimeout(id);
}

initSimpleDrop(flag("debugSimpleDrop"));

const EDGES = {
  horizontal: createEdges(),
  vertical: createEdges(),
};

const lastMeasureLog = { horizontal: "", vertical: "" };

type Axis = "horizontal" | "vertical";

/**
 * Selection pill for the phone tab bar and the Duo landscape rail.
 * The bar does not move. While the finger is down the center is written on the
 * UI thread, 1:1 with the finger, and the stretch eases behind it. Reversing
 * direction slides the stretch across instead of dropping samples. A tap and a
 * drag release open the next screen in that same turn. The spring keeps
 * running on these shared edges, and the next screen's layout must not
 * retarget it. The whole pill scales up while it moves and springs back to 1
 * at rest.
 * Under the pill, the gray row stays put. A sharp copy in the active tint is
 * clipped to the pill and scaled by LENS_SCALE around the pill center, so the
 * part inside the glass reads as active and the part outside stays gray.
 * Glass, when the OS has it, refracts the background only. Nothing inside the
 * pill is blurred.
 */
export function TabDrop({
  index,
  own = index,
  count,
  reduceMotion,
  onCommit,
  selectRef,
  faces,
  axis = "horizontal",
  children,
}: {
  index: number;
  /** The tab this bar's screen belongs to. `index` is the route's tab, which can already be the next one. */
  own?: number;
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
  const fromLeft = useFromLeft();
  const vertical = axis === "vertical";
  const simple = useSimpleDrop();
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
  const bias = store.bias;
  const biasV = store.biasV;
  const lift = store.lift;
  const follow = store.follow;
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
  const lastTravel = useSharedValue(0);
  const stamp = useSharedValue(0);
  const here = useSharedValue(1);

  // Show at once and keep it. Tabs switch without a fade, so a screen that is not on top is detached and its pill is never
  // drawn; hiding it would only leave the returning screen one frame without a drop before its focus effect runs.
  useEffect(() => {
    if (focused) here.value = 1;
  }, [focused, here]);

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

  // The route has already changed. This only puts the pill back to its rest size.
  const restLift = () => {
    "worklet";
    if (Math.abs(lift.value - 1) > 0.02) lift.value = withSpring(1, DROP_LIFT_SPRING);
  };

  const glideTo = (target: number, reduced: number) => {
    "worklet";
    // The finger owns the edges. A new tap may retarget a glide; layout never calls this while one is running.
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
      lift.value = 1;
      return;
    }
    const mid = (edgeMin.value + edgeMax.value) / 2;
    const width = edgeMax.value - edgeMin.value;
    const centerDelta = Math.abs(mid - dest);
    const widthDelta = Math.abs(width - rest);
    if (centerDelta < 1.5 && widthDelta < 2) {
      targetCenter.value = dest;
      settling.value = target;
      phase.value = 0;
      restLift();
      return;
    }
    // A remeasure of a resting pill, or Reduce Motion: move without a spring.
    if (reduced || centerDelta < 12) {
      edgeMin.value = destMin;
      edgeMax.value = destMax;
      phase.value = 0;
      settling.value = target;
      targetCenter.value = dest;
      lift.value = 1;
      bias.value = 0;
      return;
    }
    phase.value = 2;
    settling.value = target;
    targetCenter.value = dest;
    const goingHigh = dest >= mid;
    lead.value = goingHigh ? 1 : -1;
    lift.value = withSpring(reduced ? 1 : DROP_LIFT, DROP_LIFT_SPRING);
    const done = (finished?: boolean) => {
      "worklet";
      if (!(finished && phase.value === 2 && settling.value === target)) return;
      phase.value = 0;
      bias.value = 0;
      restLift();
    };
    // One spring config on both edges, so the pill translates instead of stepping.
    edgeMin.value = withSpring(destMin, DROP_SETTLE, done);
    edgeMax.value = withSpring(destMax, DROP_SETTLE);
  };

  const glideRef = useRef(glideTo);
  glideRef.current = glideTo;

  /** `toRoute`: the route just changed, so it wins over the tab followed from an earlier tap or drag. */
  const publish = (toRoute = false) => {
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
      restW.value = dropPillWidth(slot);
      centers.value = nextC;
      if (__DEV__) {
        const line = `${axis} index=${indexRef.current} slot=${slot.toFixed(1)} rest=${dropPillWidth(slot).toFixed(1)}x${restH.value.toFixed(1)} origin=${originAlong.current.toFixed(1)} centers=${nextC.slice(0, count).map((n) => n.toFixed(1)).join(",")}`;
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
    // The finger and the settle spring own the edges until they finish.
    if (phase.value === 1 || phase.value === 2) return;
    const aim = !toRoute && follow.value >= 0 ? follow.value : indexRef.current;
    runOnUI(glideRef.current)(aim, reduceRef.current ? 1 : 0);
  };

  useEffect(() => {
    if (!focused) return;
    press.value = withTiming(0, { duration: 160 });
    // Buttons and links change the route without a tap on the bar; a followed tab left over from
    // before would keep the pill there.
    if (index >= 0) follow.value = -1;
    publish(index >= 0);
    // publish reads the latest refs. Re-running it on every render would retarget the spring.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, index, reduceMotion]);

  // Before paint, so a bar opened by a link (not by a tap) starts following at once.
  useLayoutEffect(() => {
    if (!focused || own < 0) return;
    return showBar(own);
  }, [focused, own]);

  if (selectRef) {
    selectRef.current = (next: number) => {
      if (phase.value === 1) return;
      LIVE.target.value = next;
      indexRef.current = next;
      follow.value = next;
      if (ready.value === 1 && restW.value > 0) {
        // Claim the edges before the route changes, so the next screen's layout cannot start a second spring.
        phase.value = 2;
        settling.value = next;
        runOnUI(glideRef.current)(next, reduceRef.current ? 1 : 0);
      }
      onCommit(next);
    };
  }

  const releaseTo = (target: number) => {
    "worklet";
    follow.value = target;
    LIVE.target.value = target;
    // The screen changes on release. The spring below keeps running on the shared edges.
    runOnJS(commit)(target);
    const dest = centers.value[target];
    const rest = restW.value;
    if (typeof dest !== "number" || !(rest > 0)) {
      phase.value = 0;
      restLift();
      return;
    }
    phase.value = 2;
    settling.value = target;
    targetCenter.value = dest;
    lift.value = withSpring(DROP_LIFT, DROP_LIFT_SPRING);
    const done = (finished?: boolean) => {
      "worklet";
      if (!(finished && phase.value === 2 && settling.value === target)) return;
      phase.value = 0;
      bias.value = 0;
      biasV.value = 0;
      restLift();
    };
    // Same spring on both edges, so the stretch contracts as the pill settles.
    edgeMin.value = withSpring(dest - rest / 2, DROP_SETTLE, done);
    edgeMax.value = withSpring(dest + rest / 2, DROP_SETTLE);
  };

  const pan = Gesture.Pan()
    // A real drag takes the touch. A tap stays with the tab Pressable, which switches the page immediately.
    .activeOffsetX(vertical ? [-400, 400] : [-10, 10])
    .activeOffsetY(vertical ? [-10, 10] : [-400, 400])
    .failOffsetY(vertical ? [-400, 400] : [-24, 24])
    .failOffsetX(vertical ? [-24, 24] : [-400, 400])
    // Not gated on focus: a kept-alive tab learns it is focused one render late, and a drag started in that gap was lost.
    // Screens that are not on top are detached or underneath, so they never get the touch.
    .enabled(!reduceMotion && index >= 0)
    .onTouchesDown(() => {
      if (reduceMotion) return;
      press.value = withTiming(1, { duration: 90 });
      lift.value = withSpring(DROP_LIFT, DROP_LIFT_SPRING);
    })
    .onTouchesUp(() => {
      press.value = withTiming(0, { duration: 160 });
      // A tap that never became a drag settles the lift here. A drag keeps it until the spring rests.
      if (moved.value !== 1) lift.value = withSpring(1, DROP_LIFT_SPRING);
    })
    .onTouchesCancelled(() => {
      press.value = withTiming(0, { duration: 160 });
      if (moved.value !== 1) lift.value = withSpring(1, DROP_LIFT_SPRING);
    })
    .onBegin(() => {
      // A drag that starts while the pill still glides counts from the tab it is gliding to, not from mid-flight.
      origin.value = phase.value === 2 ? targetCenter.value : (edgeMin.value + edgeMax.value) / 2;
      moved.value = 0;
      lastTravel.value = 0;
      span.value = Math.max(restW.value, edgeMax.value - edgeMin.value);
      spanV.value = 0;
      biasV.value = 0;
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
      // A cancelled pointer can report translation 0 for one sample and yank the pill home.
      // A real reversal changes travel smoothly and must be followed.
      const previous = lastTravel.value;
      lastTravel.value = travel;
      if (moved.value === 1 && Math.abs(travel) < 1 && Math.abs(previous) > 16) return;
      if (moved.value !== 1) {
        runOnJS(holdPress)();
        lift.value = withSpring(DROP_LIFT, DROP_LIFT_SPRING);
      }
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
      if (speed > 80) dir = 1;
      else if (speed < -80) dir = -1;
      lead.value = dir;
      const slot = slotW.value;
      const cap = slot > 0 ? Math.max(slot * DROP_STRETCH_MAX, rest) : rest * DROP_STRETCH_MAX;
      const extra = dropStretchExtra(speed, slot);
      const now = performance.now();
      const prev = stamp.value;
      const dt = prev > 0 && now > prev ? Math.min(0.032, (now - prev) / 1000) : 1 / 120;
      stamp.value = now;
      if (dt * 1000 > worst.value && dt < 0.08) worst.value = dt * 1000;
      const targetSpan = Math.min(cap, rest + extra);
      const stepped = springStep(span.value > 0 ? span.value : rest, spanV.value, targetSpan, dt, 240, 20);
      const nextSpan = Math.max(rest, Math.min(cap, stepped.pos));
      span.value = nextSpan;
      spanV.value = stepped.vel;
      // Bias eases toward the trailing side, so reversing the finger does not pop the edges.
      const targetBias = dir * (nextSpan - rest) / 2;
      const biasStep = springStep(bias.value, biasV.value, targetBias, dt, 160, 18);
      bias.value = biasStep.pos;
      biasV.value = biasStep.vel;
      const box = dropDragBox(at, nextSpan, biasStep.pos);
      edgeMin.value = box.min;
      edgeMax.value = box.max;
      const spent = performance.now() - started;
      if (spent > work.value) work.value = spent;
    })
    .onFinalize((e) => {
      press.value = withTiming(0, { duration: 180 });
      if (reduceMotion || moved.value !== 1) return;
      const list = centers.value;
      if (list.length < count) return;
      for (let i = 0; i < count; i++) {
        if (typeof list[i] !== "number") return;
      }
      // A cancelled drag (its screen left mid-gesture) must not switch the page from half a path: put the pill back.
      if (e.state !== State.END) {
        runOnJS(releaseTabPress)();
        phase.value = 0;
        glideTo(follow.value >= 0 ? follow.value : index, 0);
        return;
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
    const cap = slot > 0 ? Math.max(slot * DROP_STRETCH_MAX, dropPillWidth(slot)) : 0;
    if (cap > 0 && b - a > cap) {
      if (leadDir >= 0) a = b - cap;
      else b = a + cap;
    }
    return { a, b, w: Math.max(0, b - a), h: Math.max(0, thick) };
  };

  const { shown: liveShown, target: liveTarget, prev: livePrev } = LIVE;

  const pillStyle = useAnimatedStyle(() => {
    const at = dropView(own, liveShown.value, liveTarget.value, livePrev.value, centers.value, restW.value, edgeMin.value, edgeMax.value, lift.value);
    const box = clampedSpan(at.min, at.max, slotW.value, lead.value, restH.value);
    const cross = vertical ? barW.value : barH.value;
    const shown = here.value === 1 && ready.value === 1 && box.w > 1 && box.h > 1 ? 1 : 0;
    // The lift grows the box itself. A transform scale would stretch the already drawn text and blur it.
    const grow = at.lift;
    const w = box.w * grow;
    const h = box.h * grow;
    const a = box.a - (w - box.w) / 2;
    if (vertical) {
      return { top: a, height: w, width: h, [fromLeft]: (cross - h) / 2, opacity: shown, borderRadius: 14 };
    }
    return { [fromLeft]: a, width: w, height: h, top: (cross - h) / 2, opacity: shown, borderRadius: 14 };
  });

  const lensFrame = (
    grow: number,
    a0: number,
    b0: number,
    slot: number,
    leadDir: number,
    barWidth: number,
    barHeight: number,
    thick: number,
  ) => {
    "worklet";
    const S = LENS_SCALE;
    const box = clampedSpan(a0, b0, slot, leadDir, thick);
    const center = (box.a + box.b) / 2;
    const barCross = vertical ? barWidth : barHeight;
    const innerAlong = Math.max(1, box.w * grow);
    const innerCross = Math.max(1, box.h * grow);
    // The copy is laid out at S times the bar size with its faces drawn at S times their size.
    // Only translation animates, so the text is vector-sharp instead of a stretched bitmap.
    const alongOffset = innerAlong / 2 - S * center;
    const crossOffset = innerCross / 2 - (barCross * S) / 2;
    const frame = { width: Math.max(1, barWidth * S), height: Math.max(1, barHeight * S) };
    // Moved by left/top, the same layout pass as the pill. A transform lands a frame apart and the copy slips.
    if (vertical) return { ...frame, [fromLeft]: crossOffset, top: alongOffset };
    return { ...frame, [fromLeft]: alongOffset, top: crossOffset };
  };

  const coreLensStyle = useAnimatedStyle(() => {
    const at = dropView(own, liveShown.value, liveTarget.value, livePrev.value, centers.value, restW.value, edgeMin.value, edgeMax.value, lift.value);
    return lensFrame(at.lift, at.min, at.max, slotW.value, lead.value, barW.value, barH.value, restH.value);
  });
  const glyphs = faces && faces.length > 0 ? faces : [];
  const lens = glyphs.map((glyph, slot) => (
    <View key={slot} style={styles.lensCell}>
      {isValidElement(glyph) ? cloneElement(glyph) : glyph}
    </View>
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
                <SlotFade slot={slot} own={own} restW={restW} centers={centers} edgeMin={edgeMin} edgeMax={edgeMax} slotW={slotW} here={here} ready={ready}>
                  {child}
                </SlotFade>
              </View>
            ))}
          </View>
          <Animated.View testID="tab-drop" pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[styles.drop, pillStyle]}>
            <View collapsable={false} style={styles.clip}>
              <DropGlass own={own} centers={centers} restW={restW} vertical={vertical} edgeMin={edgeMin} edgeMax={edgeMax} slotW={slotW} restH={restH} lift={lift} simple={simple >= 1} raised={simple >= 3} />
              {(
                <Animated.View pointerEvents="none" style={[vertical ? styles.lensCol : styles.lensRow, styles.coreLens, coreLensStyle, simple === 2 ? { display: "none" } : null]}>
                  {lens}
                </Animated.View>
              )}
              {simple >= 2 ? null : <View pointerEvents="none" style={styles.chroma} />}
              <View pointerEvents="none" style={styles.rim} />
            </View>
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

/**
 * Fades a tab out where the drop covers it, so only the loupe copy is drawn there and the label stays sharp.
 * Only on the bar whose drop is drawn: every bar shares the edges, and a bar that hides its drop
 * (a screen still fading in, or one not measured yet) would otherwise show an empty slot.
 */
function SlotFade({ slot, own, restW, centers, edgeMin, edgeMax, slotW, here, ready, children }: {
  slot: number;
  own: number;
  restW: SharedValue<number>;
  here: SharedValue<number>;
  ready: SharedValue<number>;
  centers: SharedValue<number[]>;
  edgeMin: SharedValue<number>;
  edgeMax: SharedValue<number>;
  slotW: SharedValue<number>;
  children: ReactNode;
}) {
  const { shown: liveShown, target: liveTarget, prev: livePrev } = LIVE;
  const style = useAnimatedStyle(() => {
    const c = centers.value[slot];
    const half = slotW.value * 0.4;
    if (c === undefined || half <= 0 || here.value !== 1 || ready.value !== 1) return { opacity: 1 };
    const at = dropView(own, liveShown.value, liveTarget.value, livePrev.value, centers.value, restW.value, edgeMin.value, edgeMax.value, 1);
    const overlap = Math.min(at.max, c + half) - Math.max(at.min, c - half);
    const cover = Math.min(1, Math.max(0, overlap / (half * 2)));
    return { opacity: 1 - cover };
  });
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}

function DropGlass({ own, centers, restW, vertical, edgeMin, edgeMax, slotW, restH, lift, simple, raised }: {
  /** Debug A/B level 3: static raised fill instead of the native glass. */
  raised: boolean;
  /** Debug A/B: drop the native glass layer and keep only the tint. */
  simple: boolean;
  own: number;
  centers: SharedValue<number[]>;
  restW: SharedValue<number>;
  vertical: boolean;
  edgeMin: SharedValue<number>;
  edgeMax: SharedValue<number>;
  slotW: SharedValue<number>;
  restH: SharedValue<number>;
  lift: SharedValue<number>;
}) {
  const fromLeft = useFromLeft();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  const liquid = !reduceTransparency && !increaseContrast && glassBackend() === "liquid";
  // A native glass view that is resized or scaled every frame re-renders its whole effect. This one is built once at
  // the largest size the drop can stretch to and only slides; the pill around it (layout only) clips it to the
  // stretching shape, so the glass seems to stretch like the real one without ever being resized.
  const { shown: liveShown, target: liveTarget, prev: livePrev } = LIVE;
  const glassStyle = useAnimatedStyle(() => {
    const at = dropView(own, liveShown.value, liveTarget.value, livePrev.value, centers.value, restW.value, edgeMin.value, edgeMax.value, lift.value);
    const widest = Math.max(slotW.value * DROP_STRETCH_MAX, dropPillWidth(slotW.value));
    const full = Math.max(1, widest * DROP_LIFT);
    const cross = Math.max(1, restH.value * DROP_LIFT);
    const span = Math.min(Math.abs(at.max - at.min), widest) * at.lift;
    const shift = (span - full) / 2;
    const pos = vertical ? { width: cross, height: full } : { width: full, height: cross };
    return vertical ? { ...pos, top: shift, [fromLeft]: 0 } : { ...pos, [fromLeft]: shift, top: 0 };
  });
  const tint = (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: scheme === "dark" ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.10)", zIndex: 0 }]}
    />
  );
  const dark = scheme === "dark";
  // expo-linear-gradient redraws a full bitmap every time its bounds change. On the pill, whose size changes every frame,
  // that exhausted memory (4.9 GB of raster data) and crashed the app. So the gradient is built once at the largest size
  // and only slid, like the glass; the clipping pill around it gives the stretching shape.
  const raisedFill = (
    <>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", zIndex: 0 }, glassStyle]}>
        <LinearGradient
          pointerEvents="none"
          colors={dark ? ["#4A5372", "#343B55"] : ["#F6F8FF", "#DDE3F2"]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { zIndex: 1, borderRadius: 14, borderBottomWidth: 2, borderBottomColor: dark ? "rgba(0,0,0,0.30)" : "rgba(40,60,120,0.14)" }]}
      />
    </>
  );
  if (liquid) {
    return (
      <>
        {tint}
        {raised ? raisedFill : null}
        {/* Hidden, never unmounted, when a debug level turns it off: mounting native glass on every level change crashed the app. */}
        <Animated.View pointerEvents="none" style={[{ position: "absolute", zIndex: 0 }, glassStyle, simple ? { display: "none" } : null]}>
          <GlassView pointerEvents="none" style={StyleSheet.absoluteFill} glassEffectStyle="clear" isInteractive={false} colorScheme={scheme} />
        </Animated.View>
      </>
    );
  }
  return (
    <>
      {tint}
      {raised ? raisedFill : null}
    </>
  );
}

const fill = { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };

const styles = StyleSheet.create({
  drop: {
    position: "absolute",
    backgroundColor: "transparent",
  },
  clip: { flex: 1, borderRadius: 14, overflow: "hidden", backgroundColor: "transparent" },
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
    borderLeftColor: "rgba(255,255,255,0.28)",
    borderRightColor: "rgba(255,255,255,0.16)",
    zIndex: 4,
  },
  // Hairline so the capsule reads on a light bar, with the bright edge along the top. No fill, no shadow.
  rim: {
    ...fill,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(36,50,68,0.16)",
    borderTopColor: "rgba(255,255,255,0.75)",
    zIndex: 5,
  },
});
