/**
 * Motion wrapper for the Biti mascot. The drawing in BitiMascot is never changed:
 * only its container moves. Reduce Motion holds a still pose (sparks stay visible, static).
 */
import { useEffect } from "react";
import { Platform, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { BitiMascot, type BitiMood } from "@/components/BitiMascot";
import { Sparkle } from "@/components/ui";
import { useA11y } from "@/lib/a11y";
import type { UiLang } from "@/lib/i18n";

export type BitiState = "idle" | "select" | "correct" | "wrong" | "cheer" | "tap";

export function AnimatedBiti({
  mood = "idle",
  size = 88,
  lang = "en",
  state = "idle",
  nudge = 0,
  grounded = true,
}: {
  mood?: BitiMood;
  size?: number;
  lang?: UiLang;
  state?: BitiState;
  /** Change this number to play a one-off nod (a choice was picked, a key was pressed). */
  nudge?: number;
  /** Soft contact shadow under the feet. */
  grounded?: boolean;
}) {
  const { reduceMotion } = useA11y();
  const y = useSharedValue(0);
  const x = useSharedValue(0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const rot = useSharedValue(0);

  function reset() {
    cancelAnimation(y);
    cancelAnimation(x);
    cancelAnimation(sx);
    cancelAnimation(sy);
    cancelAnimation(rot);
  }

  useEffect(() => {
    reset();
    if (reduceMotion) {
      y.value = 0;
      x.value = 0;
      sx.value = 1;
      sy.value = 1;
      rot.value = 0;
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    if (state === "idle") {
      y.value = withRepeat(withSequence(withTiming(-2, { duration: 1900, easing: ease }), withTiming(0, { duration: 1900, easing: ease })), -1);
      sx.value = withRepeat(withSequence(withTiming(1.018, { duration: 1900, easing: ease }), withTiming(1, { duration: 1900, easing: ease })), -1);
      sy.value = withRepeat(withSequence(withTiming(0.982, { duration: 1900, easing: ease }), withTiming(1, { duration: 1900, easing: ease })), -1);
      rot.value = withTiming(0, { duration: 200 });
      x.value = withTiming(0, { duration: 200 });
    } else if (state === "correct") {
      const up = size * 0.19;
      sx.value = withSequence(withTiming(1.07, { duration: 110 }), withTiming(0.94, { duration: 150 }), withTiming(1, { duration: 160 }), withTiming(1.06, { duration: 110 }), withSpring(1, { damping: 8, stiffness: 200 }));
      sy.value = withSequence(withTiming(0.92, { duration: 110 }), withTiming(1.08, { duration: 150 }), withTiming(1, { duration: 160 }), withTiming(0.93, { duration: 110 }), withSpring(1, { damping: 8, stiffness: 200 }));
      y.value = withSequence(withTiming(0, { duration: 110 }), withTiming(-up, { duration: 150, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) }), withTiming(0, { duration: 110 }), withTiming(0, { duration: 200 }));
      rot.value = withSequence(withTiming(0, { duration: 110 }), withTiming(-4, { duration: 150 }), withTiming(0, { duration: 160 }), withTiming(3, { duration: 110 }), withSpring(0, { damping: 6, stiffness: 160 }));
      x.value = 0;
    } else if (state === "wrong") {
      rot.value = withSequence(withTiming(-9, { duration: 90 }), withTiming(8, { duration: 130 }), withTiming(-6, { duration: 130 }), withTiming(4, { duration: 120 }), withTiming(-2, { duration: 110 }), withTiming(0, { duration: 120 }));
      x.value = withSequence(withTiming(-3, { duration: 90 }), withTiming(3, { duration: 130 }), withTiming(-2, { duration: 130 }), withTiming(2, { duration: 120 }), withTiming(0, { duration: 230 }));
      y.value = 0;
      sx.value = 1;
      sy.value = 1;
    } else if (state === "cheer") {
      const hop = size * 0.12;
      const hop2 = size * 0.07;
      y.value = withRepeat(withSequence(withTiming(-hop, { duration: 440, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 440, easing: Easing.in(Easing.quad) }), withTiming(-hop2, { duration: 380, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 380, easing: Easing.in(Easing.quad) }), withTiming(0, { duration: 560 })), -1);
      rot.value = withRepeat(withSequence(withTiming(-3, { duration: 440 }), withTiming(3, { duration: 440 }), withTiming(-2, { duration: 380 }), withTiming(2, { duration: 380 }), withTiming(0, { duration: 560 })), -1);
      sx.value = 1;
      sy.value = 1;
    } else if (state === "tap") {
      sx.value = withSequence(withTiming(0.94, { duration: 90 }), withSpring(1, { damping: 10, stiffness: 240 }));
      sy.value = withSequence(withTiming(0.94, { duration: 90 }), withSpring(1, { damping: 10, stiffness: 240 }));
    }
    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, reduceMotion, size]);

  // One-off nod: down, up, settle, with a small squash.
  useEffect(() => {
    if (!nudge || reduceMotion) return;
    const nod = size * 0.04;
    y.value = withSequence(withTiming(nod, { duration: 70 }), withTiming(-nod * 1.5, { duration: 100 }), withTiming(0, { duration: 90 }));
    sx.value = withSequence(withTiming(1.04, { duration: 90 }), withTiming(1, { duration: 170 }));
    sy.value = withSequence(withTiming(0.95, { duration: 90 }), withTiming(1, { duration: 170 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nudge]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${rot.value}deg` }, { scaleX: sx.value }, { scaleY: sy.value }],
    transformOrigin: "50% 92%",
  }));
  const sparks = state === "correct" || state === "cheer";
  const shadowStyle =
    Platform.OS === "ios" ? { shadowColor: "#000", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.45, shadowRadius: 8 } : null;
  return (
    <View style={{ width: size, height: size }}>
      {grounded ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: size * 0.02,
            left: size * 0.2,
            right: size * 0.2,
            height: size * 0.09,
            borderRadius: size,
            backgroundColor: state === "cheer" ? "rgba(94, 234, 212, 0.40)" : "rgba(0, 0, 0, 0.35)",
          }}
        />
      ) : null}
      <Animated.View style={[{ width: size, height: size }, shadowStyle, animated]}>
        <BitiMascot mood={mood} size={size} lang={lang} />
      </Animated.View>
      {sparks ? (
        <>
          <Sparkle size={Math.max(10, size * 0.18)} color="#FFD36B" delay={0} style={{ top: size * 0.04, left: -size * 0.04 }} />
          <Sparkle size={Math.max(10, size * 0.14)} color="#5EEAD4" delay={600} style={{ top: -size * 0.02, right: size * 0.02 }} />
          <Sparkle size={Math.max(10, size * 0.12)} color="#FFD36B" delay={1100} style={{ top: size * 0.38, right: -size * 0.06 }} />
        </>
      ) : null}
    </View>
  );
}
