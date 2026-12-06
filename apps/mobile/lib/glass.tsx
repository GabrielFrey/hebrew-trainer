import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { LinearGradient } from "expo-linear-gradient";
import { memo, useState, type ReactNode } from "react";
import { Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { useA11y } from "./a11y";
import { useGlassTokens, usePalette, useScheme } from "./theme";

function callFlag(fn: unknown): boolean {
  try {
    return typeof fn === "function" ? Boolean((fn as () => boolean)()) : false;
  } catch {
    return false;
  }
}

/**
 * Optional: on iOS 26 back the surface with the system glass (`GlassView`) and keep our edge light on top.
 * Off by default, so iOS and Android look identical.
 */
export const NATIVE_GLASS = true;

/** Which native glass the device could offer. The tab lens reads this; `GlassSurface` itself never blurs. */
export function glassBackend(): "liquid" | "blur" | "solid" {
  const liquid = Platform.OS === "ios" && (callFlag(isLiquidGlassAvailable) || callFlag(isGlassEffectAPIAvailable));
  if (liquid) return "liquid";
  if (Platform.OS === "ios") return "blur";
  return "solid";
}

export type GlassVariant = "chrome" | "content";

type Layers = { radius: number; variant: GlassVariant; width: number; height: number };

const rgba = (rgb: string, alpha: number) => `rgba(${rgb}, ${alpha})`;

/**
 * Quiet finish on top of the material: a faint inner shade at the bottom and a one-pixel edge light.
 * No painted highlights, spots or domes: the glow has to come from the material itself.
 */
const GlassLayers = memo(function GlassLayers({ radius, width }: Layers) {
  const g = useGlassTokens();
  const dark = useScheme() === "dark";
  const edge = Math.max(0, Math.min(radius * 0.6, width / 2));
  return (
    <>
      <LinearGradient
        colors={[rgba(g.shade, 0), rgba(g.shade, dark ? 0.18 : 0.08)]}
        locations={[0, 1]}
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "40%" }}
      />
      <View style={{ position: "absolute", top: 0, left: edge, right: edge, height: 1, backgroundColor: rgba(g.light, g.edgeTop) }} />
    </>
  );
});

/**
 * Glass surface. `chrome`: header, tab bar, small controls. `content`: cards, near-opaque so text stays AA.
 * Reduce Transparency and Increase Contrast switch to a flat surface with a hairline, as before.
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
  const [size, setSize] = useState({ width: 0, height: 0 });
  const flat = reduceTransparency || increaseContrast;
  const flatStyle = StyleSheet.flatten(style) ?? {};
  const radius = typeof flatStyle.borderRadius === "number" ? flatStyle.borderRadius : 22;

  if (flat) {
    return (
      <View testID={testID} style={[styles.solid, clip ? styles.clip : styles.open, { backgroundColor: palette.paper, borderColor: palette.line }, style]}>
        {children}
      </View>
    );
  }

  // Header and tab bar sit over scrolling content, so on iOS they are real material (the system lens on iOS 26,
  // a backdrop blur before that). Cards stay near-opaque so text keeps its contrast.
  const backend = glassBackend();
  const material: "liquid" | "blur" | "none" = NATIVE_GLASS && variant === "chrome" && Platform.OS === "ios" ? (backend === "liquid" ? "liquid" : "blur") : "none";
  const fill = material !== "none" ? "transparent" : variant === "chrome" ? g.chromeFill : g.cardFill;
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((prev) => (Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1 ? prev : { width, height }));
  };
  const shadow =
    Platform.OS === "android"
      ? { elevation: 8, shadowColor: "#000000" }
      : { shadowColor: "#000000", shadowOffset: { width: 0, height: 10 }, shadowOpacity: g.shadowOpacity, shadowRadius: 28 };
  const border = scheme === "dark" ? "rgba(255, 255, 255, 0.15)" : "rgba(16, 25, 42, 0.10)";
  const sideColors =
    Platform.OS === "android"
      ? { borderColor: border }
      : scheme === "dark"
        ? { borderTopColor: "rgba(255,255,255,0.30)", borderLeftColor: "rgba(255,255,255,0.17)", borderRightColor: "rgba(255,255,255,0.06)", borderBottomColor: "rgba(255,255,255,0.06)" }
        : { borderTopColor: "rgba(255,255,255,0.9)", borderLeftColor: "rgba(16,25,42,0.08)", borderRightColor: "rgba(16,25,42,0.08)", borderBottomColor: "rgba(16,25,42,0.12)" };

  return (
    <View testID={testID} style={[{ borderRadius: radius, backgroundColor: fill }, shadow, style]}>
      <View onLayout={onLayout} style={[{ borderRadius: radius }, clip ? styles.clip : styles.open]}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
          {material === "liquid" ? <GlassView style={StyleSheet.absoluteFill} glassEffectStyle="regular" colorScheme={scheme} /> : null}
          {material === "blur" ? <BlurView style={StyleSheet.absoluteFill} intensity={scheme === "dark" ? 55 : 70} tint={scheme === "dark" ? "dark" : "light"} /> : null}
          <GlassLayers radius={radius} variant={variant} width={size.width} height={size.height} />
        </View>
        {children}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: 1 }, sideColors]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  open: { overflow: "visible" },
  solid: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth },
});
