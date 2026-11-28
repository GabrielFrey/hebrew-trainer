import { useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { onStorageHealth, storageHealth } from "@/lib/storage";
import { t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

/** Shown only when the device refused to save progress. */
export function StorageBanner({ lang }: { lang: UiLang }) {
  const palette = usePalette();
  const health = useSyncExternalStore(onStorageHealth, storageHealth, storageHealth);
  if (health.ok) return null;
  return (
    <View testID="storage-banner" accessibilityRole="alert" style={{ marginHorizontal: 12, marginTop: 8, padding: 12, borderRadius: 16, backgroundColor: palette.incorrectBg, borderWidth: 1, borderColor: palette.pomegranate }}>
      <Text style={{ color: palette.ink, fontSize: 14, lineHeight: 20 }}>{t(lang, "states.saveFailed")}</Text>
    </View>
  );
}
