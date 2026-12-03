import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Link, router } from "expo-router";
import Constants from "expo-constants";
import { AnswerModeSwitch } from "@/components/AnswerModeSwitch";
import { BackupCard } from "@/components/BackupCard";
import { BitiMascot } from "@/components/BitiMascot";
import { ScreenTitle } from "@/components/ScreenTitle";
import { TabDrop } from "@/components/TabDrop";
import { Shell, useWide } from "@/components/Shell";
import { api } from "@/lib/api";
import { useA11y } from "@/lib/a11y";
import { useAuth } from "@/lib/auth";
import { flag } from "@/lib/flags";
import { GlassSurface } from "@/lib/glass";
import { paywallOn, useEntitlement } from "@/lib/entitlements";
import { t } from "@/lib/i18n";
import { UI_LANGUAGE_OPTIONS } from "@/lib/ui-language";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { applyReminder, remindersAvailable } from "@/lib/reminders";
import { usePalette } from "@/lib/theme";

const COURSE_KEY: Record<string, string> = {
  "he-ru": "onboarding.courseHeRu",
  "he-uk": "onboarding.courseHeUk",
  "he-en": "onboarding.courseHeEn",
  "he-es": "onboarding.courseHeEs",
  "he-fr": "onboarding.courseHeFr",
};

type Stats = { lessons_done: number; words: number; xp: number; streak: number; badges: number };

export default function Profile() {
  return (
    <Shell wideContent>
      <ProfileInner />
    </Shell>
  );
}

function ProfileInner() {
  const palette = usePalette();
  const plus = useEntitlement();
  const wide = useWide();
  const { user, signOut, refresh, lang, setLanguage } = useAuth();
  const { reduceMotion } = useA11y();
  const prefs = usePrefs();
  const [stats, setStats] = useState<Stats | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  useEffect(() => {
    refresh().catch(() => undefined);
    api<Stats>("/me/stats").then(setStats).catch(() => undefined);
  }, [refresh]);
  if (!user) return <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>;
  const version = Constants.expoConfig?.version || "1.0.0";
  const courseKey = COURSE_KEY[user.course_id || "he-en"] || "onboarding.courseHeEn";
  const currentGoal = goal ?? user.daily_goal_lessons ?? 1;
  const card = { backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 12 } as const;

  async function chooseGoal(n: number) {
    setGoal(n);
    await api("/me/settings", { method: "PATCH", body: JSON.stringify({ daily_goal_lessons: n }) }).catch(() => undefined);
    void refresh();
  }

  const toggle = (key: "translit" | "niqqud", label: string, on: boolean) => (
    <Pressable
      key={key}
      testID={`pref-${key}`}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={() => void setPrefs({ [key]: !on })}
      style={{ minHeight: 48, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}
    >
      <Text style={{ color: palette.ink, fontSize: 16, flex: 1 }}>{label}</Text>
      <View style={{ width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: on ? palette.indigo : palette.track, alignItems: on ? "flex-end" : "flex-start" }}>
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: palette.paper }} />
      </View>
    </Pressable>
  );

  const progress = (
    <View testID="profile-stats" style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {[
        ["🔥", String(stats?.streak ?? user.streak), t(lang, "profile.statStreak")],
        ["⭐", String(stats?.xp ?? user.xp_total), t(lang, "progress.xp")],
        ["📚", String(stats?.lessons_done ?? "–"), t(lang, "profile.statLessons")],
        ["🧠", String(stats?.words ?? "–"), t(lang, "profile.statWords")],
      ].map(([icon, value, label]) => (
        <View key={label} style={{ flexBasis: "46%", flexGrow: 1, backgroundColor: palette.paper, borderRadius: 20, padding: 16, gap: 4 }}>
          <Text style={{ fontSize: 22, color: palette.ink }}>{icon}</Text>
          <Text style={{ fontSize: 26, fontWeight: "700", color: palette.ink }}>{value}</Text>
          <Text style={{ fontSize: 14, color: palette.inkSoft }}>{label}</Text>
        </View>
      ))}
    </View>
  );

  const settings = (
    <View style={{ gap: 14 }}>
      <View testID="profile-settings" style={card}>
        <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "profile.settings")}</Text>
        <Pressable
          testID="change-level"
          accessibilityRole="button"
          accessibilityLabel={t(lang, "profile.changeLevel")}
          onPress={() => router.push("/level?next=profile")}
          style={{ minHeight: 48, justifyContent: "center", gap: 2 }}
        >
          <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "profile.level")}</Text>
          <Text style={{ color: palette.ink, fontSize: 17, fontWeight: "700" }}>
            {t(lang, `level.${user.level}`).startsWith("level.") ? user.level : t(lang, `level.${user.level}`)}
          </Text>
          <Text style={{ color: palette.indigo, fontSize: 15, fontWeight: "600" }}>{t(lang, "profile.changeLevel")}</Text>
        </Pressable>
        <View testID="profile-language" accessibilityRole="radiogroup" style={{ gap: 8 }}>
          <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "profile.interfaceLanguage")}</Text>
          <GlassSurface clip={false} style={{ borderRadius: 28 }}>
            <TabDrop
              index={UI_LANGUAGE_OPTIONS.findIndex((option) => option.code === lang)}
              count={UI_LANGUAGE_OPTIONS.length}
              reduceMotion={reduceMotion}
              onCommit={(next) => {
                const option = UI_LANGUAGE_OPTIONS[next];
                if (option && option.code !== lang) void setLanguage(option.code);
              }}
            >
              {UI_LANGUAGE_OPTIONS.map((option) => {
                const active = lang === option.code;
                return (
                  <Pressable
                    key={option.code}
                    testID={`profile-lang-${option.code}`}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: active }}
                    onPress={() => void setLanguage(option.code)}
                    style={{ flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center" }}
                  >
                    <Text allowFontScaling maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ fontSize: 15, color: active ? palette.indigo : palette.ink, fontWeight: active ? "700" : "500" }}>
                      {option.short}
                    </Text>
                  </Pressable>
                );
              })}
            </TabDrop>
          </GlassSurface>
          <Text testID="profile-lang-current" style={{ color: palette.ink, fontSize: 15, fontWeight: "600" }}>
            {UI_LANGUAGE_OPTIONS.find((option) => option.code === lang)?.label}
          </Text>
        </View>
        <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "progress.goal")}</Text>
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8 }}>
          {[1, 2, 3].map((n) => (
            <Pressable
              key={n}
              testID={`profile-goal-${n}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: currentGoal === n }}
              onPress={() => void chooseGoal(n)}
              style={{ flex: 1, minHeight: 44, borderRadius: 14, justifyContent: "center", alignItems: "center", borderWidth: 2, borderColor: currentGoal === n ? palette.indigo : palette.line, backgroundColor: currentGoal === n ? palette.sand : palette.paper }}
            >
              <Text style={{ color: palette.ink, fontWeight: currentGoal === n ? "700" : "500" }}>{t(lang, "profile.goalN", { n })}</Text>
            </Pressable>
          ))}
        </View>
        <AnswerModeSwitch showHint={false} />
        {toggle("translit", t(lang, "lesson.translit"), prefs.translit)}
        {toggle("niqqud", t(lang, "lesson.niqqud"), prefs.niqqud)}
        {flag("reminders") && remindersAvailable() ? (
          <Pressable
            testID="pref-reminder"
            accessibilityRole="switch"
            accessibilityLabel={t(lang, "reminders.setting")}
            accessibilityState={{ checked: prefs.reminderHour != null }}
            onPress={() => {
              if (prefs.reminderHour == null) {
                void setPrefs({ reminderAsked: true, reminderHour: 19, reminderMinute: 0 });
                void applyReminder(19, lang, 0);
              } else {
                void setPrefs({ reminderAsked: true, reminderHour: null });
                void applyReminder(null, lang);
              }
            }}
            style={{ minHeight: 48, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
          >
            <Text style={{ color: palette.ink, fontSize: 16 }}>{t(lang, "reminders.setting")}</Text>
            <Text style={{ color: palette.indigo, fontSize: 16 }}>{prefs.reminderHour == null ? t(lang, "reminders.off") : "19:00"}</Text>
          </Pressable>
        ) : null}
      </View>
      {paywallOn() ? (
        <Pressable testID="profile-plus" accessibilityRole="button" onPress={() => router.push("/plus")} style={[card, { minHeight: 56, justifyContent: "center" }]}>
          <Text style={{ color: palette.ink, fontSize: 17, fontWeight: "700" }}>{t(lang, "plus.title")}</Text>
          <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, plus.plus ? "plus.active" : "plus.subtitle")}</Text>
        </Pressable>
      ) : null}
      <BackupCard />
      <View style={card}>
        <Link href="/attribution" asChild>
          <Pressable testID="attribution-link" accessibilityRole="link" accessibilityLabel={t(lang, "attribution.open")} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: palette.indigo, fontWeight: "600", fontSize: 16 }}>{t(lang, "attribution.open")}</Text>
          </Pressable>
        </Link>
        <Link href="/privacy" asChild>
          <Pressable testID="privacy-link" accessibilityRole="link" accessibilityLabel={t(lang, "onboarding.privacy")} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: palette.indigo, fontWeight: "600", fontSize: 16 }}>{t(lang, "onboarding.privacy")}</Text>
          </Pressable>
        </Link>
        <Text style={{ color: palette.inkSoft, fontSize: 14, lineHeight: 20 }}>{t(lang, "profile.offline")}</Text>
        <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "profile.version", { version })}</Text>
        <Text style={{ color: palette.inkSoft, fontSize: 14, lineHeight: 20 }}>{t(lang, "profile.signOutNote")}</Text>
        <Pressable
          testID="sign-out"
          accessibilityRole="button"
          accessibilityLabel={t(lang, "profile.signOut")}
          onPress={() => {
            signOut();
            router.replace("/");
          }}
          style={{ minHeight: 48, justifyContent: "center", borderWidth: 1.5, borderColor: palette.pomegranate, borderRadius: 999, paddingHorizontal: 12 }}
        >
          <Text style={{ textAlign: "center", color: palette.pomegranate, fontWeight: "600" }}>{t(lang, "profile.signOut")}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View testID="profile" style={{ gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <BitiMascot size={72} mood="happy" lang={lang} />
        <View style={{ flex: 1, gap: 2 }}>
          <ScreenTitle>{user.display_name}</ScreenTitle>
          <Text style={{ color: palette.inkSoft, fontSize: 15 }}>
            {t(lang, courseKey)}
            {["he-uk", "he-es", "he-fr"].includes(user.course_id || "") ? ` · ${t(lang, "onboarding.betaBadge")}` : ""}
          </Text>
        </View>
      </View>
      {wide ? (
        <View style={{ flexDirection: "row", gap: 20, alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>{progress}</View>
          <View style={{ flex: 1 }}>{settings}</View>
        </View>
      ) : (
        <>
          {progress}
          {settings}
        </>
      )}
    </View>
  );
}
