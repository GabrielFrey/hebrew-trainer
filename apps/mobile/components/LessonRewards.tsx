import { Text, View } from "react-native";
import { usePalette } from "@/lib/theme";
import { t, type UiLang } from "@/lib/i18n";

export type LessonRewardsData = {
  passed?: boolean;
  streak?: number;
  streak_froze?: boolean;
  streak_restored?: boolean;
  streak_earned_freeze?: boolean;
  streak_comeback_need?: number;
  streak_comeback_to?: number;
  word_milestone?: number | null;
};

/** Notes under the lesson result: word milestone from Biti and everything that happened to the streak. */
export function LessonRewards({ lang, done }: { lang: UiLang; done: LessonRewardsData }) {
  const palette = usePalette();
  const notes: Array<{ id: string; text: string; color: string; bold?: boolean }> = [];
  if (done.streak_restored && done.streak) notes.push({ id: "streak-restored", text: t(lang, "lesson.comebackDone", { streak: done.streak }), color: palette.olive, bold: true });
  else if ((done.streak_comeback_need ?? 0) > 0 && done.streak_comeback_to) notes.push({ id: "streak-comeback", text: t(lang, "lesson.comebackPrompt", { streak: done.streak_comeback_to }), color: palette.indigo, bold: true });
  if (done.streak_froze) notes.push({ id: "streak-froze", text: t(lang, "lesson.streakFroze"), color: palette.inkSoft });
  if (done.streak_earned_freeze) notes.push({ id: "streak-freeze-earned", text: t(lang, "lesson.freezeEarned"), color: palette.gold, bold: true });
  if (!done.word_milestone && notes.length === 0) return null;
  return (
    <View style={{ alignItems: "center", gap: 8, alignSelf: "stretch" }}>
      {done.word_milestone ? (
        <View testID="word-milestone" style={{ alignItems: "center", gap: 4 }}>
          <Text style={{ fontSize: 24, fontWeight: "800", color: palette.indigo, textAlign: "center" }}>{t(lang, "engine.milestoneTitle", { count: done.word_milestone })}</Text>
          <Text style={{ fontSize: 16, color: palette.inkSoft, textAlign: "center" }}>{t(lang, "engine.milestoneBody")}</Text>
        </View>
      ) : null}
      {notes.map((n) => (
        <Text key={n.id} testID={n.id} style={{ color: n.color, fontSize: 16, fontWeight: n.bold ? "700" : "500", textAlign: "center" }}>
          {n.text}
        </Text>
      ))}
    </View>
  );
}
