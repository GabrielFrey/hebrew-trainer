import { GlassView } from "expo-glass-effect";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useA11y } from "@/lib/a11y";
import { glassBackend } from "@/lib/glass";
import { DROP_LEAD, DROP_LENS_SCALE, DROP_REST_RATIO, DROP_TRAIL, dropEdges } from "@/lib/tab-drop";
import { usePalette, useScheme } from "@/lib/theme";

/**
 * Selection pill for the phone tab bar.
 * Two springs (leading edge, trailing edge) stretch the pill toward the next tab, then let it settle.
 * A horizontal drag slides the same pill and commits to the nearest tab.
 * A press or drag enlarges the drop into a lens, then a spring returns it to rest.
 * iOS 26 draws it with interactive Liquid Glass; every other platform uses the sand/indigo palette.
 * Reduce Motion snaps to the new tab with no stretch, no drag, and no lens.
 */
export function TabDrop({
  index,
  count,
  reduceMotion,
  onCommit,
  lens,
  axis = "horizontal",
  children,
}: {
  index: number;
  count: number;
  reduceMotion: boolean;
  onCommit: (index: number) => void;
  /** Magnified icon and label, shown only while the drop is enlarged. */
  lens?: ReactNode;
  /** The open-landscape rail stacks tabs vertically. The phone bar stays horizontal. */
  axis?: "horizontal" | "vertical";
  children: ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const placed = useRef(false);
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const drag = useSharedValue(0);
  const tabW = useSharedValue(0);
  const lensScale = useSharedValue(1);
  const still = useSharedValue(reduceMotion);
  const vertical = axis === "vertical";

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
    const scaleCross = rest > 0 ? Math.max(0.82, 1 - (Math.max(0, span - rest) / rest) * 0.18) : 1;
    if (vertical) {
      return {
        height: span,
        transform: [{ translateY: left.value + drag.value }, { scaleX: scaleCross }, { scale: lensScale.value }],
      };
    }
    return {
      width: span,
      transform: [{ translateX: left.value + drag.value }, { scaleY: scaleCross }, { scale: lensScale.value }],
    };
  });

  const magnified = useAnimatedStyle(() => ({
    opacity: lensScale.value > 1.04 ? 1 : 0,
  }));

  const pan = (vertical
    ? Gesture.Pan().activeOffsetY([-18, 18]).failOffsetX([-14, 14])
    : Gesture.Pan().activeOffsetX([-18, 18]).failOffsetY([-14, 14]))
    .enabled(!reduceMotion && index >= 0)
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
      drag.value = vertical ? event.translationY : event.translationX;
    })
    .onEnd((event) => {
      const tabWidth = tabW.value;
      const rest = tabWidth * DROP_REST_RATIO;
      const base = 4 + index * tabWidth + (tabWidth - rest) / 2;
      const center = base + rest / 2 + (vertical ? event.translationY : event.translationX);
      const raw = tabWidth > 0 ? Math.round((center - 4 - tabWidth / 2) / tabWidth) : 0;
      const next = Math.max(0, Math.min(count - 1, raw));
      if (next !== index) {
        drag.value = 0;
        runOnJS(onCommit)(next);
      } else {
        drag.value = withSpring(0, DROP_TRAIL);
      }
    });

  return (
    <GestureDetector gesture={pan}>
      <View
        accessibilityRole="tablist"
        onLayout={(event) => {
          const next = vertical ? event.nativeEvent.layout.height : event.nativeEvent.layout.width;
          tabW.value = count > 0 ? Math.max(0, (next - 8) / count) : 0;
          setWidth(next);
        }}
        style={{ flexDirection: vertical ? "column" : "row", paddingVertical: 4, paddingHorizontal: 4, minHeight: vertical ? 280 : undefined }}
      >
        {width > 0 && index >= 0 ? (
          <Animated.View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            style={[{ position: "absolute", borderRadius: 999 }, vertical ? { left: 4, width: 48 } : { top: 4, height: 48 }, style]}
          >
            <View style={{ flex: 1, borderRadius: 999, overflow: "hidden" }}>
              <DropGlass />
              {lens ? (
                <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, magnified]}>
                  {lens}
                </Animated.View>
              ) : null}
            </View>
          </Animated.View>
        ) : null}
        {children}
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
