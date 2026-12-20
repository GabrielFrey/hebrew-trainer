import Constants from "expo-constants";
import { Linking, Pressable, Text } from "react-native";
import { t, type UiLang } from "@/lib/i18n";
import { SUPPORT_EMAIL, supportMailto } from "@/lib/support";
import { usePalette } from "@/lib/theme";

/** Opens a new email to support. The address stays visible and selectable when no mail app is set up. */
export function SupportLink({ lang, testID = "support-link" }: { lang: UiLang; testID?: string }) {
  const palette = usePalette();
  const version = Constants.expoConfig?.version;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`${t(lang, "social.support.write")}: ${SUPPORT_EMAIL}`}
      onPress={() => void Linking.openURL(supportMailto(version)).catch(() => undefined)}
      style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
    >
      <Text style={{ color: palette.indigo, fontWeight: "600", fontSize: 16 }}>{t(lang, "social.support.write")}</Text>
      <Text selectable style={{ color: palette.inkSoft, fontSize: 14 }}>
        {SUPPORT_EMAIL}
      </Text>
    </Pressable>
  );
}
