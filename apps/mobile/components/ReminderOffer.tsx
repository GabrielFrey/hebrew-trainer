import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { api } from "@/lib/api";
import { flag } from "@/lib/flags";
import { t, type UiLang } from "@/lib/i18n";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { applyReminder, onRemindersReady, remindersAvailable } from "@/lib/reminders";
import { shouldAskReminderPermission } from "@/lib/reminders-core";
import { usePalette } from "@/lib/theme";

/** Shown after a finished lesson, never at launch. The system permission dialog opens only from the enable button. */
export function ReminderOffer({ lang }: { lang: UiLang }) {
  const palette = usePalette();
  const prefs = usePrefs();
  const [lessonsDone, setLessonsDone] = useState<number | null>(null);
  const [ready, setReady] = useState(remindersAvailable());
  useEffect(() => onRemindersReady(() => setReady(remindersAvailable())), []);
  useEffect(() => {
    api<{ lessons_done?: number }>("/me/stats")
      .then((stats) => setLessonsDone(stats.lessons_done ?? 0))
      .catch(() => setLessonsDone(null));
  }, []);
  if (lessonsDone == null) return null;
  if (!shouldAskReminderPermission({
    flagOn: flag("reminders"),
    adapterReady: ready && remindersAvailable(),
    lessonsDone,
    alreadyAsked: prefs.reminderAsked,
  })) return null;
  return (
    <View testID="reminder-offer" style={{ alignSelf: "stretch", backgroundColor: palette.sand, borderRadius: 20, padding: 16, gap: 10 }}>
      <Text style={{ color: palette.ink, fontSize: 16, lineHeight: 23, textAlign: "center" }}>{t(lang, "reminders.ask")}</Text>
      <Pressable
        testID="reminder-enable"
        accessibilityRole="button"
        onPress={() => {
          void setPrefs({ reminderAsked: true, reminderHour: 19, reminderMinute: 0 });
          void applyReminder(19, lang, 0);
        }}
        style={{ minHeight: 48, borderRadius: 999, backgroundColor: palette.indigo, justifyContent: "center", paddingHorizontal: 16 }}
      >
        <Text style={{ color: palette.paper, fontWeight: "700", textAlign: "center" }}>{t(lang, "reminders.enable")}</Text>
      </Pressable>
      <Pressable
        testID="reminder-not-now"
        accessibilityRole="button"
        onPress={() => void setPrefs({ reminderAsked: true })}
        style={{ minHeight: 44, justifyContent: "center" }}
      >
        <Text style={{ color: palette.inkSoft, fontWeight: "600", textAlign: "center" }}>{t(lang, "plus.notNow")}</Text>
      </Pressable>
    </View>
  );
}
