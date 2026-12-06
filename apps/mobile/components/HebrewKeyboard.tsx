import { Pressable, Text, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { useGlassTokens, usePalette } from "@/lib/theme";

const ROWS = [
  ["ק", "ר", "א", "ט", "ו", "ן", "ם", "פ"],
  ["ש", "ד", "ג", "כ", "ע", "י", "ח", "ל", "ך", "ף"],
  ["ז", "ס", "ב", "ה", "נ", "מ", "צ", "ת", "ץ"],
];

const NIQQUD = [
  { mark: "\u05B0", name: "shva" },
  { mark: "\u05B8", name: "qamats" },
  { mark: "\u05B7", name: "patah" },
  { mark: "\u05B5", name: "tsere" },
  { mark: "\u05B6", name: "segol" },
  { mark: "\u05B4", name: "hiriq" },
  { mark: "\u05B9", name: "holam" },
  { mark: "\u05BB", name: "qubuts" },
  { mark: "\u05BC", name: "dagesh" },
];

export function HebrewKeyboard({
  value,
  onChange,
  niqqud = false,
  disabled = false,
  preview = true,
  compact = false,
}: {
  value: string;
  onChange: (next: string) => void;
  niqqud?: boolean;
  disabled?: boolean;
  /** Show the typed text above the keys (off when the screen has its own input field). */
  preview?: boolean;
  /** Shorter keys so the board still fits above the check button on a small phone. */
  compact?: boolean;
}) {
  const palette = usePalette();
  const glass = useGlassTokens();
  const { lang } = useAuth();
  // Keys share each row (like a system keyboard) so a full row fits a phone without wrapping.
  const keyStyle = {
    flex: 1,
    maxWidth: 52,
    minHeight: compact ? 42 : 52,
    borderRadius: 13,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: glass.rowBorder,
    backgroundColor: glass.cardFill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingVertical: 6,
  };
  return (
    <View testID="hebrew-keyboard" style={{ gap: compact ? 4 : 8 }} {...({ dir: "rtl" } as object)}>
      {preview ? (
      <View
        testID="keyboard-preview"
        style={{
          minHeight: 52,
          borderRadius: 16,
          borderWidth: 1.5,
          borderColor: glass.rowBorder,
          backgroundColor: glass.cardFill,
          paddingHorizontal: 12,
          justifyContent: "center",
        }}
      >
        <Text
          accessibilityLanguage="he"
          style={{ fontSize: 28, lineHeight: 44, writingDirection: "rtl", textAlign: "right", color: palette.ink }}
          {...({ lang: "he", dir: "rtl" } as object)}
        >
          {value || "…"}
        </Text>
      </View>
      ) : null}
      {ROWS.map((row) => (
        <View key={row.join("")} style={{ flexDirection: "row", justifyContent: "center", gap: 4 }}>
          {row.map((ch) => (
            <Pressable
              key={ch}
              testID={`key-${ch}`}
              accessibilityRole="button"
              accessibilityLabel={ch}
              accessibilityLanguage="he"
              disabled={disabled}
              onPress={() => onChange(value + ch)}
              style={keyStyle}
              {...({ lang: "he" } as object)}
            >
              <Text style={{ fontSize: 22, color: palette.ink, fontFamily: "NotoSansHebrew_400Regular" }} {...({ lang: "he" } as object)}>
                {ch}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
      {niqqud ? (
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 4 }}>
          {NIQQUD.map((n) => (
            <Pressable
              key={n.name}
              testID={`key-niqqud-${n.name}`}
              accessibilityRole="button"
              accessibilityLabel={n.name}
              disabled={disabled}
              onPress={() => onChange(value + n.mark)}
              style={[keyStyle, { backgroundColor: glass.trackBg }]}
            >
              <Text style={{ fontSize: 18, color: palette.ink }} {...({ lang: "he" } as object)}>
                א{n.mark}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 6 }}>
        <Pressable testID="key-space" accessibilityRole="button" accessibilityLabel={t(lang, "keyboard.space")} onPress={() => onChange(value + " ")} style={[keyStyle, { flex: 4, maxWidth: undefined }]}>
          <Text style={{ color: palette.ink }}>{t(lang, "keyboard.space")}</Text>
        </Pressable>
        <Pressable testID="key-backspace" accessibilityRole="button" accessibilityLabel={t(lang, "keyboard.backspace")} onPress={() => onChange(value.slice(0, -1))} style={[keyStyle, { maxWidth: undefined }]}>
          <Text style={{ color: palette.ink }}>⌫</Text>
        </Pressable>
        <Pressable testID="key-clear" accessibilityRole="button" accessibilityLabel={t(lang, "keyboard.clear")} onPress={() => onChange("")} style={[keyStyle, { flex: 1.6, maxWidth: undefined }]}>
          <Text style={{ color: palette.ink }}>{t(lang, "keyboard.clear")}</Text>
        </Pressable>
      </View>
    </View>
  );
}
