import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useA11y } from "./a11y";
import { useGlassTokens, usePalette, useScheme } from "./theme";

function callFlag(fn: unknown): boolean {
  try {
    return typeof fn === "function" ? Boolean((fn as () => boolean)()) : false;
  } catch {
    return false;
  }
}

/** Which native glass the device could offer. The tab lens reads this; `GlassSurface` itself never blurs. */
export function glassBackend(): "liquid" | "blur" | "solid" {
  const liquid = Platform.OS === "ios" && (callFlag(isLiquidGlassAvailable) || callFlag(isGlassEffectAPIAvailable));
  if (liquid) return "liquid";
  if (Platform.OS === "ios") return "blur";
  return "solid";
}

export type GlassVariant = "chrome" | "content";

/**
 * The only glass in the app is the system Liquid Glass (iOS 26): the surface is a `GlassView` and everything
 * behind it is refracted by the OS. Where it is not available (older iOS, Android, web) the surface is a flat
 * panel with a hairline, no painted highlights. Reduce Transparency and Increase Contrast always use the flat one.
 */
export function GlassSurface({
  children,
  style,
  testID,
  clip = true,
  variant = "chrome",
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** False lets a child, such as the tab lens, paint outside the surface. */
  clip?: boolean;
  variant?: GlassVariant;
}) {
  const palette = usePalette();
  const g = useGlassTokens();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  const flatStyle = StyleSheet.flatten(style) ?? {};
  const radius = typeof flatStyle.borderRadius === "number" ? flatStyle.borderRadius : 22;
  const liquid = glassBackend() === "liquid" && !reduceTransparency && !increaseContrast;

  if (!liquid) {
    const fill = reduceTransparency || increaseContrast ? palette.paper : variant === "chrome" ? g.chromeFill : g.cardFill;
    return (
      <View testID={testID} style={[styles.solid, clip ? styles.clip : styles.open, { backgroundColor: fill, borderColor: palette.line }, style]}>
        {children}
      </View>
    );
  }

  return (
    <View testID={testID} style={[{ borderRadius: radius }, style]}>
      <View style={[{ borderRadius: radius }, clip ? styles.clip : styles.open]}>
        <GlassView
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
          glassEffectStyle={variant === "chrome" ? "clear" : "regular"}
          colorScheme={scheme}
        />
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  open: { overflow: "visible" },
  solid: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth },
});
