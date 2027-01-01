import { Card, Chip, PrimaryButton } from "@/components/ui";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { sameData } from "@/lib/same";
import { afterDrop } from "@/lib/tab-switch";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { api, type PathStage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { glossText, loc, t, type UiLang } from "@/lib/i18n";
import { hardWords } from "@/lib/hard-words";
import { peekSession } from "@/lib/session";
import { usePalette } from "@/lib/theme";
import { isolateHebrew } from "@/lib/bidi";
import { loadRecognizer } from "@/lib/speech-recognition";

type PracticeData = {
  due_cards: number;
  weak_lessons: string[];
  hearts: number;
  max_hearts?: number;
  next_heart_ms?: number | null;
  weak_patterns?: Array<{ pattern: string; count: number }>;
};

let practiceCache: PracticeData | null = null;
let titleCache: Record<string, Record<string, string>> = {};

export default function Practice() {
  return (
    <Shell>
      <PracticeInner />
    </Shell>
  );
}

export function formatWait(ms: number, lang: UiLang): string {
  const mins = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? t(lang, "practice.hoursMinutes", { h, m }) : t(lang, "practice.minutes", { m });
}

function PracticeInner() {
  const { lang } = useAuth();
  const palette = usePalette();
  const [data, setData] = useState<PracticeData | null>(practiceCache);
  const [titles, setTitles] = useState<Record<string, Record<string, string>>>(titleCache);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  // Null with the flag off and where the phone cannot check speech: then there is nothing to open.
  const [canListen] = useState(() => loadRecognizer() !== null);
  const loadPractice = useCallback(() => {
    api<PracticeData>("/practice")
      .then((next) => {
        if (sameData(practiceCache, next)) return;
        practiceCache = next;
        setData(next);
      })
      .catch(() => setError("unavailable"));
  }, []);
  // First visit: load at once instead of after the drop, and only say "loading" if it is really slow.
  useEffect(() => {
    if (practiceCache) return;
    loadPractice();
    const id = setTimeout(() => setSlow(true), 600);
    return () => clearTimeout(id);
  }, [loadPractice]);
  // The screen stays mounted: refresh on every visit, after the drop has settled, and only re-render on new data.
  useFocusEffect(
    useCallback(() => {
      const job = afterDrop(() => {
        loadPractice();
        api<{ stages: PathStage[] }>("/curriculum/path")
          .then((path) => {
            const map: Record<string, Record<string, string>> = {};
            for (const stage of path.stages) {
              for (const node of [...stage.nodes, stage.checkpoint]) {
                if (node) map[node.slug] = node.title;
              }
            }
            if (sameData(titleCache, map)) return;
            titleCache = map;
            setTitles(map);
          })
          .catch(() => undefined);
      });
      return () => job.cancel();
    }, [loadPractice]),
  );
  if (error) return <Text testID="screen-unavailable" style={{ color: palette.inkSoft }}>{t(lang, "states.unavailable")}</Text>;
  if (!data) return slow ? <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text> : <View style={{ minHeight: 200 }} />;
  // Read-only view of the FSRS state on this device; cards without FSRS are skipped (lib/hard-words.ts).
  const hard = hardWords(peekSession()?.srs);
  const max = data.max_hearts ?? 5;
  return (
    <View testID="practice" style={{ gap: 16 }}>
      <ScreenTitle>{t(lang, "practice.title")}</ScreenTitle>

      <Card testID="practice-review">
        <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "practice.reviewDue", { count: data.due_cards })}</Text>
        <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>{t(lang, "practice.reviewNote")}</Text>
        {data.due_cards ? (
          <PrimaryButton testID="practice-start-review" label={t(lang, "practice.startReview")} onPress={() => router.push("/review")} />
        ) : null}
      </Card>

      {canListen ? (
        <Card testID="practice-pronounce">
          <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "pronounce.title")}</Text>
          <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>{t(lang, "pronounce.about")}</Text>
          <PrimaryButton testID="practice-start-speaking" label={t(lang, "pronounce.start")} onPress={() => router.push("/speak")} />
        </Card>
      ) : null}

      <Card testID="practice-hearts">
        <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }} accessibilityLabel={t(lang, "lesson.hearts", { n: data.hearts })}>
          {"♥".repeat(data.hearts)}
          <Text style={{ color: palette.line }}>{"♡".repeat(Math.max(0, max - data.hearts))}</Text>
        </Text>
        <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>
          {data.next_heart_ms != null ? t(lang, "practice.nextHeart", { time: formatWait(data.next_heart_ms, lang) }) : t(lang, "practice.heartsFull")}
        </Text>
        <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>{t(lang, "practice.earnHeart")}</Text>
      </Card>

      {data.weak_patterns?.length ? (
        <Card testID="practice-patterns">
          <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "practice.patternsTitle")}</Text>
          {data.weak_patterns.map((p) => (
            <View key={p.pattern} style={{ flexDirection: "row", alignItems: "center", gap: 12, justifyContent: "space-between" }}>
              <Text style={{ color: palette.ink, fontSize: 16, flex: 1 }}>{isolateHebrew(t(lang, `practice.pattern_${p.pattern}`))}</Text>
              {p.pattern === "word_order" || p.pattern === "meaning" ? null : (
                <Chip testID={`drill-${p.pattern}`} label={t(lang, "practice.drill")} height={44} fontSize={15} onPress={() => router.push(`/review?focus=${p.pattern}`)} />
              )}
            </View>
          ))}
        </Card>
      ) : null}

      {hard.length ? (
        <Card testID="practice-hard-words">
          <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "practice.hardWordsTitle")}</Text>
          {hard.map((w) => (
            <View key={w.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, justifyContent: "space-between" }}>
              <Text style={{ color: palette.ink, fontSize: 16, flex: 1 }}>
                {isolateHebrew(w.he)}
                {glossText(w.prompt as Record<string, string>, lang) ? ` · ${glossText(w.prompt as Record<string, string>, lang)}` : ""}
              </Text>
              <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "practice.hardWordsLapses", { count: w.lapses })}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      <Card>
        <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "practice.weak")}</Text>
        {data.weak_lessons.length ? (
          data.weak_lessons.map((slug) => (
            <Pressable
              key={slug}
              accessibilityRole="button"
              accessibilityLabel={t(lang, "practice.open")}
              onPress={() => router.push(`/learn/${slug}`)}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: palette.indigo, fontSize: 16 }}>{loc(titles[slug], lang) || slug}</Text>
            </Pressable>
          ))
        ) : (
          <Text style={{ color: palette.inkSoft }}>{t(lang, "practice.noWeak")}</Text>
        )}
      </Card>
    </View>
  );
}
