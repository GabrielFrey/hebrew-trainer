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

/** Rules for accounts, friends and leagues (App Store guideline 1.2). */
export default function Terms() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const { lang } = useAuth();
  const block = { color: palette.ink, fontSize: 16, lineHeight: 24 };
  return (
    <ScrollView
      testID="terms"
      contentContainerStyle={{
        paddingTop: topInset + 20,
        paddingBottom: bottomInset + 32,
        paddingLeft: 24 + side.left,
        paddingRight: 24 + side.right,
        gap: 16,
        backgroundColor: palette.sand,
      }}
    >
      <ScreenTitle size={28}>{t(lang, "social.terms.title")}</ScreenTitle>
      <Text style={{ color: palette.inkSoft }}>{t(lang, "privacy.updated", { date: UPDATED })}</Text>
      <Text style={block}>{t(lang, "social.terms.intro")}</Text>
      <Text style={block}>{t(lang, "social.terms.conduct")}</Text>
      <Text style={block}>{t(lang, "social.terms.fair")}</Text>
      <Text style={block}>{t(lang, "social.terms.moderation")}</Text>
      <Text style={block}>{t(lang, "social.terms.account")}</Text>
      <Text style={block}>{t(lang, "social.terms.content")}</Text>
      <Text style={block}>{t(lang, "privacy.contact")}</Text>
      <SupportLink lang={lang} />
      <Pressable
        testID="terms-back"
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
