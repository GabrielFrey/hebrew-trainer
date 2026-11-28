import { Text, type TextStyle } from "react-native";
import { usePalette } from "@/lib/theme";

/** Vowel points and cantillation; maqaf (U+05BE) and sof pasuq (U+05C3) are punctuation and stay. */
const POINTS = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g;

/** Text with niqqud removed for display (keeps maqaf and sof pasuq). */
export function withoutPoints(text: string): string {
  return text.replace(POINTS, "");
}

export function HebrewText({
  children,
  pointed,
  showNiqqud = true,
  style,
  testID,
}: {
  children: string;
  pointed?: string | null;
  showNiqqud?: boolean;
  style?: TextStyle;
  testID?: string;
}) {
  // Pointed text passed as children (dialogue lines, verses) must also honour the niqqud toggle.
  const palette = usePalette();
  const text = showNiqqud ? pointed || children : withoutPoints(children);
  return (
    <Text
      testID={testID}
      accessibilityLanguage="he"
      allowFontScaling
      style={[
        {
          fontFamily: "NotoSansHebrew_400Regular",
          fontSize: 28,
          lineHeight: 46,
          writingDirection: "rtl",
          textAlign: "right",
          color: palette.ink,
        },
        style,
      ]}
      {...({ lang: "he", dir: "rtl" } as object)}
    >
      {text}
    </Text>
  );
}
