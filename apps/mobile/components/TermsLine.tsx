import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

/** "By continuing, you accept the terms", with the terms one tap away. Shown wherever an account or a public name is made. */
export function TermsLine({ lang }: { lang: UiLang }) {
  const palette = usePalette();
  return (
    <View>
      <Text style={{ color: palette.inkSoft, fontSize: 14, lineHeight: 20 }}>{t(lang, "social.terms.accept")}</Text>
      <Pressable testID="terms-link" accessibilityRole="link" onPress={() => router.push("/terms")} style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
        <Text style={{ color: palette.indigo, fontSize: 15, fontWeight: "600" }}>{t(lang, "social.terms.title")}</Text>
      </Pressable>
    </View>
  );
}
