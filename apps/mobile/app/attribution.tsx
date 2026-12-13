import { router } from "expo-router";
import { Platform, Pressable, ScrollView, Text } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";
import { useSideInsets } from "@/lib/from-left";

/** In-app attribution. Lists only what this build actually ships. Pending imports are not included. */
export default function Attribution() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const { lang } = useAuth();
  return (
    <ScrollView
      testID="attribution"
      contentContainerStyle={{
        paddingTop: topInset + 20,
        paddingBottom: bottomInset + 32,
        paddingLeft: 24 + side.left,
        paddingRight: 24 + side.right,
        gap: 16,
        backgroundColor: palette.sand,
      }}
    >
      <Pressable testID="attribution-back" accessibilityRole="button" accessibilityLabel={t(lang, "privacy.back")} onPress={() => router.back()} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ color: palette.indigo, fontSize: 17 }}>{t(lang, "privacy.back")}</Text>
      </Pressable>
      <Text style={{ fontSize: 32, lineHeight: 40, fontWeight: "700", color: palette.ink }}>{t(lang, "attribution.title")}</Text>
      <Text style={{ color: palette.ink, fontSize: 17, lineHeight: 26 }}>{t(lang, "attribution.body")}</Text>
    </ScrollView>
  );
}
