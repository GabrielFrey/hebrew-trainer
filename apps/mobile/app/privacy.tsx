import { router } from "expo-router";
import { Platform, Pressable, ScrollView, Text } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { ScreenTitle } from "@/components/ScreenTitle";
import { SupportLink } from "@/components/SupportLink";
import { usePalette } from "@/lib/theme";
import { useSideInsets } from "@/lib/from-left";

const UPDATED = "2026-12-20";

export default function Privacy() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const { lang } = useAuth();
  const block = { color: palette.ink, fontSize: 16, lineHeight: 24 };
  return (
    <ScrollView
      testID="privacy"
      contentContainerStyle={{
        paddingTop: topInset + 20,
        paddingBottom: bottomInset + 32,
        paddingLeft: 24 + side.left,
        paddingRight: 24 + side.right,
        gap: 16,
        backgroundColor: palette.sand,
      }}
    >
      {/* Smaller than other titles so the one long word fits on a line in every language. */}
      <ScreenTitle size={28}>{t(lang, "privacy.title")}</ScreenTitle>
      <Text style={{ color: palette.inkSoft }}>{t(lang, "privacy.updated", { date: UPDATED })}</Text>
      <Text style={block}>{t(lang, "privacy.intro")}</Text>
      <Text style={block}>{t(lang, "privacy.device")}</Text>
      <Text style={block}>{t(lang, "privacy.network")}</Text>
      <Text style={block}>{t(lang, "privacy.account")}</Text>
      <Text style={block}>{t(lang, "privacy.visible")}</Text>
      <Text style={block}>{t(lang, "privacy.delete")}</Text>
      <Text style={block}>{t(lang, "privacy.analytics")}</Text>
      <Text style={block}>{t(lang, "privacy.children")}</Text>
      <Text style={block}>{t(lang, "privacy.contact")}</Text>
      <SupportLink lang={lang} />
      <Pressable
        testID="privacy-back"
        accessibilityRole="button"
        accessibilityLabel={t(lang, "privacy.back")}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start", paddingHorizontal: 4 }}
      >
        <Text style={{ color: palette.indigo, fontWeight: "600" }}>{t(lang, "privacy.back")}</Text>
      </Pressable>
    </ScrollView>
  );
}
