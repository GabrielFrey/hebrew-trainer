import { GlassView } from "expo-glass-effect";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useA11y } from "@/lib/a11y";
import { glassBackend } from "@/lib/glass";
import { DROP_LEAD, DROP_REST_RATIO, DROP_TRAIL, dropEdges } from "@/lib/tab-drop";
import { usePalette, useScheme } from "@/lib/theme";

/**
 * Selection pill for the phone tab bar.
 * Two springs (leading edge, trailing edge) stretch the pill toward the next tab, then let it settle.
 * A horizontal drag slides the same pill and commits to the nearest tab.
 * iOS 26 draws it with Liquid Glass; every other platform uses the sand/indigo palette.
 * Reduce Motion snaps to the new tab with no stretch and no drag.
 */
export function TabDrop({
  index,
  count,
  reduceMotion,
  onCommit,
  children,
}: {
  index: number;
  count: number;
  reduceMotion: boolean;
  onCommit: (index: number) => void;
  children: ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const placed = useRef(false);
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const drag = useSharedValue(0);
  const tabW = useSharedValue(0);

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
      transform: [{ translateX: left.value + drag.value }, { scaleY }],
    };
  });

  const pan = Gesture.Pan()
    .enabled(!reduceMotion && index >= 0)
    .activeOffsetX([-18, 18])
    .failOffsetY([-14, 14])
    .onUpdate((event) => {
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
          const next = event.nativeEvent.layout.width;
          tabW.value = count > 0 ? Math.max(0, (next - 8) / count) : 0;
          setWidth(next);
        }}
        style={{ flexDirection: "row", paddingVertical: 4, paddingHorizontal: 4 }}
      >
        {width > 0 && index >= 0 ? (
          <Animated.View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            style={[{ position: "absolute", top: 4, height: 48, borderRadius: 999, overflow: "hidden" }, style]}
          >
            <DropGlass />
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
    return <GlassView style={StyleSheet.absoluteFill} glassEffectStyle="clear" colorScheme={scheme} />;
  }
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.sandDeep, borderColor: palette.indigo, borderWidth: 1.5, borderRadius: 999 }]} />;
}
