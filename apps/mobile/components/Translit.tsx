import { Text, type TextStyle } from "react-native";
import { translitOf } from "@/lib/translit";
import { usePalette } from "@/lib/theme";

/** Latin reading of a Hebrew string; renders nothing when it is hidden or cannot be derived safely. */
export function Translit({
  he,
  text,
  show = true,
  align,
  style,
  testID,
}: {
  he?: string | null;
  /** A stored transliteration; takes precedence over deriving one from `he`. */
  text?: string | null;
  show?: boolean;
  align?: "left" | "right" | "center";
  style?: TextStyle;
  testID?: string;
}) {
  const palette = usePalette();
  if (!show) return null;
  const value = text || translitOf(he);
  if (!value) return null;
  return (
    <Text
      testID={testID}
      accessibilityLanguage="en"
      style={[{ color: palette.inkSoft, fontSize: 15, lineHeight: 22, fontStyle: "italic", textAlign: align }, style]}
      {...({ lang: "en", dir: "ltr" } as object)}
    >
      {value}
    </Text>
  );
}
