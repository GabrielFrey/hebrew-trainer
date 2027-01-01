import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { Gradient as LinearGradient } from "./gradient";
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
  raised = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** False lets a child, such as the tab lens, paint outside the surface. */
  clip?: boolean;
  variant?: GlassVariant;
  /** Debug A/B: a static raised bar (gradient, rim, shadow, rasterised) instead of the native glass. */
  raised?: boolean;
}) {
  const palette = usePalette();
  const g = useGlassTokens();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  const flatStyle = StyleSheet.flatten(style) ?? {};
  const radius = typeof flatStyle.borderRadius === "number" ? flatStyle.borderRadius : 22;
  const liquid = glassBackend() === "liquid" && !reduceTransparency && !increaseContrast;
  const raisedTop = scheme === "dark" ? "#2A2E3A" : "#FFFFFF";
  const raisedBottom = scheme === "dark" ? "#1A1D26" : "#EDEFF4";

  // Content cards are cheap static layers (no native glass view per card, which cost frames while scrolling):
  // a rim that is bright on the top-left, a lit upper half, a shaded lower edge and a shadow, so each tile floats.
  if (variant === "content" && !reduceTransparency && !increaseContrast) {
    const dark = scheme === "dark";
    const inner = Math.max(radius - 1.5, 0);
    return (
      <View
        testID={testID}
        // An opaque page-coloured base lets iOS build the shadow from the rounded rect (a shadow path) instead of
        // rendering it off-screen from the pixels each frame. The gradients are GPU layers, so nothing is rasterised:
        // rasterising every card made each tab mount paint a bitmap per card, which was the switch jank.
        style={[
          {
            borderRadius: radius,
            backgroundColor: palette.sand,
            shadowColor: "#000",
            shadowOpacity: dark ? 0.5 : 0.16,
            shadowRadius: dark ? 18 : 16,
            shadowOffset: { width: 0, height: dark ? 10 : 8 },
          },
          style,
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={dark ? ["rgba(255,255,255,0.55)", "rgba(255,255,255,0.08)", "rgba(255,255,255,0.22)"] : ["rgba(255,255,255,1)", "rgba(120,140,180,0.25)", "rgba(255,255,255,0.9)"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
        <View style={{ margin: 1.5, borderRadius: inner, overflow: "hidden", backgroundColor: g.cardFill, flexGrow: 1 }}>
          <LinearGradient
            pointerEvents="none"
            colors={dark ? ["rgba(255,255,255,0.14)", "rgba(255,255,255,0)"] : ["rgba(255,255,255,0.9)", "rgba(255,255,255,0)"]}
            style={[StyleSheet.absoluteFill, { height: "55%" }]}
          />
          <LinearGradient
            pointerEvents="none"
            colors={dark ? ["rgba(0,0,0,0)", "rgba(0,0,0,0.28)"] : ["rgba(40,60,100,0)", "rgba(40,60,100,0.10)"]}
            style={[StyleSheet.absoluteFill, { top: "50%" }]}
          />
          {children}
        </View>
      </View>
    );
  }

  const raisedLayer = (
    // Only this backdrop is rasterised; the moving drop stays outside it.
    <View
      pointerEvents="none"
      shouldRasterizeIOS
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: radius,
          backgroundColor: raisedTop,
          shadowColor: scheme === "dark" ? "#000" : "#1E2846",
          shadowOpacity: scheme === "dark" ? 0.55 : 0.16,
          shadowRadius: scheme === "dark" ? 14 : 12,
          shadowOffset: { width: 0, height: scheme === "dark" ? 8 : 6 },
        },
      ]}
    >
      <LinearGradient
        colors={[raisedTop, raisedBottom]}
        style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: 1, borderColor: scheme === "dark" ? "rgba(255,255,255,0.07)" : "rgba(30,40,70,0.08)", borderTopColor: scheme === "dark" ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.95)" }]}
      />
    </View>
  );
  if (raised && !liquid) {
    return (
      <View testID={testID} style={[{ borderRadius: radius }, style]}>
        {raisedLayer}
        {children}
      </View>
    );
  }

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
      {/* Fills the surface and centres like it: otherwise a centred child shrinks the glass to its own width. */}
      <View
        style={[
          { borderRadius: radius, alignSelf: "stretch", flexGrow: 1, alignItems: flatStyle.alignItems, justifyContent: flatStyle.justifyContent },
          clip ? styles.clip : styles.open,
        ]}
      >
        {raised ? raisedLayer : null}
        {/* Stays mounted when raised (hidden, not unmounted): creating and destroying native glass views on every level change crashed the app. */}
        <GlassView
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: radius }, raised ? { display: "none" } : null]}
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
