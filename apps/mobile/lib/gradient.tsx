import { LinearGradient as ExpoLinearGradient } from "expo-linear-gradient";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";

type Point = { x: number; y: number };

export type GradientProps = {
  colors: readonly string[];
  locations?: readonly number[] | null;
  start?: Point;
  end?: Point;
  style?: StyleProp<ViewStyle>;
  pointerEvents?: "none" | "auto" | "box-none" | "box-only";
  children?: React.ReactNode;
};

/** CSS direction for expo-style unit points: vertical, horizontal, or a corner diagonal. */
function direction(start?: Point, end?: Point): string {
  const s = start ?? { x: 0.5, y: 0 };
  const e = end ?? { x: 0.5, y: 1 };
  const dx = e.x - s.x;
  const dy = e.y - s.y;
  if (Math.abs(dx) < 1e-3) return dy >= 0 ? "to bottom" : "to top";
  if (Math.abs(dy) < 1e-3) return dx >= 0 ? "to right" : "to left";
  return `to ${dy >= 0 ? "bottom" : "top"} ${dx >= 0 ? "right" : "left"}`;
}

/** Built once per prop set; React re-renders pass the same string, so the native layer is not rebuilt. */
export function gradientCss(colors: readonly string[], locations?: readonly number[] | null, start?: Point, end?: Point): string {
  const stops = colors.map((c, i) => (locations && locations[i] !== undefined ? `${c} ${Math.round(locations[i] * 1000) / 10}%` : c));
  return `linear-gradient(${direction(start, end)}, ${stops.join(", ")})`;
}

/**
 * Same props as expo-linear-gradient. On iOS and Android it is the view's own `backgroundImage`, drawn by a
 * CAGradientLayer on the GPU. expo-linear-gradient paints a CPU bitmap per view and repaints it on every resize:
 * with three per card, mounting a tab screen spent its frames painting gradients.
 */
export function Gradient({ colors, locations, start, end, style, pointerEvents, children }: GradientProps) {
  if (Platform.OS === "web") {
    return (
      <ExpoLinearGradient
        colors={colors as unknown as [string, string, ...string[]]}
        locations={locations as unknown as [number, number, ...number[]] | null | undefined}
        start={start}
        end={end}
        style={style}
        pointerEvents={pointerEvents}
      >
        {children}
      </ExpoLinearGradient>
    );
  }
  return (
    <View pointerEvents={pointerEvents} style={[style, { experimental_backgroundImage: gradientCss(colors, locations, start, end) }]}>
      {children}
    </View>
  );
}
