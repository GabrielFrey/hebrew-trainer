import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { CollectionCard, LookCard } from "@/components/MotivationCards";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";
import { useEffect, useState } from "react";

type Stats = { words: number };
let wordsCache: number | null = null;

/** Biti's look and outfit collection, kept apart from the Profile menu. */
export default function BitiScreen() {
  return (
    <Shell>
      <BitiInner />
    </Shell>
  );
}

function BitiInner() {
  const { lang } = useAuth();
  const palette = usePalette();
  const [words, setWords] = useState<number>(wordsCache ?? 0);
  useEffect(() => {
    let live = true;
    api<Stats>("/me/stats")
      .then((s) => {
        wordsCache = s.words;
        if (live) setWords(s.words);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return (
    <View testID="biti-screen" style={{ gap: 16 }}>
      <Pressable testID="biti-back" accessibilityRole="button" accessibilityLabel={t(lang, "profile.bitiBack")} onPress={() => router.back()} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>{`‹ ${t(lang, "profile.bitiBack")}`}</Text>
      </Pressable>
      <ScreenTitle>{t(lang, "profile.bitiTitle")}</ScreenTitle>
      <LookCard lang={lang} />
      <CollectionCard lang={lang} words={words} />
    </View>
  );
}
