import { goTab } from "@/lib/tab-switch";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { BitiMascot } from "@/components/BitiMascot";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { api, userFacingError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

const LEVELS = ["starter", "beginner", "elementary", "intermediate", "upper"] as const;

export default function Level() {
  return (
    <Shell focused>
      <LevelInner />
    </Shell>
  );
}

function LevelInner() {
  const { lang, refresh } = useAuth();
  const palette = usePalette();
  const params = useLocalSearchParams<{ next?: string }>();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function choose(level: (typeof LEVELS)[number]) {
    setBusy(level);
    setError(null);
    api("/level", { method: "POST", body: JSON.stringify({ level }) })
      .then(async () => {
        await refresh().catch(() => undefined);
        if (params.next === "profile") goTab("/profile");
        else goTab("/learn");
      })
      .catch((err) => setError(userFacingError(err, lang)))
      .finally(() => setBusy(null));
  }

  return (
    <View testID="level-picker" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 14, alignItems: "stretch" }}>
      <View style={{ alignItems: "center", gap: 8 }}>
        <BitiMascot mood="happy" size={96} lang={lang} />
        <ScreenTitle>{t(lang, "level.title")}</ScreenTitle>
      </View>
      <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 24, textAlign: "center" }}>{t(lang, "level.note")}</Text>
      {error ? (
        <Text testID="level-error" style={{ color: palette.incorrect, fontSize: 15 }}>
          {error}
        </Text>
      ) : null}
      {LEVELS.map((id) => (
        <Pressable
          key={id}
          testID={`level-${id}`}
          accessibilityRole="button"
          accessibilityLabel={t(lang, `level.${id}`)}
          disabled={busy !== null}
          onPress={() => choose(id)}
          style={{ minHeight: 52, justifyContent: "center", borderWidth: 1.5, borderColor: palette.line, backgroundColor: busy === id ? palette.sand : palette.paper, borderRadius: 999, paddingHorizontal: 16 }}
        >
          <Text style={{ color: palette.ink, textAlign: "center", fontSize: 17, fontWeight: "700" }}>{t(lang, `level.${id}`)}</Text>
        </Pressable>
      ))}
    </View>
  );
}
