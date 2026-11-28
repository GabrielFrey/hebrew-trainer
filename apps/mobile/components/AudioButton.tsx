import { Pressable, Text } from "react-native";
import { hasAudio, playAudio } from "@/lib/audio";
import { t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

/** Speaker button for a recorded native-speaker clip. Renders nothing when there is no recording (always, in 1.0). */
export function AudioButton({ he, lang, size = 44 }: { he: string | null | undefined; lang: UiLang; size?: number }) {
  const palette = usePalette();
  if (!he || !hasAudio(he)) return null;
  return (
    <Pressable
      testID="audio-play"
      accessibilityRole="button"
      accessibilityLabel={t(lang, "audio.play")}
      onPress={() => void playAudio(he)}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: palette.indigo, alignItems: "center", justifyContent: "center" }}
    >
      <Text style={{ color: palette.paper, fontSize: size * 0.45 }}>🔊</Text>
    </Pressable>
  );
}
