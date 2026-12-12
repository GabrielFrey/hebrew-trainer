import { goTab } from "@/lib/tab-switch";
import { useLocalSearchParams, router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { AnswerModeSwitch } from "@/components/AnswerModeSwitch";
import { BitiMascot } from "@/components/BitiMascot";
import { HebrewKeyboard } from "@/components/HebrewKeyboard";
import { HebrewText } from "@/components/HebrewText";
import { toCoreTranslit } from "@/lib/translit-lang";
import { Translit } from "@/components/Translit";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { glossText, t, type UiLang } from "@/lib/i18n";
import { usePrefs } from "@/lib/prefs";
import { usePalette } from "@/lib/theme";
import { formatDay } from "@/lib/bidi";

type Card = { id: string; kind: string; prompt: Record<string, unknown>; step: number; due_day: string };
type ReviewResult = { grade: { result: string }; next_due: string; expected?: string | null; hearts?: number };

export default function Review() {
  return (
    <Shell>
      <ReviewInner />
    </Shell>
  );
}

/** The question side of a card: the meaning (word cards) or the original instruction (missed exercises). Never the Hebrew answer. */
export function cardQuestion(card: Card, lang: UiLang): string {
  const p = card.prompt;
  return glossText(p as Record<string, string>, lang);
}

function ReviewInner() {
  const { lang, refresh } = useAuth();
  const palette = usePalette();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [total, setTotal] = useState(0);
  const [value, setValue] = useState("");
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shownAt, setShownAt] = useState(() => Date.now());
  const [right, setRight] = useState(0);
  const [seen, setSeen] = useState(0);
  const prefs = usePrefs();

  useEffect(() => {
    api<{ cards: Card[]; total?: number }>(focus ? `/srs/due?focus=${encodeURIComponent(focus)}` : "/srs/due")
      .then((d) => {
        setCards(d.cards);
        setTotal(d.total ?? d.cards.length);
      })
      .catch(() => setError("unavailable"));
  }, [focus]);

  if (error) return <Text testID="screen-unavailable" style={{ color: palette.inkSoft }}>{t(lang, "states.unavailable")}</Text>;
  if (!cards) return <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>;
  if (!cards.length) {
    return (
      <View testID="review-empty" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 10, alignItems: "flex-start" }}>
        <BitiMascot lang={lang} mood={seen ? "happy" : "idle"} />
        <ScreenTitle>{t(lang, "nav.review")}</ScreenTitle>
        <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 24 }}>
          {seen ? t(lang, "review.sessionDone", { right, total: seen }) : t(lang, "review.allCaughtUp")}
        </Text>
        <Pressable testID="review-to-path" accessibilityRole="button" onPress={() => goTab("/learn")} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 20, borderRadius: 999, backgroundColor: palette.olive }}>
          <Text style={{ color: palette.paper, fontWeight: "700" }}>{t(lang, "review.backToPath")}</Text>
        </Pressable>
      </View>
    );
  }

  const card = cards[0];
  const question = cardQuestion(card, lang);
  const answerHe = String(card.prompt.he || "");

  async function send() {
    const res = await api<ReviewResult>(`/srs/${encodeURIComponent(card.id)}/review`, {
      method: "POST",
      body: JSON.stringify({ value: prefs.answerMode === "latin" ? toCoreTranslit(lang, value) : value, answer_mode: prefs.answerMode ?? "he", client_key: `srs-${card.id}`, ms: Date.now() - shownAt }),
    });
    setResult(res);
    setSeen((n) => n + 1);
    if (res.grade.result === "correct") setRight((n) => n + 1);
  }

  function nextCard() {
    setResult(null);
    setValue("");
    setShownAt(Date.now());
    setCards((list) => (list ? list.slice(1) : list));
    if (cards && cards.length <= 1) void refresh();
  }

  const kind = result ? (result.grade.result === "correct" ? "correct" : result.grade.result === "almost" ? "almost" : "incorrect") : null;
  return (
    <View testID="review-card" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 14 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: 22, fontWeight: "700", color: palette.ink }}>{focus ? t(lang, "review.focusTitle") : t(lang, "nav.review")}</Text>
        <Text style={{ color: palette.inkSoft, fontSize: 15 }}>{t(lang, "review.progress", { n: Math.min(seen + 1, total), total })}</Text>
      </View>
      <Text style={{ color: palette.inkSoft, fontSize: 15 }}>{card.kind === "word" ? t(lang, "review.writeWord") : t(lang, "review.again")}</Text>
      <Text testID="review-question" style={{ fontSize: 28, lineHeight: 36, fontWeight: "700", color: palette.ink }}>
        {question}
      </Text>
      {!result ? (
        <>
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
            disabled={!value.trim()}
            onPress={send}
            style={{ minHeight: 48, justifyContent: "center", backgroundColor: value.trim() ? palette.olive : palette.sandDeep, padding: 12, borderRadius: 999 }}
          >
            <Text style={{ color: value.trim() ? palette.paper : palette.ink, textAlign: "center", fontWeight: "700", fontSize: 17 }}>{t(lang, "lesson.check")}</Text>
          </Pressable>
        </>
      ) : (
        <View testID="review-feedback" style={{ gap: 10, borderRadius: 16, padding: 14, borderWidth: 2, borderColor: palette[kind!], backgroundColor: palette[`${kind!}Bg` as "correctBg"] }}>
          <Text testID="feedback-result" style={{ color: palette[kind!], fontWeight: "700", fontSize: 18 }}>
            {kind === "correct" ? `✓ ${t(lang, "lesson.correct")}` : kind === "almost" ? `~ ${t(lang, "lesson.almost")}` : `× ${t(lang, "lesson.incorrect")}`}
          </Text>
          {answerHe ? (
            <View style={{ alignItems: "flex-end" }}>
              <HebrewText showNiqqud={prefs.niqqud} style={{ fontSize: 40, lineHeight: 60 }}>{answerHe}</HebrewText>
              <Translit he={answerHe} text={card.prompt.translit ? String(card.prompt.translit) : null} show={prefs.translit} align="right" />
            </View>
          ) : result.expected ? (
            <HebrewText>{result.expected}</HebrewText>
          ) : null}
          <Text style={{ color: palette.inkSoft }}>{t(lang, "review.next", { date: formatDay(result.next_due, lang) })}</Text>
          <Pressable testID="next-card" accessibilityRole="button" onPress={nextCard} style={{ minHeight: 52, justifyContent: "center", backgroundColor: palette.olive, padding: 12, borderRadius: 999 }}>
            <Text style={{ color: palette.paper, textAlign: "center", fontWeight: "700", fontSize: 17 }}>{t(lang, "lesson.next")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
