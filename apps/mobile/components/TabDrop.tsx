import { GlassView } from "expo-glass-effect";
import { useFocusEffect } from "expo-router";
import { Children, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { MetaballDrop, METABALL_SUPPORTED } from "@/components/MetaballDrop";
import { useA11y } from "@/lib/a11y";
import { useAuth } from "@/lib/auth";
import { uiDirection } from "@/lib/ui-language";
import { glassBackend } from "@/lib/glass";
import { DROP_LEAD, DROP_LENS_SCALE, DROP_REST_RATIO, DROP_TRAIL, dropEdges } from "@/lib/tab-drop";
import { usePalette, useScheme } from "@/lib/theme";

/**
 * Where the drop last stood, per bar size (tab bar and language capsule differ in count).
 * Each tab screen renders its own bar, so a new screen starts the drop here and springs it to its own tab;
 * without this the drop would appear already in place and never flow between tabs.
 */
const lastSpot = new Map<number, { left: number; right: number; lensAt: number }>();

function rememberSpot(count: number, left: number, right: number, lens = false) {
  const prev = lastSpot.get(count);
  lastSpot.set(count, { left, right, lensAt: lens ? Date.now() : prev?.lensAt || 0 });
}

function markLens(count: number) {
  const prev = lastSpot.get(count);
  if (prev) prev.lensAt = Date.now();
}

/** A lens lifted on the previous screen less than this long ago still shrinks back on the new one. */
const LENS_CARRY_MS = 900;

/**
 * Selection pill for the phone tab bar, modelled on the iOS 26 tab bar:
 * at rest a quiet dark pill sits under the current tab; a touch lifts it into a clear Liquid Glass lens that is
 * wider and taller than the bar; the lens follows the finger and tints the tab under it (onPreview) without
 * switching screens; on release the screen switches in place and the lens shrinks back into the pill.
 * Two springs (leading edge, trailing edge) stretch the pill toward the next tab, then let it settle.
 * A horizontal drag slides the same pill and commits to the nearest tab.
 * A press or drag enlarges the drop into a lens, then a spring returns it to rest.
 * iOS 26 draws it with interactive Liquid Glass. Older iOS and Android draw a Skia metaball whose neck
 * pinches while the edges spring apart; web and the accessibility settings keep a plain sand/indigo pill.
 * Reduce Motion snaps to the new tab with no stretch, no drag, and no lens.
 * RTL: the row is laid out left-to-right with the items reversed, so the drop geometry stays in one
 * coordinate system and the first tab still sits on the right.
 */
export function TabDrop({
  index: logicalIndex,
  count,
  reduceMotion,
  onCommit,
  lens,
  onPreview,
  children,
}: {
  index: number;
  count: number;
  reduceMotion: boolean;
  onCommit: (index: number) => void;
  /**
   * The whole row again, drawn in the accent colour, with the same layout as `children`.
   * While the lens is lifted it shows this copy aligned with the real row and clipped to the lens,
   * so exactly the part of each icon and label under the glass turns accent (and is magnified with it).
   */
  lens?: ReactNode;
  /** The tab under a dragging finger (logical index), or null when the drag ends. */
  onPreview?: (index: number | null) => void;
  children: ReactNode;
}) {
  // The interface language decides the order, not I18nManager.isRTL: that flag only updates after a restart,
  // so after switching from Hebrew it would keep the bar reversed.
  const { lang } = useAuth();
  const rtl = uiDirection(lang) === "rtl";
  const index = logicalIndex < 0 ? -1 : rtl ? count - 1 - logicalIndex : logicalIndex;
  const commit = (visual: number) => onCommit(rtl ? count - 1 - visual : visual);
  const preview = (visual: number) => onPreview?.(visual < 0 ? null : rtl ? count - 1 - visual : visual);
  const [active, setActive] = useState(false);
  const hover = useSharedValue(-1);
  const items = rtl ? Children.toArray(children).reverse() : children;
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const lensItems = lens ? (rtl ? Children.toArray(lens).reverse() : lens) : null;
  const placed = useRef(false);
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const drag = useSharedValue(0);
  const tabW = useSharedValue(0);
  const lensScale = useSharedValue(1);
  const still = useSharedValue(reduceMotion);
  const rest = useSharedValue(0);
  const palette = usePalette();
  const { reduceTransparency, increaseContrast } = useA11y();
  const plain = reduceTransparency || increaseContrast;
  const metaball = METABALL_SUPPORTED && !plain && glassBackend() !== "liquid";

  useEffect(() => {
    still.value = reduceMotion;
    if (reduceMotion) lensScale.value = 1;
  }, [lensScale, reduceMotion, still]);

  const settle = useCallback(() => {
    const tabWidth = tabW.value;
    if (tabWidth <= 0 || index < 0) return;
    const target = dropEdges(index, tabWidth, 4);
    drag.value = 0;
    const from = lastSpot.get(count);
    rememberSpot(count, target.left, target.right);
    if (!placed.current) {
      placed.current = true;
      // First layout on a new screen: start where the previous screen's drop stood, if it stood elsewhere.
      if (reduceMotion || !from || Math.abs(from.left - target.left) < 1) {
        left.value = target.left;
        right.value = target.right;
        return;
      }
      left.value = from.left;
      right.value = from.right;
      if (Date.now() - from.lensAt < LENS_CARRY_MS) {
        // Released on another tab: the lens arrives lifted and settles back into the pill.
        lensScale.value = DROP_LENS_SCALE;
        lensScale.value = withSpring(1, DROP_TRAIL);
      }
    } else if (reduceMotion) {
      left.value = target.left;
      right.value = target.right;
      return;
    } else if (from && Math.abs(from.left - left.value) > 1 && Math.abs(from.left - target.left) > 1) {
      // Back on a screen that stayed mounted: its drop still sits on its own tab, so flow in from the last spot.
      left.value = from.left;
      right.value = from.right;
    }
    if (Math.abs(left.value - target.left) < 0.5 && Math.abs(right.value - target.right) < 0.5) return;
    const goingRight = target.left >= left.value;
    if (goingRight) {
      right.value = withSpring(target.right, DROP_LEAD);
      left.value = withSpring(target.left, DROP_TRAIL);
    } else {
      left.value = withSpring(target.left, DROP_LEAD);
      right.value = withSpring(target.right, DROP_TRAIL);
    }
  }, [count, drag, index, left, lensScale, reduceMotion, right, tabW]);

  useEffect(() => {
    settle();
  }, [settle, width]);

  useFocusEffect(settle);

  const style = useAnimatedStyle(() => {
    const span = Math.max(0, right.value - left.value);
    const rest = tabW.value * DROP_REST_RATIO;
    const scaleY = rest > 0 ? Math.max(0.82, 1 - (Math.max(0, span - rest) / rest) * 0.18) : 1;
    return {
      width: span,
      transform: [{ translateX: left.value + drag.value }, { scaleY }, { scale: lensScale.value }],
    };
  });

  // Inside the lifted lens the row underneath is covered, so only the enlarged copy shows (no double image).
  const lensFill = useAnimatedStyle(() => ({
    opacity: lensScale.value > 1.04 ? 0.96 : 0,
  }));

  // Shift the accent copy back by the drop's own offset, so it lines up with the row underneath.
  const magnified = useAnimatedStyle(() => ({
    opacity: lensScale.value > 1.04 ? 1 : 0,
    transform: [{ translateX: -(left.value + drag.value) }],
  }));

  const pan = Gesture.Pan()
    .enabled(!reduceMotion && index >= 0)
    .activeOffsetX([-18, 18])
    .failOffsetY([-14, 14])
    .onTouchesDown(() => {
      if (still.value) return;
      lensScale.value = withSpring(DROP_LENS_SCALE, DROP_LEAD);
      runOnJS(setActive)(true);
      runOnJS(markLens)(count);
    })
    .onTouchesUp(() => {
      lensScale.value = withSpring(1, DROP_TRAIL);
      runOnJS(setActive)(false);
    })
    .onTouchesCancelled(() => {
      lensScale.value = withSpring(1, DROP_TRAIL);
      runOnJS(setActive)(false);
    })
    .onUpdate((event) => {
      if (still.value) return;
      drag.value = event.translationX;
      const tabWidth = tabW.value;
      if (tabWidth <= 0) return;
      const center = (left.value + right.value) / 2 + event.translationX;
      const over = Math.max(0, Math.min(count - 1, Math.round((center - 4 - tabWidth / 2) / tabWidth)));
      if (over !== hover.value) {
        hover.value = over;
        runOnJS(preview)(over);
      }
    })
    .onFinalize(() => {
      if (hover.value !== -1) {
        hover.value = -1;
        runOnJS(preview)(-1);
      }
    })
    .onEnd((event) => {
      const tabWidth = tabW.value;
      const rest = tabWidth * DROP_REST_RATIO;
      const base = 4 + index * tabWidth + (tabWidth - rest) / 2;
      const center = base + rest / 2 + event.translationX;
      const raw = tabWidth > 0 ? Math.round((center - 4 - tabWidth / 2) / tabWidth) : 0;
      const next = Math.max(0, Math.min(count - 1, raw));
      if (next !== index) {
        // Leave the drop under the finger; the next screen's bar flows on from here.
        left.value = left.value + drag.value;
        right.value = right.value + drag.value;
        drag.value = 0;
        runOnJS(rememberSpot)(count, left.value, right.value, true);
        runOnJS(commit)(next);
      } else {
        drag.value = withSpring(0, DROP_TRAIL);
      }
    });

  return (
    <GestureDetector gesture={pan}>
      <View
        accessibilityRole="tablist"
        onLayout={(event) => {
          const next = event.nativeEvent.layout.width;
          tabW.value = count > 0 ? Math.max(0, (next - 8) / count) : 0;
          rest.value = tabW.value * DROP_REST_RATIO;
          setWidth(next);
          setHeight(event.nativeEvent.layout.height);
        }}
        style={{ flexDirection: "row", direction: "ltr", paddingVertical: 4, paddingHorizontal: 4 }}
      >
        {metaball && width > 0 && index >= 0 ? (
          <MetaballDrop left={left} right={right} drag={drag} scale={lensScale} rest={rest} fill={palette.sandDeep} rim={palette.indigo} />
        ) : null}
        {width > 0 && index >= 0 ? (
          <Animated.View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            style={[{ position: "absolute", top: 4, left: 0, height: 48, borderRadius: 999 }, style]}
          >
            <View style={{ flex: 1, borderRadius: 999, overflow: "hidden" }}>
              {metaball ? null : <DropGlass lifted={active} />}
              {lensItems ? (
                <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 1.5, right: 1.5, bottom: 1.5, left: 1.5, borderRadius: 999, backgroundColor: palette.paper }, lensFill]} />
              ) : null}
              {lensItems ? (
                <Animated.View
                  pointerEvents="none"
                  style={[{ position: "absolute", top: -4, left: 0, width, height, flexDirection: "row", paddingVertical: 4, paddingHorizontal: 4 }, magnified]}
                >
                  {lensItems}
                </Animated.View>
              ) : null}
            </View>
          </Animated.View>
        ) : null}
        {items}
      </View>
    </GestureDetector>
  );
}

function DropGlass({ lifted }: { lifted: boolean }) {
  const palette = usePalette();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  const liquid = !reduceTransparency && !increaseContrast && glassBackend() === "liquid";
  if (liquid) {
    // iOS 26: glass only while touched (the lens); at rest a quiet dark pill, as in the system tab bar.
    // GlassView is mounted rather than faded: it does not render correctly under opacity.
    if (lifted) return <GlassView style={StyleSheet.absoluteFill} glassEffectStyle="clear" isInteractive colorScheme={scheme} />;
    return <View style={[StyleSheet.absoluteFill, { borderRadius: 999, backgroundColor: scheme === "dark" ? "rgba(0,0,0,0.38)" : "rgba(0,0,0,0.07)" }]} />;
  }
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.sandDeep, borderColor: palette.indigo, borderWidth: 1.5, borderRadius: 999 }]} />;
}
