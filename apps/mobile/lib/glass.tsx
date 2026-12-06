import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { LinearGradient } from "expo-linear-gradient";
import { memo, useState, type ReactNode } from "react";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useGlassTilt } from "@/lib/glass-motion";
import { Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop, SvgLinearGradient } from "@/components/svg";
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
export const NATIVE_GLASS = false;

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
 * Glass built from layers: fill, top sheen, diagonal sheen, soft light spots, bottom inner shade,
 * edge light, dispersion (tall elements only) and a specular dome. No BlurView, no backdrop-filter.
 */
const GlassLayers = memo(function GlassLayers({ radius, variant, width, height }: Layers) {
  const g = useGlassTokens();
  const dark = useScheme() === "dark";
  const chrome = variant === "chrome";
  const shade = dark ? 1 : 0.28;
  const sheen = dark ? 1 : 0.7;
  const topAlpha = (chrome ? 0.12 : 0.08) * sheen;
  const domeHeight = Math.min(height * 0.3, 30);
  const domeLeft = width * 0.07;
  const domeWidth = width * 0.51;
  const edge = Math.max(0, Math.min(radius * 0.6, width / 2));
  return (
    <>
      <LinearGradient
        colors={[rgba(g.light, topAlpha), rgba(g.light, 0)]}
        locations={[0, chrome ? 0.46 : 0.4]}
        style={StyleSheet.absoluteFill}
      />
      {chrome ? (
        <LinearGradient
          colors={[rgba(g.light, 0.08 * sheen), rgba(g.light, 0)]}
          locations={[0, 0.38]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="gl-spot" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={`rgb(${g.light})`} stopOpacity={dark ? 0.16 : 0.5} />
            <Stop offset="0.55" stopColor={`rgb(${g.light})`} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="gl-mint" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#5EEAD4" stopOpacity={dark ? 0.1 : 0.06} />
            <Stop offset="0.62" stopColor="#5EEAD4" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="10%" cy="0%" rx="60%" ry="70%" fill="url(#gl-spot)" />
        <Ellipse cx="100%" cy="100%" rx="45%" ry="60%" fill="url(#gl-mint)" />
      </Svg>
      <LinearGradient
        colors={[rgba(g.shade, 0), rgba(g.shade, 0.3 * shade)]}
        locations={[0, 1]}
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "40%" }}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden", borderRadius: radius }]}>
        <View style={{ position: "absolute", top: 0, left: edge, right: edge, height: 1, backgroundColor: rgba(g.light, g.edgeTop) }} />
        <LinearGradient
          colors={[rgba(g.light, 0.45 * sheen), rgba(g.light, 0)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3 }}
        />
        <LinearGradient
          colors={[rgba(g.light, 0.45 * sheen), rgba(g.light, 0)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: 3 }}
        />
        <LinearGradient
          colors={[rgba(g.shade, 0), rgba(g.shade, 0.6 * shade)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 3 }}
        />
        <LinearGradient
          colors={[rgba(g.shade, 0), rgba(g.shade, 0.6 * shade)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: 3 }}
        />
        {height >= 40 ? (
          <>
            <View style={{ position: "absolute", top: radius * 0.4, bottom: radius * 0.4, left: 0, width: 1.5, backgroundColor: "rgba(255, 100, 160, 0.2)" }} />
            <View style={{ position: "absolute", top: radius * 0.4, bottom: radius * 0.4, right: 0, width: 1.5, backgroundColor: "rgba(80, 160, 255, 0.24)" }} />
          </>
        ) : null}
        {width > 0 && height > 0 ? (
          <Svg width={domeWidth} height={domeHeight} style={{ position: "absolute", top: 2, left: domeLeft }}>
            <Defs>
              <SvgLinearGradient id="gl-dome" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={`rgb(${g.light})`} stopOpacity={dark ? 0.3 : 0.7} />
                <Stop offset="1" stopColor={`rgb(${g.light})`} stopOpacity={0} />
              </SvgLinearGradient>
            </Defs>
            <Ellipse cx={domeWidth / 2} cy={domeHeight} rx={domeWidth / 2} ry={domeHeight} fill="url(#gl-dome)" />
          </Svg>
        ) : null}
      </View>
    </>
  );
});

/**
 * Moving light for lifted cards: a bright band and a tinted band slide across the card as the phone
 * tilts, like light on a wet drop. Only transforms and opacity change, all on the UI thread.
 */
const LiveLight = memo(function LiveLight({ dark, glowRgb, light }: { dark: boolean; glowRgb: string; light: string }) {
  const tilt = useGlassTilt();
  const band = useAnimatedStyle(() => ({
    opacity: 0.5 + Math.min(1, Math.abs(tilt.x.value)) * 0.5,
    transform: [{ translateX: tilt.x.value * 140 }, { translateY: tilt.y.value * 16 }, { rotate: "18deg" }],
  }));
  const tinted = useAnimatedStyle(() => ({
    opacity: 0.3 + Math.min(1, Math.abs(tilt.y.value)) * 0.6,
    transform: [{ translateX: tilt.x.value * -100 }, { translateY: tilt.y.value * -10 }, { rotate: "18deg" }],
  }));
  return (
    <>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: -40, bottom: -40, left: "20%", width: "24%" }, band]}>
        <LinearGradient colors={[rgba(light, 0), rgba(light, dark ? 0.22 : 0.6), rgba(light, 0)]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: -40, bottom: -40, left: "52%", width: "20%" }, tinted]}>
        <LinearGradient colors={[`rgba(${glowRgb}, 0)`, `rgba(${glowRgb}, ${dark ? 0.3 : 0.22})`, `rgba(${glowRgb}, 0)`]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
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
  opaque = false,
<<<<<<< HEAD
  lift = true,
  tint = "mint",
=======
>>>>>>> 6cd495dd8e6425bdcd701ae5242d99f256381cf7
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** False lets a child, such as the tab lens, paint outside the surface. */
  clip?: boolean;
  variant?: GlassVariant;
  /** Solid base under the gradients, for chrome that sits over scrolling content (header, tab bar). */
  opaque?: boolean;
<<<<<<< HEAD
  /** Content cards float: coloured glow, droplet corners, reflections. Long lists pass false for a flat, cheap card. */
  lift?: boolean;
  /** Colour of the glow under a lifted card. */
  tint?: "mint" | "indigo" | "gold";
=======
>>>>>>> 6cd495dd8e6425bdcd701ae5242d99f256381cf7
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

  const border = scheme === "dark" ? "rgba(255, 255, 255, 0.15)" : "rgba(16, 25, 42, 0.10)";
  if (variant === "content" && !NATIVE_GLASS) {
<<<<<<< HEAD
    const dark = scheme === "dark";
    const sheen = dark ? 1 : 0.7;
    const glow = tint === "indigo" ? palette.indigo : tint === "gold" ? palette.gold : palette.olive;
    const glowRgb = tint === "indigo" ? "147, 180, 248" : tint === "gold" ? "231, 199, 102" : "94, 234, 212";
    // Droplet corners: two opposite corners are fuller than the other two, so tiles read as separate drops.
    const corners = lift
      ? { borderTopLeftRadius: radius + 6, borderBottomRightRadius: radius + 6, borderTopRightRadius: Math.max(10, radius - 4), borderBottomLeftRadius: Math.max(10, radius - 4) }
      : { borderRadius: radius };
    const lifted: ViewStyle = lift
      ? Platform.OS === "android"
        ? { elevation: 10, shadowColor: glow }
        : { shadowColor: glow, shadowOpacity: dark ? 0.42 : 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } }
      : {};
    return (
      <View testID={testID} style={[{ backgroundColor: opaque ? g.solid : g.cardFill }, corners, lifted, style, corners]}>
        <View style={[corners, clip ? styles.clip : styles.open, { borderWidth: 1, borderColor: border, borderTopColor: rgba(g.light, dark ? 0.5 : 0.95), borderLeftColor: rgba(g.light, dark ? 0.28 : 0.7) }]}>
          <LinearGradient pointerEvents="none" colors={[rgba(g.light, (lift ? 0.2 : 0.1) * sheen), rgba(g.light, 0)]} start={{ x: 0, y: 0 }} end={{ x: 0.85, y: 0.85 }} locations={[0, 0.55]} style={StyleSheet.absoluteFill} />
          {lift ? (
            <>
              <LinearGradient pointerEvents="none" colors={[`rgba(${glowRgb}, 0)`, `rgba(${glowRgb}, ${dark ? 0.2 : 0.14})`]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "45%" }} />
              <View pointerEvents="none" style={{ position: "absolute", top: 0, left: radius, right: radius, height: 1, backgroundColor: rgba(g.light, dark ? 0.7 : 1) }} />
              <LiveLight dark={dark} glowRgb={glowRgb} light={g.light} />
              <View pointerEvents="none" style={{ position: "absolute", top: 6, left: radius * 0.6, width: radius * 1.6, height: 3, borderRadius: 2, backgroundColor: rgba(g.light, dark ? 0.22 : 0.6), transform: [{ rotate: "-8deg" }] }} />
            </>
          ) : null}
          {children}
        </View>
=======
    // Cards repeat dozens of times in a list: no SVG, no onLayout state and no shadow, only a fill, one sheen and a hairline.
    const sheen = scheme === "dark" ? 1 : 0.7;
    return (
      <View testID={testID} style={[{ borderRadius: radius, backgroundColor: opaque ? g.solid : g.cardFill, borderWidth: 1, borderColor: border, borderTopColor: rgba(g.light, scheme === "dark" ? 0.28 : 0.9) }, clip ? styles.clip : styles.open, style]}>
        <LinearGradient pointerEvents="none" colors={[rgba(g.light, 0.1 * sheen), rgba(g.light, 0)]} locations={[0, 0.4]} style={StyleSheet.absoluteFill} />
        {children}
>>>>>>> 6cd495dd8e6425bdcd701ae5242d99f256381cf7
      </View>
    );
  }

  const fill = opaque ? g.solid : variant === "chrome" ? g.chromeFill : g.cardFill;
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((prev) => (Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1 ? prev : { width, height }));
  };
  const shadow =
    Platform.OS === "android"
      ? { elevation: 8, shadowColor: "#000000" }
      : { shadowColor: "#000000", shadowOffset: { width: 0, height: 10 }, shadowOpacity: g.shadowOpacity, shadowRadius: 28 };
  const sideColors =
    Platform.OS === "android"
      ? { borderColor: border }
      : scheme === "dark"
        ? { borderTopColor: "rgba(255,255,255,0.30)", borderLeftColor: "rgba(255,255,255,0.17)", borderRightColor: "rgba(255,255,255,0.06)", borderBottomColor: "rgba(255,255,255,0.06)" }
        : { borderTopColor: "rgba(255,255,255,0.9)", borderLeftColor: "rgba(16,25,42,0.08)", borderRightColor: "rgba(16,25,42,0.08)", borderBottomColor: "rgba(16,25,42,0.12)" };

  return (
    <View testID={testID} style={[{ borderRadius: radius, backgroundColor: NATIVE_GLASS ? "transparent" : fill }, shadow, style]}>
      <View onLayout={onLayout} style={[{ borderRadius: radius }, clip ? styles.clip : styles.open]}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
          {NATIVE_GLASS && glassBackend() === "liquid" ? (
            <GlassView style={StyleSheet.absoluteFill} glassEffectStyle="regular" colorScheme={scheme} />
          ) : null}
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
