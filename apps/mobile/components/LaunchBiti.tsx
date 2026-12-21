import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import Svg, { Circle, Ellipse, Line, Path } from "./svg";

/**
 * Biti for the launch screen, split into layers so eyes, mouth and antenna can move with plain
 * view transforms. At rest it is the same picture as assets/splash.png (scripts/render_biti_art.py).
 */

const NAVY = "#0A1628";
const INK = "#142033";
const CREAM = "#FDF3E2";
const PLATE = "#EEE0C6";
const CHEEK = "#EFBFA9";
const ANTENNA = "#B45309";

/** Vertical centre of the eyes and the foot of the antenna, as a share of the 120-unit box. */
const EYE_LINE = `${(55 / 120) * 100}%`;
const ANTENNA_FOOT = `${(29.5 / 120) * 100}%`;

export type BitiPose = {
  /** 1 = eyes open, 0 = shut. */
  eyes: SharedValue<number>;
  /** 0 = the resting smile, 1 = a wide one. */
  smile: SharedValue<number>;
  /** Antenna tilt in degrees. */
  wiggle: SharedValue<number>;
};

function Layer({ children }: { children: ReactNode }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 120 120">
      {children}
    </Svg>
  );
}

export function LaunchBiti({ size, eyes, smile, wiggle }: BitiPose & { size: number }) {
  const antennaStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${wiggle.value}deg` }] }));
  const openStyle = useAnimatedStyle(() => ({ opacity: eyes.value < 0.15 ? 0 : 1, transform: [{ scaleY: Math.max(eyes.value, 0.15) }] }));
  const shutStyle = useAnimatedStyle(() => ({ opacity: eyes.value < 0.15 ? 1 : 0 }));
  const restStyle = useAnimatedStyle(() => ({ opacity: 1 - smile.value }));
  const wideStyle = useAnimatedStyle(() => ({ opacity: smile.value }));
  const cheekStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + smile.value * 0.02 }] }));

  return (
    <View style={{ width: size, height: size }} accessible={false}>
      <Animated.View style={[styles.layer, { transformOrigin: `50% ${ANTENNA_FOOT}` }, antennaStyle]}>
        <Layer>
          <Line x1="60" y1="29.5" x2="60" y2="19.5" stroke={NAVY} strokeWidth="4.6" strokeLinecap="round" />
          <Circle cx="60" cy="18.8" r="5.4" fill={ANTENNA} stroke={INK} strokeWidth="1.8" />
        </Layer>
      </Animated.View>
      <View style={styles.layer}>
        <Layer>
          <Circle cx="28" cy="58" r="12.4" fill={CREAM} />
          <Circle cx="92" cy="58" r="12.4" fill={CREAM} />
          <Circle cx="28" cy="58" r="10.6" fill={NAVY} />
          <Circle cx="92" cy="58" r="10.6" fill={NAVY} />
          <Circle cx="28" cy="58" r="4.4" fill="#1A2C44" />
          <Circle cx="92" cy="58" r="4.4" fill="#1A2C44" />
          <Ellipse cx="60" cy="90.5" rx="20" ry="12.2" fill={INK} />
          <Ellipse cx="60" cy="90.5" rx="17.8" ry="10.4" fill={CREAM} />
          <Path d="M42 84 Q32 93 40 101" fill="none" stroke={NAVY} strokeWidth="10.4" strokeLinecap="round" />
          <Path d="M78 84 Q88 93 80 101" fill="none" stroke={NAVY} strokeWidth="10.4" strokeLinecap="round" />
          <Circle cx="60" cy="58" r="31.2" fill={INK} />
          <Circle cx="60" cy="58" r="28.6" fill={CREAM} />
          <Path d="M39 48 Q60 41.5 81 48" fill="none" stroke={PLATE} strokeWidth="2.4" strokeLinecap="round" />
        </Layer>
      </View>
      <Animated.View style={[styles.layer, { transformOrigin: "50% 57%" }, cheekStyle]}>
        <Layer>
          <Ellipse cx="41" cy="68.5" rx="6.4" ry="3.8" fill={CHEEK} />
          <Ellipse cx="79" cy="68.5" rx="6.4" ry="3.8" fill={CHEEK} />
        </Layer>
      </Animated.View>
      <Animated.View style={[styles.layer, { transformOrigin: `50% ${EYE_LINE}` }, openStyle]}>
        <Layer>
          {[45.5, 74.5].flatMap((x) => [
            <Circle key={`ring${x}`} cx={x} cy="55" r="12.4" fill={INK} />,
            <Circle key={`white${x}`} cx={x} cy="55" r="9.7" fill="#FFFFFF" />,
            <Circle key={`pupil${x}`} cx={x} cy="55.4" r="7.3" fill={INK} />,
            <Circle key={`glint${x}`} cx={x + 2.4} cy="52.8" r="2.7" fill="#FFFFFF" />,
            <Circle key={`spark${x}`} cx={x - 2.6} cy="57.8" r="1.15" fill="#FFFFFF" />,
          ])}
        </Layer>
      </Animated.View>
      <Animated.View style={[styles.layer, shutStyle]}>
        <Layer>
          <Path d="M35 54 Q45.5 62 56 54 M64 54 Q74.5 62 85 54" fill="none" stroke={INK} strokeWidth="3.4" strokeLinecap="round" />
        </Layer>
      </Animated.View>
      <Animated.View style={[styles.layer, restStyle]}>
        <Layer>
          <Path d="M48 73.5 Q60 81.5 72 73.5" fill="none" stroke={INK} strokeWidth="4.2" strokeLinecap="round" />
        </Layer>
      </Animated.View>
      <Animated.View style={[styles.layer, wideStyle]}>
        <Layer>
          <Path d="M46 72 Q60 89 74 72 Z" fill={INK} stroke={INK} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M53.5 79.6 Q60 76.4 66.5 79.6 Q60 83.6 53.5 79.6 Z" fill={CHEEK} />
        </Layer>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
});
