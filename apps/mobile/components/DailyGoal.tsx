/** Daily goal in lessons (1–3, chosen in onboarding). */
import { Text, View } from "react-native";
import { t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

export function DailyGoal({ lang, lessons, goal, streak }: { lang: UiLang; lessons: number; goal: number; streak?: number }) {
  const palette = usePalette();
  const pct = goal > 0 ? Math.min(1, lessons / goal) : 0;
  const done = lessons >= goal && goal > 0;
  return (
    <View testID="daily-goal" style={{ backgroundColor: palette.paper, borderRadius: 20, padding: 14, gap: 8 }}>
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
      <View style={{ height: 10, borderRadius: 999, backgroundColor: palette.sandDeep, overflow: "hidden" }}>
        <View style={{ width: `${Math.round(pct * 100)}%`, height: "100%", backgroundColor: palette.olive }} />
      </View>
    </View>
  );
}
