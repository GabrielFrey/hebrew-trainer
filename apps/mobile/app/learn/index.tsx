import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { DailyGoal } from "@/components/DailyGoal";
import { LearningPath } from "@/components/LearningPath";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { api, type PathNode, type PathStage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { loc, t } from "@/lib/i18n";
import { considerStreakNudge } from "@/lib/notifications";
import { getPrefs } from "@/lib/prefs";
import { usePalette } from "@/lib/theme";
import { useFoldPosture } from "@/lib/use-fold";

type PathResponse = {
  stages?: PathStage[];
  nodes: PathNode[];
  current_slug?: string;
  daily?: { xp: number; goal: number; lessons?: number; goal_lessons?: number };
  streak?: number;
  hint?: { kind: "test_out" | "slow_down"; avg: number } | null;
};

export default function Learn() {
  return (
    <Shell>
      <LearnInner />
    </Shell>
  );
}

function LearnInner() {
  const { lang } = useAuth();
  const palette = usePalette();
  const posture = useFoldPosture();
  const [stages, setStages] = useState<PathStage[]>([]);
  const [nodes, setNodes] = useState<PathNode[]>([]);
  const [currentSlug, setCurrentSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [daily, setDaily] = useState<PathResponse["daily"] | null>(null);
  const [streak, setStreak] = useState(0);
  const [hint, setHint] = useState<PathResponse["hint"]>(null);

  useEffect(() => {
    api<PathResponse>("/curriculum/path")
      .then((d) => {
        setDaily(d.daily || null);
        setStreak(d.streak || 0);
        setHint(d.hint || null);
        setStages(d.stages || []);
        setNodes(d.nodes);
        setCurrentSlug(d.current_slug || null);
        const now = new Date();
        const prefs = getPrefs();
        const dailyMinute = prefs.reminderHour == null ? null : prefs.reminderHour * 60 + prefs.reminderMinute;
        void considerStreakNudge({
          studiedToday: (d.daily?.lessons ?? 0) > 0,
          minutesNow: now.getHours() * 60 + now.getMinutes(),
          nudgeAtMinutes: 19 * 60,
          dailyMinute,
          title: t(lang, "reminders.title"),
          body: t(lang, "reminders.body"),
        });
      })
      .catch((e) => setError(String(e.message)));
  }, [lang]);

  if (error) {
    return (
      <View style={{ gap: 12 }}>
        <Text testID="learn-error" style={{ color: palette.inkSoft }}>
          {t(lang, "states.error")}
        </Text>
        <Pressable
          testID="learn-retry"
          onPress={() => {
            setError(null);
            api<{ stages?: PathStage[]; nodes: PathNode[]; current_slug?: string }>("/curriculum/path")
              .then((d) => {
                setStages(d.stages || []);
                setNodes(d.nodes);
                setCurrentSlug(d.current_slug || null);
              })
              .catch((e) => setError(String(e.message)));
          }}
        >
          <Text style={{ color: palette.indigo, fontWeight: "600" }}>{t(lang, "onboarding.retry")}</Text>
        </Pressable>
      </View>
    );
  }
  if (!nodes.length && !stages.length) return <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>;

  const current = [...stages.flatMap((stage) => stage.nodes), ...stages.map((stage) => stage.checkpoint)].find((node) => node?.slug === currentSlug);
  const board = (
    <View testID="learn-path" style={{ gap: 12 }}>
      <ScreenTitle>{t(lang, "nav.learn")}</ScreenTitle>
      <Text style={{ color: palette.inkSoft }}>{t(lang, "path.intro")}</Text>
      {daily ? <DailyGoal lang={lang} lessons={daily.lessons ?? 0} goal={daily.goal_lessons ?? 1} streak={streak} /> : null}
      {hint ? (
        <View testID={`adaptive-${hint.kind}`} style={{ backgroundColor: palette.paper, borderRadius: 20, padding: 14, gap: 10, borderWidth: 1, borderColor: palette.olive }}>
          <Text style={{ color: palette.ink, fontSize: 16, lineHeight: 23 }}>{t(lang, hint.kind === "test_out" ? "path.hintTestOut" : "path.hintSlowDown")}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (hint.kind === "slow_down") return router.push("/review");
              const stage = stages.find((s) => s.nodes.some((n) => n.slug === currentSlug) || s.checkpoint?.slug === currentSlug);
              if (stage?.checkpoint?.status !== "planned" && stage?.checkpoint?.slug) router.push(`/learn/${stage.checkpoint.slug}`);
            }}
            style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 18, borderRadius: 999, backgroundColor: palette.olive }}
          >
            <Text style={{ color: palette.paper, fontWeight: "700" }}>{t(lang, hint.kind === "test_out" ? "path.takeTest" : "path.goReview")}</Text>
          </Pressable>
        </View>
      ) : null}
      {stages.length ? <LearningPath stages={stages} currentSlug={currentSlug} lang={lang} /> : null}
    </View>
  );
  if (posture !== "book") return board;
  return (
    <View testID="book-split" style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
      <View style={{ flex: 1 }}>{board}</View>
      <View testID="hinge-gap" style={{ width: 28, alignSelf: "stretch" }} />
      <View testID="book-detail" style={{ flex: 1, backgroundColor: palette.paper, borderRadius: 28, padding: 22, gap: 12, borderWidth: 2, borderColor: palette.line }}>
        <Text style={{ color: palette.inkSoft, fontWeight: "700" }}>{t(lang, "path.current")}</Text>
        <Text style={{ color: palette.ink, fontSize: 28, lineHeight: 36, fontWeight: "700" }}>{current ? loc(current.title, lang) : t(lang, "nav.learn")}</Text>
        {current?.unlocked ? (
          <Pressable
            testID="book-open"
            accessibilityRole="button"
            onPress={() => router.push(`/learn/${current.slug}`)}
            style={{ alignSelf: "flex-start", minHeight: 48, justifyContent: "center", paddingHorizontal: 20, borderRadius: 999, backgroundColor: palette.olive }}
          >
            <Text style={{ color: palette.paper, fontWeight: "700" }}>{t(lang, "lesson.continue")}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
