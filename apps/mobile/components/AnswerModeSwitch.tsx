import { Pressable, Text, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { setPrefs, usePrefs, type AnswerMode } from "@/lib/prefs";
import { usePalette } from "@/lib/theme";

/**
 * Two-option switch: type answers with Hebrew letters (Hebrew keyboard) or in Latin transliteration.
 * The choice is saved on the device. Until the learner picks, Hebrew is used and a hint is shown.
 */
export function AnswerModeSwitch({ showHint = true }: { showHint?: boolean }) {
  const { lang } = useAuth();
  const palette = usePalette();
  const { answerMode } = usePrefs();
  const options: Array<{ id: AnswerMode; label: string }> = [
    { id: "he", label: t(lang, "lesson.answerHebrew") },
    { id: "latin", label: t(lang, "lesson.answerLatin") },
  ];
  return (
    <View testID="answer-mode" style={{ gap: 6 }}>
      <Text style={{ color: palette.inkSoft, fontSize: 13 }}>{t(lang, "lesson.answerMode")}</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {options.map((o) => {
          const selected = (answerMode ?? "he") === o.id && (answerMode !== null || o.id === "he");
          const chosen = answerMode === o.id;
          return (
            <Pressable
              key={o.id}
              testID={`answer-mode-${o.id}`}
              accessibilityRole="radio"
              accessibilityLabel={o.label}
              accessibilityState={{ selected: chosen }}
              onPress={() => void setPrefs({ answerMode: o.id })}
              style={{
                minHeight: 44,
                justifyContent: "center",
                paddingHorizontal: 16,
                borderRadius: 999,
                borderWidth: chosen ? 2 : 1,
                borderColor: chosen ? palette.indigo : palette.line,
                backgroundColor: chosen ? palette.sand : palette.paper,
                opacity: !chosen && selected ? 0.9 : 1,
              }}
            >
              <Text style={{ color: palette.ink, fontWeight: chosen ? "700" : "400" }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {showHint && answerMode === null ? (
        <Text testID="answer-mode-hint" style={{ color: palette.inkSoft, fontSize: 13 }}>
          {t(lang, "lesson.answerModeHint")}
        </Text>
      ) : null}
    </View>
  );
}
