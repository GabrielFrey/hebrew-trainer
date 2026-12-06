import { memo } from "react";
<<<<<<< HEAD
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useGlassTilt } from "@/lib/glass-motion";
=======
>>>>>>> 6cd495dd8e6425bdcd701ae5242d99f256381cf7
import { StyleSheet } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "@/components/svg";
import { useA11y } from "@/lib/a11y";
import { useScheme } from "@/lib/theme";

/**
 * Three soft colour glows behind everything: gives the glass something to sit on.
 * Static and not scrolled. `boost` doubles the glow for the lesson-complete screen.
 * Increase Contrast keeps the surface flat.
 */
export const AmbientBackground = memo(function AmbientBackground({ boost = false }: { boost?: boolean }) {
  const dark = useScheme() === "dark";
  const { increaseContrast } = useA11y();
  const tilt = useGlassTilt();
  const drift = useAnimatedStyle(() => ({
    transform: [{ translateX: tilt.x.value * -28 }, { translateY: tilt.y.value * -28 }, { scale: 1.14 }],
  }));
  if (increaseContrast) return null;
  const k = boost ? 2 : 1;
  const mint = dark ? 0.2 * k : 0.1 * k;
  const blue = dark ? 0.18 * k : 0.1 * k;
  const mint2 = dark ? 0.15 * k : 0.08 * k;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, drift]}>
    <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill} testID="ambient-background">
      <Defs>
        <RadialGradient id="amb-a" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#5EEAD4" stopOpacity={mint} />
          <Stop offset="0.7" stopColor="#5EEAD4" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="amb-b" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#93B4F8" stopOpacity={blue} />
          <Stop offset="0.7" stopColor="#93B4F8" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="amb-c" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#5EEAD4" stopOpacity={mint2} />
          <Stop offset="0.7" stopColor="#5EEAD4" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx="96%" cy="6%" rx="70%" ry="34%" fill="url(#amb-a)" />
      <Ellipse cx="0%" cy="44%" rx="60%" ry="30%" fill="url(#amb-b)" />
      <Ellipse cx="100%" cy="82%" rx="70%" ry="30%" fill="url(#amb-c)" />
    </Svg>
    </Animated.View>
  );
});
