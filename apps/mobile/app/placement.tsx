import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { AnswerModeSwitch } from "@/components/AnswerModeSwitch";
import { HebrewKeyboard } from "@/components/HebrewKeyboard";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { isolateHebrew } from "@/lib/bidi";
import { api, userFacingError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { loc, t } from "@/lib/i18n";
import { usePrefs } from "@/lib/prefs";
import { usePalette } from "@/lib/theme";

type PlacementResult = {
  score: number;
  level: string;
  total?: number;
  stage?: { id: string; ulpan: string; cefr: string; title: Record<string, string> };
};

export default function Placement() {
  return (
    <Shell focused>
      <PlaceInner />
    </Shell>
  );
}

function PlaceInner() {
  const { lang } = useAuth();
  const palette = usePalette();
  const [items, setItems] = useState<Array<{ id: string; prompt: Record<string, string> }>>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PlacementResult | null>(null);
  const prefs = usePrefs();

  const load = useCallback(() => {
    setError(null);
    api<{ items: Array<{ id: string; prompt: Record<string, string> }> }>("/placement")
      .then((d) => setItems(d.items))
      .catch((e) => setError(userFacingError(e, lang)));
  }, [lang]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<PlacementResult>("/placement", { method: "POST", body: JSON.stringify({ answers, answer_mode: prefs.answerMode ?? "he" }) });
      setResult(res);
    } catch (err) {
      setError(userFacingError(err, lang));
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    const stage = result.stage ? `${loc(result.stage.title, lang) || result.stage.ulpan} (${result.stage.cefr})` : result.level;
    return (
      <View testID="placement-result" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 12 }}>
        <ScreenTitle>{t(lang, "placement.resultTitle")}</ScreenTitle>
        <Text testID="placement-level" style={{ fontSize: 22, color: palette.indigo, fontWeight: "600" }}>{stage}</Text>
        <Text style={{ color: palette.inkSoft }}>
          {t(lang, "placement.resultBody", { score: result.score, total: result.total ?? items.length, stage })}
        </Text>
        <Pressable
          testID="placement-continue"
          accessibilityRole="button"
          accessibilityLabel={t(lang, "placement.continue")}
          onPress={() => router.replace("/learn")}
          style={{ minHeight: 44, justifyContent: "center", backgroundColor: palette.olive, padding: 14, borderRadius: 999 }}
        >
          <Text style={{ color: palette.paper, textAlign: "center" }}>{t(lang, "placement.continue")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View testID="placement" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 12 }}>
      <ScreenTitle>{t(lang, "placement.title")}</ScreenTitle>
      <Text style={{ color: palette.inkSoft }}>{t(lang, "placement.hint")}</Text>
      <Text style={{ color: palette.ink, fontSize: 15, lineHeight: 22 }}>{t(lang, "placement.rule")}</Text>
      {error ? (
        <View style={{ gap: 8 }}>
          <Text testID="placement-error" style={{ color: palette.incorrect }}>
            {error}
          </Text>
          <Pressable
            testID="placement-retry"
            accessibilityRole="button"
            accessibilityLabel={t(lang, "onboarding.retry")}
            onPress={load}
            style={{ minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: palette.line, padding: 12, borderRadius: 999 }}
          >
            <Text style={{ textAlign: "center", color: palette.ink, fontWeight: "600" }}>{t(lang, "onboarding.retry")}</Text>
          </Pressable>
        </View>
      ) : null}
      <AnswerModeSwitch />
      {items.map((item) => (
        <View key={item.id} style={{ gap: 8 }}>
          <Text style={{ color: palette.ink, fontSize: 18, lineHeight: 26 }}>{isolateHebrew(loc(item.prompt, lang))}</Text>
          {prefs.answerMode === "latin" ? (
            <TextInput
              testID={`latin-input-${item.id}`}
              accessibilityLabel={loc(item.prompt, lang)}
              value={answers[item.id] || ""}
              onChangeText={(v) => setAnswers({ ...answers, [item.id]: v })}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              placeholder={t(lang, "lesson.latinPlaceholder")}
              placeholderTextColor={palette.inkSoft}
              style={{ borderWidth: 2, borderColor: palette.line, backgroundColor: palette.sand, borderRadius: 16, padding: 12, fontSize: 22, lineHeight: 32, color: palette.ink }}
            />
          ) : (
            <HebrewKeyboard value={answers[item.id] || ""} onChange={(v) => setAnswers({ ...answers, [item.id]: v })} />
          )}
        </View>
      ))}
      <Pressable
        testID="placement-submit"
        accessibilityRole="button"
        accessibilityLabel={t(lang, "placement.submit")}
        disabled={busy}
        onPress={submit}
        style={{ minHeight: 48, justifyContent: "center", backgroundColor: busy ? palette.sandDeep : palette.olive, padding: 14, borderRadius: 999 }}
      >
        <Text style={{ color: busy ? palette.ink : palette.paper, textAlign: "center", fontWeight: "700" }}>{t(lang, "placement.submit")}</Text>
      </Pressable>
      <Pressable
        testID="placement-skip"
        accessibilityRole="button"
        accessibilityLabel={t(lang, "placement.skip")}
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setError(null);
          api("/placement", { method: "POST", body: JSON.stringify({ skip: true }) })
            .then(() => router.replace("/learn"))
            .catch((err) => setError(userFacingError(err, lang)))
            .finally(() => setBusy(false));
        }}
        style={{ minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: palette.line, padding: 12, borderRadius: 999 }}
      >
        <Text style={{ textAlign: "center", color: palette.ink, fontWeight: "600" }}>{t(lang, "placement.skip")}</Text>
      </Pressable>
    </View>
  );
}
