/**
 * The large Biti of the speaking tasks: listens (leans with the loudness of the voice), nods at each word it
 * recognises, is glad when the phrase was understood and sad when it was not. Same mascot drawing, only moved.
 */
import { useWindowDimensions, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { AnimatedBiti } from "@/components/AnimatedBiti";
import { useA11y } from "@/lib/a11y";
import type { UiLang } from "@/lib/i18n";
import { speakingBitiSize, type SpeakingFace } from "@/lib/speaking-biti";

export function SpeakingBiti({ face, volume, nods, lang }: { face: SpeakingFace; volume: SharedValue<number>; nods: number; lang: UiLang }) {
  const { reduceMotion } = useA11y();
  const size = speakingBitiSize(useWindowDimensions().height);
  const lean = useAnimatedStyle(() => ({
    transform: reduceMotion ? [] : [{ rotate: `${volume.value * 5}deg` }, { scale: 1 + volume.value * 0.07 }],
    transformOrigin: "50% 92%",
  }));
  // The drawing leaves empty bands above the antenna and below the feet: give most of that room back.
  return (
    <View testID={`speaking-biti-${face.mood}`} style={{ alignSelf: "center", marginTop: -size * 0.04, marginBottom: -size * 0.1 }}>
      <Animated.View style={lean}>
        <AnimatedBiti mood={face.mood} state={face.state} nudge={nods} size={size} grounded={false} lang={lang} />
      </Animated.View>
    </View>
  );
}
