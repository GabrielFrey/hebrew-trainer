/**
 * Practice → Pronunciation: up to five short phrases from finished lessons, said aloud one after another.
 * Nothing is graded: no XP, no hearts, no review schedule. Each phrase is the same screen as in a lesson.
 */
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { BitiMascot } from "@/components/BitiMascot";
import { PronounceStep } from "@/components/PronounceStep";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { Card, PrimaryButton, SecondaryButton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import type { LessonChallenge } from "@/lib/lesson-engine";
import { usePrefs } from "@/lib/prefs";
import { goTab } from "@/lib/tab-switch";
import { usePalette } from "@/lib/theme";

export default function Speak() {
  return (
    <Shell>
      <SpeakInner />
    </Shell>
  );
}

function SpeakInner() {
  const { lang } = useAuth();
  const palette = usePalette();
  const prefs = usePrefs();
  const [round, setRound] = useState(0);
  const [phrases, setPhrases] = useState<LessonChallenge[] | null>(null);
  const [at, setAt] = useState(0);
  const [tried, setTried] = useState(false);
  const [said, setSaid] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    api<{ phrases: LessonChallenge[] }>("/practice/phrases")
      .then((data) => {
        if (!live) return;
        setPhrases(data.phrases);
        setAt(0);
        setSaid(0);
        setTried(false);
      })
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [round]);

  if (error) return <Text testID="screen-unavailable" style={{ color: palette.inkSoft }}>{t(lang, "states.unavailable")}</Text>;
  if (!phrases) return <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>;

  const phrase = phrases[at];
  if (!phrase) {
    const empty = !phrases.length;
    return (
      <Card testID={empty ? "speak-empty" : "speak-done"} gap={14}>
        <BitiMascot lang={lang} mood={said ? "happy" : "idle"} />
        <ScreenTitle>{t(lang, "pronounce.title")}</ScreenTitle>
        <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 24 }}>
          {empty ? t(lang, "pronounce.empty") : t(lang, "pronounce.sessionDone", { n: said, total: phrases.length })}
        </Text>
        {empty ? (
          <PrimaryButton testID="speak-to-path" label={t(lang, "review.backToPath")} onPress={() => goTab("/learn")} />
        ) : (
          <>
            <PrimaryButton testID="speak-more" label={t(lang, "pronounce.more")} onPress={() => setRound((n) => n + 1)} />
            <SecondaryButton testID="speak-to-practice" label={t(lang, "pronounce.back")} onPress={() => (router.canGoBack() ? router.back() : goTab("/practice"))} />
          </>
        )}
      </Card>
    );
  }

  return (
    <Card testID="speak" gap={14}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <Text accessibilityRole="header" style={{ flexShrink: 1, fontSize: 22, fontWeight: "700", color: palette.ink }}>{t(lang, "pronounce.title")}</Text>
        <Text testID="speak-progress" style={{ color: palette.inkSoft, fontSize: 15 }}>{t(lang, "review.progress", { n: at + 1, total: phrases.length })}</Text>
      </View>
      <PronounceStep
        key={`${round}:${phrase.id}`}
        challenge={phrase}
        showPoints={prefs.niqqud}
        translit={prefs.translit}
        lang={lang}
        onTried={(heard) => {
          if (heard && !tried) setSaid((n) => n + 1);
          setTried(true);
        }}
      />
      <PrimaryButton
        testID="speak-next"
        label={t(lang, tried ? "engine.next" : "pronounce.skip")}
        onPress={() => {
          setTried(false);
          setAt((n) => n + 1);
        }}
      />
    </Card>
  );
}
