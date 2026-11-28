import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { type ReactNode } from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useA11y } from "./a11y";
import { usePalette, useScheme } from "./theme";

function callFlag(fn: unknown): boolean {
  try {
    return typeof fn === "function" ? Boolean((fn as () => boolean)()) : false;
  } catch {
    return false;
  }
}

/**
 * SwiftUI `glassEffect` → `GlassView` on iOS 26+.
 * Older iOS uses `BlurView` (UIBlurEffect) plus an opaque scrim so labels stay AA
 * without a vibrancy API. Android and web use a solid surface: there is no Liquid Glass.
 * Reduce Transparency and Increase Contrast always take the solid path.
 */
export function glassBackend(): "liquid" | "blur" | "solid" {
  const liquid = Platform.OS === "ios" && (callFlag(isLiquidGlassAvailable) || callFlag(isGlassEffectAPIAvailable));
  if (liquid) return "liquid";
  if (Platform.OS === "ios") return "blur";
  return "solid";
}

/** Chrome only. Lesson text, cards, and choice rows stay on opaque `paper` / `sand`. */
export function GlassSurface({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const palette = usePalette();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  const backend = reduceTransparency || increaseContrast ? "solid" : glassBackend();

  if (backend === "liquid") {
    return (
      <GlassView testID={testID} style={style} glassEffectStyle="regular" colorScheme={scheme}>
        {children}
      </GlassView>
    );
  }
  if (backend === "blur") {
    const scrim = scheme === "dark" ? "rgba(16, 24, 32, 0.82)" : "rgba(255, 255, 255, 0.82)";
    return (
      <BlurView testID={testID} intensity={48} tint={scheme === "dark" ? "dark" : "light"} style={[styles.clip, style]}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />
        {children}
      </BlurView>
    );
  }
  return (
    <View testID={testID} style={[styles.solid, { backgroundColor: palette.paper, borderColor: palette.line }, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  solid: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
});
