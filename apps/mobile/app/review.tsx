import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { AnswerModeSwitch } from "@/components/AnswerModeSwitch";
import { HebrewKeyboard } from "@/components/HebrewKeyboard";
import { Translit } from "@/components/Translit";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { t, type UiLang } from "@/lib/i18n";
import { usePrefs } from "@/lib/prefs";
import { usePalette } from "@/lib/theme";

type Card = { id: string; kind: string; prompt: Record<string, unknown>; step: number; due_day: string };

export default function Review() {
  return (
    <Shell>
      <ReviewInner />
    </Shell>
  );
}

function ReviewInner() {
  const { lang } = useAuth();
  const palette = usePalette();
  const [cards, setCards] = useState<Card[]>([]);
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const prefs = usePrefs();

  useEffect(() => {
    api<{ cards: Card[] }>("/srs/due")
      .then((d) => setCards(d.cards))
      .catch(() => setError("unavailable"));
  }, []);

  if (error) return <Text testID="screen-unavailable" style={{ color: palette.inkSoft }}>{t(lang, "states.unavailable")}</Text>;
  if (!cards.length) {
    return (
      <View testID="review-empty" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 8 }}>
        <Text style={{ fontSize: 28, fontWeight: "700", color: palette.ink }}>{t(lang, "nav.review")}</Text>
        <Text style={{ color: palette.inkSoft }}>{t(lang, "states.empty")} {t(lang, "review.srsHint")}</Text>
      </View>
    );
  }

  const card = cards[0];
  async function send() {
    const res = await api<{ grade: { result: string }; next_due: string }>(`/srs/${card.id}/review`, {
      method: "POST",
      body: JSON.stringify({ value, answer_mode: prefs.answerMode ?? "he", client_key: `srs-${card.id}` }),
    });
    const label = gradeLabel(res.grade.result, lang);
    setMsg(`${label} · ${t(lang, "review.next", { date: res.next_due })}`);
    setCards(cards.slice(1));
    setValue("");
  }

  return (
    <View testID="review-card" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 12 }}>
      <Text style={{ fontSize: 28, fontWeight: "700", color: palette.ink }}>{t(lang, "nav.review")}</Text>
      <Text style={{ color: palette.inkSoft }}>{t(lang, "review.due", { count: cards.length })}</Text>
      <Text accessibilityLanguage="he" style={{ fontSize: 32, lineHeight: 48, writingDirection: "rtl", textAlign: "right" }} {...({ lang: "he", dir: "rtl" } as object)}>
        {String(card.prompt.he || card.prompt.id)}
      </Text>
      <Translit he={String(card.prompt.he || "")} show={prefs.translit} align="right" />
      <AnswerModeSwitch />
      {prefs.answerMode === "latin" ? (
        <TextInput
          testID="latin-input"
          accessibilityLabel={t(lang, "lesson.answerLatin")}
          value={value}
          onChangeText={setValue}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholder={t(lang, "lesson.latinPlaceholder")}
          placeholderTextColor={palette.inkSoft}
          style={{ borderWidth: 2, borderColor: palette.line, backgroundColor: palette.sand, borderRadius: 16, padding: 12, fontSize: 22, lineHeight: 32, color: palette.ink }}
        />
      ) : (
        <HebrewKeyboard value={value} onChange={setValue} />
      )}
      <Pressable
        testID="check-answer"
        accessibilityRole="button"
        accessibilityLabel={t(lang, "lesson.check")}
        onPress={send}
        style={{ minHeight: 44, justifyContent: "center", backgroundColor: palette.indigo, padding: 12, borderRadius: 999 }}
      >
        <Text style={{ color: palette.paper, textAlign: "center" }}>{t(lang, "lesson.check")}</Text>
      </Pressable>
      {msg ? <Text>{msg}</Text> : null}
    </View>
  );
}

function gradeLabel(result: string, lang: UiLang) {
  if (result === "correct") return t(lang, "lesson.correct");
  if (result === "almost") return t(lang, "lesson.almost");
  return t(lang, "lesson.incorrect");
}
