/**
 * Motion wrapper for the Biti mascot. The drawing in BitiMascot is never changed:
 * only its container moves. Reduce Motion holds a still pose (sparks stay visible, static).
 */
import { useIsFocused } from "expo-router";
import { type ReactNode, useEffect } from "react";
import { Platform, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { BitiMascot, type BitiMood } from "@/components/BitiMascot";
import { Sparkle } from "@/components/ui";
import { useA11y } from "@/lib/a11y";
import type { UiLang } from "@/lib/i18n";
import type { BitiLook } from "@/lib/biti-look";
import type { OutfitId } from "@/lib/outfits";

export type BitiState = "idle" | "select" | "correct" | "wrong" | "cheer" | "tap" | "milestone" | "listen" | "droop";

export function AnimatedBiti({
  mood = "idle",
  size = 88,
  lang = "en",
  state = "idle",
  nudge = 0,
  grounded = true,
  still = false,
  outfit,
  extras,
  look,
  held,
}: {
  mood?: BitiMood;
  size?: number;
  lang?: UiLang;
  state?: BitiState;
  /** Change this number to play a one-off nod (a choice was picked, a key was pressed). */
  nudge?: number;
  /** Soft contact shadow under the feet. */
  grounded?: boolean;
  /** Hold the pose, e.g. while scrolled off screen. */
  still?: boolean;
  /** Defaults to the outfit the learner wears; pass null for none or an id to dress this Biti. */
  outfit?: OutfitId | null;
  /** More outfits worn with `outfit`, in drawing order. */
  extras?: readonly OutfitId[];
  /** Defaults to the look the learner chose; pass one to give this Biti its own. */
  look?: BitiLook;
  /** Something Biti holds (a gift box), drawn in the same square and moving with the mascot. */
  held?: ReactNode;
}) {
  const { reduceMotion } = useA11y();
  // A tab screen that is not on top holds its pose: six mascots breathing at once cost frames on the visible one.
  const onScreen = useIsFocused() && !still;
  const y = useSharedValue(0);
  const x = useSharedValue(0);
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const rot = useSharedValue(0);
  const hop = useSharedValue(0);

  function reset() {
    cancelAnimation(y);
    cancelAnimation(x);
    cancelAnimation(sx);
    cancelAnimation(sy);
    cancelAnimation(rot);
    cancelAnimation(hop);
    hop.value = 0;
  }

  useEffect(() => {
    reset();
    if (reduceMotion || !onScreen) {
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
      // Squash, a small hop, and a happy wiggle on the way down.
      sx.value = withSequence(withTiming(1.08, { duration: 80 }), withTiming(0.95, { duration: 140 }), withSpring(1, { damping: 8, stiffness: 220 }));
      sy.value = withSequence(withTiming(0.88, { duration: 80 }), withTiming(1.07, { duration: 140 }), withSpring(1, { damping: 8, stiffness: 220 }));
      y.value = withSequence(withTiming(0, { duration: 80 }), withTiming(-size * 0.12, { duration: 140, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 150, easing: Easing.in(Easing.quad) }));
      rot.value = withSequence(withTiming(0, { duration: 80 }), withTiming(-5, { duration: 100 }), withTiming(5, { duration: 110 }), withSpring(0, { damping: 6, stiffness: 180 }));
    } else if (state === "listen" || state === "droop") {
      // "listen" stands still and attentive; "droop" sinks slowly, sighs once and stays low. No head shake: it is not a "no".
      const low = state === "droop";
      const settle = { duration: low ? 420 : 200, easing: ease };
      x.value = withTiming(0, settle);
      rot.value = withTiming(low ? -7 : 0, settle);
      y.value = withTiming(low ? size * 0.03 : 0, settle);
      sx.value = low ? withSequence(withTiming(1.05, settle), withTiming(1, { duration: 500, easing: ease }), withTiming(1.05, { duration: 700, easing: ease })) : withTiming(1, settle);
      sy.value = low ? withSequence(withTiming(0.92, settle), withTiming(0.98, { duration: 500, easing: ease }), withTiming(0.92, { duration: 700, easing: ease })) : withTiming(1, settle);
    } else if (state === "milestone") {
      // Crouch, leap with a full spin, land with a squash, rest, repeat.
      const up = size * 0.3;
      y.value = withRepeat(withSequence(withTiming(size * 0.03, { duration: 160 }), withTiming(-up, { duration: 380, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 340, easing: Easing.in(Easing.quad) }), withTiming(0, { duration: 920 })), -1);
      rot.value = withRepeat(withSequence(withTiming(0, { duration: 160 }), withTiming(360, { duration: 720, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 0 }), withTiming(0, { duration: 920 })), -1);
      sx.value = withRepeat(withSequence(withTiming(1.1, { duration: 160 }), withTiming(0.94, { duration: 380 }), withTiming(1.12, { duration: 340 }), withSpring(1, { damping: 7, stiffness: 200 }), withTiming(1, { duration: 700 })), -1);
      sy.value = withRepeat(withSequence(withTiming(0.88, { duration: 160 }), withTiming(1.08, { duration: 380 }), withTiming(0.88, { duration: 340 }), withSpring(1, { damping: 7, stiffness: 200 }), withTiming(1, { duration: 700 })), -1);
      x.value = 0;
    }
    return reset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, reduceMotion, size, onScreen]);

  // One-off nod: down, up, settle, with a small squash.
  useEffect(() => {
    if (!nudge || reduceMotion) return;
    const nod = size * 0.04;
    y.value = withSequence(withTiming(nod, { duration: 70 }), withTiming(-nod * 1.5, { duration: 100 }), withTiming(0, { duration: 90 }));
    sx.value = withSequence(withTiming(1.04, { duration: 90 }), withTiming(1, { duration: 170 }));
    sy.value = withSequence(withTiming(0.95, { duration: 90 }), withTiming(1, { duration: 170 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nudge]);

  // Idle life: every few seconds Biti looks around, hops or wiggles. Rotation, x and `hop` only,
  // so the breathing loop on y and the scale keeps running underneath.
  useEffect(() => {
    if (state !== "idle" || reduceMotion || !onScreen) return;
    let timer: ReturnType<typeof setTimeout>;
    let n = 0;
    const play = () => {
      const pick = n++ % 3;
      if (pick === 0) {
        rot.value = withSequence(withTiming(-5, { duration: 380, easing: Easing.inOut(Easing.sin) }), withTiming(5, { duration: 700, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 380, easing: Easing.inOut(Easing.sin) }));
        x.value = withSequence(withTiming(-size * 0.025, { duration: 380 }), withTiming(size * 0.025, { duration: 700 }), withTiming(0, { duration: 380 }));
      } else if (pick === 1) {
        hop.value = withSequence(withTiming(-size * 0.09, { duration: 170, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 190, easing: Easing.in(Easing.quad) }), withTiming(-size * 0.04, { duration: 130, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 140, easing: Easing.in(Easing.quad) }));
      } else {
        rot.value = withSequence(withTiming(-4, { duration: 80 }), withTiming(4, { duration: 120 }), withTiming(-3, { duration: 110 }), withTiming(3, { duration: 110 }), withTiming(0, { duration: 100 }));
      }
      timer = setTimeout(play, 3200 + Math.random() * 3800);
    };
    timer = setTimeout(play, 2200 + Math.random() * 2000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, reduceMotion, size, onScreen]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value + hop.value }, { rotate: `${rot.value}deg` }, { scaleX: sx.value }, { scaleY: sy.value }],
    transformOrigin: "50% 92%",
  }));
  const sparks = state === "correct" || state === "cheer" || state === "milestone";
  const big = state === "milestone";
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
      {/* The shadow follows the mascot's outline, which iOS can only render from pixels. Rasterised once on a static
          inner layer, the bob and squash animate a bitmap instead of re-rendering the shadow off-screen every frame. */}
      <Animated.View style={[{ width: size, height: size }, animated]}>
        <View shouldRasterizeIOS={Platform.OS === "ios"} style={[{ width: size, height: size }, shadowStyle]}>
          <BitiMascot mood={mood} size={size} lang={lang} outfit={outfit} extras={extras} look={look} />
        </View>
        {held}
      </Animated.View>
      {sparks ? (
        <>
          <Sparkle size={Math.max(10, size * 0.18)} color="#FFD36B" delay={0} style={{ top: size * 0.04, left: -size * 0.04 }} />
          <Sparkle size={Math.max(10, size * 0.14)} color="#5EEAD4" delay={600} style={{ top: -size * 0.02, right: size * 0.02 }} />
          <Sparkle size={Math.max(10, size * 0.12)} color="#FFD36B" delay={1100} style={{ top: size * 0.38, right: -size * 0.06 }} />
          {big ? (
            <>
              <Sparkle size={Math.max(10, size * 0.16)} color="#F472B6" delay={300} style={{ top: size * 0.3, left: -size * 0.1 }} />
              <Sparkle size={Math.max(10, size * 0.13)} color="#A78BFA" delay={800} style={{ top: -size * 0.06, left: size * 0.3 }} />
              <Sparkle size={Math.max(10, size * 0.15)} color="#5EEAD4" delay={1400} style={{ top: size * 0.6, right: -size * 0.08 }} />
              <Sparkle size={Math.max(10, size * 0.11)} color="#FFD36B" delay={1700} style={{ top: size * 0.62, left: -size * 0.06 }} />
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
