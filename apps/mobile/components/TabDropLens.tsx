import { type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { DROP_MAGNIFY } from "@/lib/tab-drop";

export type TabDropGlassProps = {
  variant: "inline" | "overlay";
  rowRef: { current: unknown };
  pos: SharedValue<number>;
  vel: SharedValue<number>;
  press: SharedValue<number>;
  stretch: SharedValue<number>;
  alongRest: SharedValue<number>;
  crossSize: SharedValue<number>;
  vertical: boolean;
  barWidth: number;
  barHeight: number;
  pixelRatio: number;
  stamp: string;
  mirror?: ReactNode;
  onReady?: (ready: boolean) => void;
};

/**
 * Lens on every platform. A scaled vector copy of the tab row sits inside the drop, aligned so the
 * icon under the drop stays put. Scale is about the copy's top-left, then the copy is shifted so
 * the bar point under the drop lands on the drop's center. Nothing is rasterised or blurred, so
 * the magnified icons stay sharp and switching tabs costs no snapshot.
 */
export function TabDropGlass({ variant, mirror, pos, vertical, alongRest, crossSize, barWidth, barHeight }: TabDropGlassProps) {
  const style = useAnimatedStyle(() => {
    const rest = alongRest.value;
    const thick = crossSize.value;
    const dropW = vertical ? thick : rest;
    const dropH = vertical ? rest : thick;
    const bx = vertical ? barWidth / 2 : pos.value;
    const by = vertical ? pos.value : barHeight / 2;
    const m = DROP_MAGNIFY;
    return {
      position: "absolute" as const,
      width: barWidth,
      height: barHeight,
      left: dropW / 2 - bx * m,
      top: dropH / 2 - by * m,
      transformOrigin: "0px 0px",
      transform: [{ scale: m }],
    };
  });

  if (variant !== "inline" || !mirror || barWidth <= 0 || barHeight <= 0) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View pointerEvents="none" style={[style, { flexDirection: vertical ? "column" : "row" }]}>
        {mirror}
      </Animated.View>
    </View>
  );
}
