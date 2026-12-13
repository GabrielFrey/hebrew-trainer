import { Pressable, Text, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { useGlassTokens, usePalette } from "@/lib/theme";

/**
 * A short keyboard for the first levels: only the letters of the answer and a few others, right to left.
 * A tile can be tapped more than once. The full keyboard stays one tap away.
 */
export function LetterTiles({
  letters,
  value,
  onChange,
  space,
  onFullKeyboard,
}: {
  letters: string[];
  value: string;
  onChange: (next: string) => void;
  /** The answer has more than one word. */
  space: boolean;
  onFullKeyboard: () => void;
}) {
  const palette = usePalette();
  const glass = useGlassTokens();
  const { lang } = useAuth();
  const keyStyle = {
    minWidth: 48,
    minHeight: 52,
    borderRadius: 13,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: glass.rowBorder,
    backgroundColor: glass.cardFill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingHorizontal: 12,
  };
  return (
    <View testID="letter-tiles" style={{ gap: 8 }} {...({ dir: "rtl" } as object)}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, direction: "rtl" }}>
        {letters.map((ch) => (
          <Pressable key={ch} testID={`key-${ch}`} accessibilityRole="button" accessibilityLabel={ch} accessibilityLanguage="he" onPress={() => onChange(value + ch)} style={keyStyle} {...({ lang: "he" } as object)}>
            <Text style={{ fontSize: 26, color: palette.ink, fontFamily: "NotoSansHebrew_400Regular" }} {...({ lang: "he" } as object)}>
              {ch === "ּ" ? "אּ" : ch}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>
        {space ? (
          <Pressable testID="key-space" accessibilityRole="button" accessibilityLabel={t(lang, "keyboard.space")} onPress={() => onChange(value + " ")} style={[keyStyle, { flex: 2 }]}>
            <Text style={{ color: palette.ink }}>{t(lang, "keyboard.space")}</Text>
          </Pressable>
        ) : null}
        <Pressable testID="key-backspace" accessibilityRole="button" accessibilityLabel={t(lang, "keyboard.backspace")} onPress={() => onChange(value.slice(0, -1))} style={keyStyle}>
          <Text style={{ color: palette.ink }}>⌫</Text>
        </Pressable>
      </View>
      <Pressable testID="key-full" accessibilityRole="button" onPress={onFullKeyboard} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ textAlign: "center", color: palette.inkSoft, fontWeight: "700" }}>{t(lang, "keyboard.full")}</Text>
      </Pressable>
    </View>
  );
}
