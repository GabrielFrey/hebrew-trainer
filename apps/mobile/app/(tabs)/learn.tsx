import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { afterDrop } from "@/lib/tab-switch";
import { sameData } from "@/lib/same";
import { DailyGoal } from "@/components/DailyGoal";
import { PrimaryButton } from "@/components/ui";
import { GlassSurface } from "@/lib/glass";
import { LearningPath } from "@/components/LearningPath";
import { pathScrolled } from "@/lib/path-viewport";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { api, type PathNode, type PathStage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { markFirstScreen, whenFirstScreen } from "@/lib/launch";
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

let pathCache: PathResponse | null = null;

export default function Learn() {
  return (
    <Shell onScrollY={pathScrolled}>
      <LearnInner />
    </Shell>
  );
}

function LearnInner() {
  const { lang } = useAuth();
  const palette = usePalette();
  const posture = useFoldPosture();
  const [stages, setStages] = useState<PathStage[]>(pathCache?.stages || []);
  const [nodes, setNodes] = useState<PathNode[]>(pathCache?.nodes || []);
  const [currentSlug, setCurrentSlug] = useState<string | null>(pathCache?.current_slug || null);
  const [error, setError] = useState<string | null>(null);
  const [daily, setDaily] = useState<PathResponse["daily"] | null>(pathCache?.daily || null);
  const [streak, setStreak] = useState(pathCache?.streak || 0);
  const [hint, setHint] = useState<PathResponse["hint"]>(pathCache?.hint || null);

  // Refetch every time the screen regains focus: finishing a lesson pops back here without a remount.
  // A later visit already has the last path on screen, and the refresh waits until the drop has settled.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const load = () => {
        api<PathResponse>("/curriculum/path")
          .then((d) => {
            if (!live) return;
            // Unchanged path: keep the screen as it is (a re-render of the path costs ~200 ms on a long course).
            const unchanged = sameData(pathCache, d);
            pathCache = d;
            if (!unchanged) {
              setDaily(d.daily || null);
              setStreak(d.streak || 0);
              setHint(d.hint || null);
              setStages(d.stages || []);
              setNodes(d.nodes);
              setCurrentSlug(d.current_slug || null);
            }
            const now = new Date();
            const prefs = getPrefs();
            const dailyMinute =
              prefs.reminderHour == null
                ? null
                : prefs.reminderHour * 60 + prefs.reminderMinute;
            const nudge = {
              studiedToday: (d.daily?.lessons ?? 0) > 0,
              minutesNow: now.getHours() * 60 + now.getMinutes(),
              nudgeAtMinutes: 19 * 60,
              dailyMinute,
              title: t(lang, "reminders.title"),
              body: t(lang, "reminders.body"),
            };
            whenFirstScreen(() => setTimeout(() => void considerStreakNudge(nudge).catch(() => undefined), 2500), 10000);
          })
          .catch((e) => live && setError(String(e.message)));
      };
      if (pathCache) {
        const job = afterDrop(load);
        return () => {
          live = false;
          job.cancel();
        };
      }
      load();
      return () => {
        live = false;
      };
    }, [lang]),
  );

  useEffect(() => {
    if (error) markFirstScreen();
  }, [error]);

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
            api<{
              stages?: PathStage[];
              nodes: PathNode[];
              current_slug?: string;
            }>("/curriculum/path")
              .then((d) => {
                setStages(d.stages || []);
                setNodes(d.nodes);
                setCurrentSlug(d.current_slug || null);
              })
              .catch((e) => setError(String(e.message)));
          }}
        >
          <Text style={{ color: palette.indigo, fontWeight: "600" }}>
            {t(lang, "onboarding.retry")}
          </Text>
        </Pressable>
      </View>
    );
  }
  if (!nodes.length && !stages.length)
    return (
      <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>
    );

  const current = [...stages.flatMap((stage) => stage.nodes), ...stages.map((stage) => stage.checkpoint)].find((node) => node?.slug === currentSlug);
  const board = (
    <View testID="learn-path" style={{ gap: 12 }}>
      <ScreenTitle>{t(lang, "nav.learn")}</ScreenTitle>
      <Text style={{ color: palette.inkSoft }}>{t(lang, "path.intro")}</Text>
      {daily ? (
        <DailyGoal
          lang={lang}
          lessons={daily.lessons ?? 0}
          goal={daily.goal_lessons ?? 1}
          streak={streak}
        />
      ) : null}
      {hint ? (
        <GlassSurface testID={`adaptive-${hint.kind}`} variant="content" style={{ borderRadius: 22 }}>
        <View style={{ padding: 14, gap: 10 }}>
          <Text style={{ color: palette.ink, fontSize: 16, lineHeight: 23 }}>{t(lang, hint.kind === "test_out" ? "path.hintTestOut" : "path.hintSlowDown")}</Text>
          <View style={{ alignSelf: "flex-start" }}>
            <PrimaryButton
              label={t(lang, hint.kind === "test_out" ? "path.takeTest" : "path.goReview")}
              height={44}
              fontSize={15}
              onPress={() => {
                if (hint.kind === "slow_down") return router.push("/review");
                const stage = stages.find((s) => s.nodes.some((n) => n.slug === currentSlug) || s.checkpoint?.slug === currentSlug);
                if (stage?.checkpoint?.status !== "planned" && stage?.checkpoint?.slug) router.push(`/learn/${stage.checkpoint.slug}`);
              }}
            />
          </View>
        </View>
        </GlassSurface>
      ) : null}
      {stages.length ? (
        <LearningPath stages={stages} currentSlug={currentSlug} lang={lang} />
      ) : null}
    </View>
  );
  if (posture !== "book") return board;
  return (
    <View testID="book-split" style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
      <View style={{ flex: 1 }}>{board}</View>
      <View testID="hinge-gap" style={{ width: 28, alignSelf: "stretch" }} />
      <GlassSurface testID="book-detail" variant="content" style={{ flex: 1, borderRadius: 28 }}>
        <View style={{ padding: 22, gap: 12 }}>
        <Text style={{ color: palette.inkSoft, fontWeight: "700" }}>{t(lang, "path.current")}</Text>
        <Text style={{ color: palette.ink, fontSize: 28, lineHeight: 36, fontWeight: "700" }}>{current ? loc(current.title, lang) : t(lang, "nav.learn")}</Text>
        {current?.unlocked ? (
          <View style={{ alignSelf: "flex-start" }}>
            <PrimaryButton testID="book-open" label={t(lang, "lesson.continue")} height={48} onPress={() => router.push(`/learn/${current.slug}`)} />
          </View>
        ) : null}
        </View>
      </GlassSurface>
    </View>
  );
}
