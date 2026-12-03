import { GlassView } from "expo-glass-effect";
import { Children, type ReactNode, useEffect, useRef, useState } from "react";
import { I18nManager, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { MetaballDrop, METABALL_SUPPORTED } from "@/components/MetaballDrop";
import { useA11y } from "@/lib/a11y";
import { glassBackend } from "@/lib/glass";
import { DROP_LEAD, DROP_LENS_SCALE, DROP_REST_RATIO, DROP_TRAIL, dropEdges } from "@/lib/tab-drop";
import { usePalette, useScheme } from "@/lib/theme";

/**
 * Selection pill for the phone tab bar.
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
  children,
}: {
  index: number;
  count: number;
  reduceMotion: boolean;
  onCommit: (index: number) => void;
  /** Magnified icon and label, shown only while the drop is enlarged. */
  lens?: ReactNode;
  children: ReactNode;
}) {
  const rtl = I18nManager.isRTL;
  const index = logicalIndex < 0 ? -1 : rtl ? count - 1 - logicalIndex : logicalIndex;
  const commit = (visual: number) => onCommit(rtl ? count - 1 - visual : visual);
  const items = rtl ? Children.toArray(children).reverse() : children;
  const [width, setWidth] = useState(0);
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

  useEffect(() => {
    const tabWidth = tabW.value;
    if (tabWidth <= 0 || index < 0) return;
    const target = dropEdges(index, tabWidth, 4);
    drag.value = 0;
    if (reduceMotion || !placed.current) {
      left.value = target.left;
      right.value = target.right;
      placed.current = true;
      return;
    }
    const goingRight = target.left >= left.value;
    if (goingRight) {
      right.value = withSpring(target.right, DROP_LEAD);
      left.value = withSpring(target.left, DROP_TRAIL);
    } else {
      left.value = withSpring(target.left, DROP_LEAD);
      right.value = withSpring(target.right, DROP_TRAIL);
    }
  }, [drag, index, left, reduceMotion, right, width]);

  const style = useAnimatedStyle(() => {
    const span = Math.max(0, right.value - left.value);
    const rest = tabW.value * DROP_REST_RATIO;
    const scaleY = rest > 0 ? Math.max(0.82, 1 - (Math.max(0, span - rest) / rest) * 0.18) : 1;
    return {
      width: span,
      transform: [{ translateX: left.value + drag.value }, { scaleY }, { scale: lensScale.value }],
    };
  });

  const magnified = useAnimatedStyle(() => ({
    opacity: lensScale.value > 1.04 ? 1 : 0,
  }));

  const pan = Gesture.Pan()
    .enabled(!reduceMotion && index >= 0)
    .activeOffsetX([-18, 18])
    .failOffsetY([-14, 14])
    .onTouchesDown(() => {
      if (!still.value) lensScale.value = withSpring(DROP_LENS_SCALE, DROP_LEAD);
    })
    .onTouchesUp(() => {
      lensScale.value = withSpring(1, DROP_TRAIL);
    })
    .onTouchesCancelled(() => {
      lensScale.value = withSpring(1, DROP_TRAIL);
    })
    .onUpdate((event) => {
      if (still.value) return;
      drag.value = event.translationX;
    })
    .onEnd((event) => {
      const tabWidth = tabW.value;
      const rest = tabWidth * DROP_REST_RATIO;
      const base = 4 + index * tabWidth + (tabWidth - rest) / 2;
      const center = base + rest / 2 + event.translationX;
      const raw = tabWidth > 0 ? Math.round((center - 4 - tabWidth / 2) / tabWidth) : 0;
      const next = Math.max(0, Math.min(count - 1, raw));
      if (next !== index) {
        drag.value = 0;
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
            style={[{ position: "absolute", top: 4, height: 48, borderRadius: 999 }, style]}
          >
            <View style={{ flex: 1, borderRadius: 999, overflow: "hidden" }}>
              {metaball ? null : <DropGlass />}
              {lens ? (
                <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, magnified]}>
                  {lens}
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
