/** Daily goal in lessons (1–3, chosen in onboarding). */
import { Text, View } from "react-native";
import { GlassProgress } from "@/components/ui";
import { GlassSurface } from "@/lib/glass";
import { t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

export function DailyGoal({ lang, lessons, goal, streak }: { lang: UiLang; lessons: number; goal: number; streak?: number }) {
  const palette = usePalette();
  const pct = goal > 0 ? Math.min(1, lessons / goal) : 0;
  const done = lessons >= goal && goal > 0;
  return (
    <GlassSurface testID="daily-goal" variant="content" style={{ borderRadius: 22 }}>
    <View style={{ padding: 14, gap: 10 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <Text testID="daily-goal-line" style={{ fontWeight: "700", color: done ? palette.olive : palette.ink, fontSize: 16, flexShrink: 1 }}>
          {done ? t(lang, "lesson.goalMet") : t(lang, "path.dailyGoal", { done: lessons, goal })}
        </Text>
        {streak ? (
          <Text testID="daily-streak" style={{ color: palette.gold, fontWeight: "700", fontSize: 16 }} accessibilityLabel={t(lang, "lesson.streakUp", { n: streak })}>
            🔥 {streak}
          </Text>
        ) : null}
      </View>
      <GlassProgress testID="daily-goal-bar" pct={Math.round(pct * 100)} height={10} />
    </View>
    </GlassSurface>
  );
}
