/**
 * Glass-style controls: PrimaryButton (mint, glossy), Chip, Pill, GlassProgress, Sparkle, PressScale.
 * Colours come from the Biti palette (mint = olive, periwinkle = indigo) plus the glass tokens.
 */
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import Svg, { Path } from "@/components/svg";
import { GlassSurface } from "@/lib/glass";
import { useA11y } from "@/lib/a11y";
import { useGlassTokens, usePalette } from "@/lib/theme";

const rgba = (rgb: string, alpha: number) => `rgba(${rgb}, ${alpha})`;

/** Press feedback shared by every tappable glass surface: 0.96 on press, spring back. Android also gets a ripple. */
export function PressScale({
  children,
  style,
  radius = 0,
  rippleColor = "rgba(255,255,255,0.12)",
  haptic = false,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps & { style?: StyleProp<ViewStyle>; radius?: number; rippleColor?: string; haptic?: boolean; children: ReactNode }) {
  const { reduceMotion } = useA11y();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      {...rest}
      android_ripple={Platform.OS === "android" ? { color: rippleColor, borderless: false, radius: undefined } : undefined}
      onPressIn={(event) => {
        if (!reduceMotion) scale.value = withTiming(0.96, { duration: 110 });
        if (haptic && Platform.OS !== "web") void Haptics.selectionAsync().catch(() => undefined);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        if (!reduceMotion) scale.value = withSpring(1, { damping: 14, stiffness: 220, mass: 0.8 });
        onPressOut?.(event);
      }}
      style={{ borderRadius: radius }}
    >
      <Animated.View style={[{ borderRadius: radius }, animated, style]}>{children}</Animated.View>
    </Pressable>
  );
}

export type ButtonTone = "olive" | "rust" | "gold";

/** Mint glossy button. `disabled` turns into a quiet glass pill. `tone` keeps the existing rust/gold meanings. */
export function PrimaryButton({
  label,
  onPress,
  disabled,
  testID,
  tone = "olive",
  height = 52,
  fontSize = 17,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  tone?: ButtonTone;
  height?: number;
  fontSize?: number;
  accessibilityLabel?: string;
}) {
  const palette = usePalette();
  const g = useGlassTokens();
  const radius = height / 2;
  const base =
    tone === "rust"
      ? { face: [palette.pomegranate, palette.pomegranate, palette.pomegranate] as readonly string[], text: palette.sand, glow: palette.pomegranate }
      : tone === "gold"
        ? { face: [palette.gold, palette.gold, palette.gold] as readonly string[], text: palette.sand, glow: palette.gold }
        : { face: g.mintFace as readonly string[], text: g.mintText, glow: g.mintGlow };
  if (disabled) {
    return (
      <GlassSurface style={{ borderRadius: radius }}>
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityState={{ disabled: true }}
          disabled
          style={{ minHeight: height, justifyContent: "center", paddingHorizontal: 24 }}
        >
          <Text style={{ color: palette.inkSoft, fontSize, fontWeight: "700", textAlign: "center" }}>{label}</Text>
        </Pressable>
      </GlassSurface>
    );
  }
  const shadow =
    Platform.OS === "android"
      ? { elevation: 6, shadowColor: base.glow }
      : { shadowColor: base.glow, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.28, shadowRadius: 26 };
  return (
    <PressScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: false }}
      onPress={onPress}
      radius={radius}
      rippleColor="rgba(255,255,255,0.25)"
      haptic
      style={[{ minHeight: height, borderRadius: radius, backgroundColor: base.face[1] }, shadow]}
    >
      <View style={{ borderRadius: radius, overflow: "hidden", minHeight: height, justifyContent: "center", paddingHorizontal: 24 }}>
        <LinearGradient colors={base.face as unknown as [string, string, string]} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={["rgba(255,255,255,0.55)", "rgba(255,255,255,0.10)", "rgba(255,255,255,0)"]}
          locations={[0, 0.48, 0.5]}
          style={{ position: "absolute", top: 0, left: 0, right: 0, height: "50%" }}
        />
        <LinearGradient
          colors={["rgba(0,80,70,0)", "rgba(0,80,70,0.30)"]}
          style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 7 }}
        />
        <View style={{ position: "absolute", top: 0, left: radius * 0.5, right: radius * 0.5, height: 1, backgroundColor: "rgba(255,255,255,0.8)" }} />
        <Text style={{ color: base.text, fontSize, fontWeight: "700", textAlign: "center" }}>{label}</Text>
      </View>
    </PressScale>
  );
}

/** Quiet secondary action: glass pill with ink text. */
export function SecondaryButton({ label, onPress, testID, height = 48 }: { label: string; onPress: () => void; testID?: string; height?: number }) {
  const palette = usePalette();
  return (
    <GlassSurface style={{ borderRadius: height / 2 }}>
      <PressScale testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} radius={height / 2} haptic style={{ minHeight: height, justifyContent: "center", paddingHorizontal: 24 }}>
        <Text style={{ color: palette.ink, fontSize: 16, fontWeight: "600", textAlign: "center" }}>{label}</Text>
      </PressScale>
    </GlassSurface>
  );
}

/** Pill-shaped option. `on` is the periwinkle selected state. */
export function Chip({
  label,
  on = false,
  onPress,
  testID,
  height = 34,
  paddingX = 14,
  fontSize = 13,
  flex,
  accessibilityRole = "button",
  accessibilityLabel,
  children,
}: {
  label?: string;
  on?: boolean;
  onPress?: () => void;
  testID?: string;
  height?: number;
  paddingX?: number;
  fontSize?: number;
  flex?: number;
  accessibilityRole?: "button" | "radio" | "tab";
  accessibilityLabel?: string;
  children?: ReactNode;
}) {
  const palette = usePalette();
  const g = useGlassTokens();
  const radius = height / 2;
  const color = on ? g.chipText : palette.inkSoft;
  const content = children ?? <Text style={{ color, fontSize, fontWeight: on ? "700" : "600", textAlign: "center" }}>{label}</Text>;
  return (
    <PressScale
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      radius={radius}
      haptic
      style={[
        {
          minHeight: Math.max(height, 44),
          minWidth: 44,
          borderRadius: radius,
          justifyContent: "center",
          alignItems: "center",
          paddingHorizontal: paddingX,
          borderWidth: 1,
          borderColor: on ? "rgba(255,255,255,0.6)" : rgba(palette.line === "#8AA0B5" ? "255,255,255" : "120,130,150", 0.35),
          overflow: "hidden",
        },
        flex != null ? { flex } : null,
        on && Platform.OS !== "android" ? { shadowColor: g.chipGlow, shadowOpacity: 1, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } } : null,
      ]}
    >
      {on ? (
        <>
          <LinearGradient colors={g.chipFace as unknown as [string, string, string]} locations={[0, 0.6, 1]} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={["rgba(255,255,255,0.5)", "rgba(255,255,255,0)"]} locations={[0, 0.5]} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={["rgba(20,40,110,0)", "rgba(20,40,110,0.30)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 6 }} />
        </>
      ) : (
        <LinearGradient colors={["rgba(255,255,255,0.08)", "rgba(255,255,255,0)"]} style={StyleSheet.absoluteFill} />
      )}
      {content}
    </PressScale>
  );
}

/** Small read-only badge: streak, hearts. */
export function Pill({ icon, value, color, testID, accessibilityLabel }: { icon: string; value: string | number; color?: string; testID?: string; accessibilityLabel?: string }) {
  const palette = usePalette();
  const g = useGlassTokens();
  const tint = color ?? palette.ink;
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={accessibilityLabel}
      style={{
        height: 34,
        borderRadius: 17,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: rgba(g.light, 0.07),
        borderWidth: 1,
        borderColor: rgba(g.light, 0.12),
        borderTopColor: rgba(g.light, 0.22),
      }}
    >
      <Text style={{ fontSize: 15, color: tint }}>{icon}</Text>
      <Text style={{ fontSize: 14, fontWeight: "700", color: tint }}>{value}</Text>
    </View>
  );
}

/** Mint progress track: inset track, glossy fill with a soft glow. */
export function GlassProgress({ pct, height = 8, testID, fill }: { pct: number; height?: number; testID?: string; fill?: ReactNode }) {
  const g = useGlassTokens();
  const radius = height / 2;
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <View testID={testID} style={{ height, borderRadius: radius, backgroundColor: g.trackBg, overflow: "hidden" }}>
      <LinearGradient colors={["rgba(0,0,0,0.40)", "rgba(0,0,0,0)"]} style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2 }} />
      {fill ?? (
        <View
          style={[
            { width: `${clamped}%`, height: "100%", borderRadius: radius, overflow: "hidden" },
            Platform.OS !== "android" ? { shadowColor: g.mintGlow, shadowOpacity: 0.55, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } } : null,
          ]}
        >
          <LinearGradient colors={g.barFace as unknown as [string, string, string]} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.6)" }} />
        </View>
      )}
    </View>
  );
}

const STAR = "M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z";

/** Four-point spark. Twinkles in a 1.7 s loop; static when Reduce Motion is on. */
export function Sparkle({ size = 14, color = "#FFD36B", delay = 0, style }: { size?: number; color?: string; delay?: number; style?: StyleProp<ViewStyle> }) {
  const { reduceMotion } = useA11y();
  const phase = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) {
      phase.value = 1;
      return;
    }
    phase.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 850, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 850, easing: Easing.inOut(Easing.sin) })), -1));
    return () => cancelAnimation(phase);
  }, [delay, phase, reduceMotion]);
  const animated = useAnimatedStyle(() => ({
    opacity: phase.value,
    transform: [{ scale: 0.4 + 0.6 * phase.value }, { rotate: `${phase.value * 25}deg` }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", width: size, height: size }, animated, style]}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d={STAR} fill={color} />
      </Svg>
    </Animated.View>
  );
}

export type { TextStyle };

/** Content card: layered glass with padded, gapped body. `style` applies to the outer surface, `inner` to the body. */
export function Card({
  children,
  testID,
  radius = 24,
  padding = 20,
  gap = 10,
  style,
  inner,
  flat = false,
}: {
  children: ReactNode;
  testID?: string;
  radius?: number;
  padding?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  inner?: StyleProp<ViewStyle>;
  /** Long lists: no gradients or shadow, so hundreds of rows mount cheaply. */
  flat?: boolean;
}) {
  return (
    <GlassSurface testID={testID} variant={flat ? "flat" : "content"} style={[{ borderRadius: radius }, style]}>
      <View style={[{ padding, gap }, inner]}>{children}</View>
    </GlassSurface>
  );
}
