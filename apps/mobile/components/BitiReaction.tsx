import { AnimatedBiti } from "@/components/AnimatedBiti";
import { BitiMascot } from "@/components/BitiMascot";
import { useA11y } from "@/lib/a11y";
import type { UiLang } from "@/lib/i18n";
import { View } from "react-native";

/**
 * Short reaction on the feedback sheet. The existing mascot drawing is only transformed
 * (see AnimatedBiti): a correct answer squats, jumps and sparkles, a wrong answer shakes its head.
 * Reduce Motion holds a still pose.
 */
export function BitiReaction({ correct, lang, size = 72 }: { correct: boolean; lang: UiLang; size?: number }) {
  const { reduceMotion } = useA11y();
  return (
    <View testID={correct ? "biti-cheer" : "biti-sorry"} style={{ alignSelf: "center" }}>
      {reduceMotion ? (
        <BitiMascot mood={correct ? "happy" : "sad"} size={size} lang={lang} />
      ) : (
        <AnimatedBiti mood={correct ? "happy" : "sad"} state={correct ? "correct" : "wrong"} size={size} lang={lang} />
      )}
    </View>
  );
}
