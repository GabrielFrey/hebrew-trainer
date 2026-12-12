import { Pressable, Text } from "react-native";
import { hasAudio, playAudio } from "@/lib/audio";
import { t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

/** Rate for the long-press "slow" playback. */
export const SLOW_RATE = 0.7;

/** Speaker button for a bundled pronunciation clip: tap plays it, long press plays it slowly. Renders nothing without a clip. */
export function AudioButton({ he, lang, size = 44 }: { he: string | null | undefined; lang: UiLang; size?: number }) {
  const palette = usePalette();
  if (!he || !hasAudio(he)) return null;
  return (
    <Pressable
      testID="audio-play"
      accessibilityRole="button"
      accessibilityLabel={t(lang, "audio.play")}
      accessibilityHint={t(lang, "audio.slowHint")}
      onPress={() => void playAudio(he)}
      onLongPress={() => void playAudio(he, SLOW_RATE)}
      delayLongPress={350}
      hitSlop={6}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: palette.indigo, alignItems: "center", justifyContent: "center" }}
    >
      <Text style={{ color: palette.paper, fontSize: size * 0.45 }}>🔊</Text>
    </Pressable>
  );
}
