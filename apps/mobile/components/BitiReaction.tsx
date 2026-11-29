import { useEffect, useRef } from "react";
import { Animated } from "react-native";
import { BitiMascot } from "@/components/BitiMascot";
import { useA11y } from "@/lib/a11y";
import type { UiLang } from "@/lib/i18n";

/**
 * Short reaction on the feedback sheet. The existing mascot drawing is only transformed:
 * a correct answer bobs and sways, a wrong answer shakes its head. Reduce Motion holds a still pose.
 */
export function BitiReaction({ correct, lang }: { correct: boolean; lang: UiLang }) {
  const { reduceMotion } = useA11y();
  const motion = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      motion.setValue(0);
      return;
    }
    motion.setValue(0);
    const play = Animated.sequence([
      Animated.timing(motion, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(motion, { toValue: -1, duration: 220, useNativeDriver: true }),
      Animated.timing(motion, { toValue: 0.55, duration: 180, useNativeDriver: true }),
      Animated.timing(motion, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]);
    play.start();
    return () => play.stop();
  }, [correct, motion, reduceMotion]);

  const rotate = motion.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: correct ? ["-8deg", "0deg", "8deg"] : ["-12deg", "0deg", "12deg"],
  });
  const translateY = motion.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: correct ? [0, 0, -10] : [2, 0, 2],
  });

  return (
    <Animated.View testID={correct ? "biti-cheer" : "biti-sorry"} style={{ alignSelf: "center", transform: [{ translateY }, { rotate }] }}>
      <BitiMascot mood={correct ? "happy" : "sad"} size={72} lang={lang} />
    </Animated.View>
  );
}
