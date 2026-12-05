import { Text, type TextStyle } from "react-native";
import { useAuth } from "@/lib/auth";
import { translitOf } from "@/lib/translit";
import { adaptTranslit } from "@/lib/translit-lang";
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
  const { lang } = useAuth();
  if (!show) return null;
  const value = adaptTranslit(lang, text || translitOf(he));
  if (!value) return null;
  return (
    <Text
      testID={testID}
      accessibilityLanguage={lang === "uk" || lang === "ru" ? lang : "en"}
      style={[{ color: palette.inkSoft, fontSize: 15, lineHeight: 22, fontStyle: "italic", textAlign: align }, style]}
      {...({ lang: lang === "uk" || lang === "ru" ? lang : "en", dir: "ltr" } as object)}
    >
      {value}
    </Text>
  );
}
