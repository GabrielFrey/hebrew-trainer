import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { api, type PathStage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { loc, t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";
import { isolateHebrew } from "@/lib/bidi";

type PracticeData = {
  due_cards: number;
  weak_lessons: string[];
  hearts: number;
  max_hearts?: number;
  next_heart_ms?: number | null;
  weak_patterns?: Array<{ pattern: string; count: number }>;
};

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
  const [data, setData] = useState<PracticeData | null>(null);
  const [titles, setTitles] = useState<Record<string, Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<PracticeData>("/practice")
      .then(setData)
      .catch(() => setError("unavailable"));
    api<{ stages: PathStage[] }>("/curriculum/path")
      .then((path) => {
        const map: Record<string, Record<string, string>> = {};
        for (const stage of path.stages) {
          for (const node of [...stage.nodes, stage.checkpoint]) {
            if (node) map[node.slug] = node.title;
          }
        }
        setTitles(map);
      })
      .catch(() => undefined);
  }, []);
  if (error) return <Text testID="screen-unavailable" style={{ color: palette.inkSoft }}>{t(lang, "states.unavailable")}</Text>;
  if (!data) return <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>;
  const card = { backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 10 } as const;
  const primary = { minHeight: 52, justifyContent: "center" as const, borderRadius: 999, paddingHorizontal: 20, backgroundColor: palette.olive };
  const max = data.max_hearts ?? 5;
  return (
    <View testID="practice" style={{ gap: 16 }}>
      <ScreenTitle>{t(lang, "practice.title")}</ScreenTitle>

      <View testID="practice-review" style={card}>
        <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "practice.reviewDue", { count: data.due_cards })}</Text>
        <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>{t(lang, "practice.reviewNote")}</Text>
        {data.due_cards ? (
          <Pressable testID="practice-start-review" accessibilityRole="button" onPress={() => router.push("/review")} style={primary}>
            <Text style={{ color: palette.paper, fontWeight: "700", textAlign: "center", fontSize: 17 }}>{t(lang, "practice.startReview")}</Text>
          </Pressable>
        ) : null}
      </View>

      <View testID="practice-hearts" style={card}>
        <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }} accessibilityLabel={t(lang, "lesson.hearts", { n: data.hearts })}>
          {"♥".repeat(data.hearts)}
          <Text style={{ color: palette.line }}>{"♡".repeat(Math.max(0, max - data.hearts))}</Text>
        </Text>
        <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>
          {data.next_heart_ms != null ? t(lang, "practice.nextHeart", { time: formatWait(data.next_heart_ms, lang) }) : t(lang, "practice.heartsFull")}
        </Text>
        <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>{t(lang, "practice.earnHeart")}</Text>
      </View>

      {data.weak_patterns?.length ? (
        <View testID="practice-patterns" style={card}>
          <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "practice.patternsTitle")}</Text>
          {data.weak_patterns.map((p) => (
            <View key={p.pattern} style={{ flexDirection: "row", alignItems: "center", gap: 12, justifyContent: "space-between" }}>
              <Text style={{ color: palette.ink, fontSize: 16, flex: 1 }}>{isolateHebrew(t(lang, `practice.pattern_${p.pattern}`))}</Text>
              {p.pattern === "word_order" || p.pattern === "meaning" ? null : (
                <Pressable
                  testID={`drill-${p.pattern}`}
                  accessibilityRole="button"
                  onPress={() => router.push(`/review?focus=${p.pattern}`)}
                  style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: palette.indigo }}
                >
                  <Text style={{ color: palette.indigo, fontWeight: "600" }}>{t(lang, "practice.drill")}</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      ) : null}

      <View style={card}>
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
      </View>
    </View>
  );
}
