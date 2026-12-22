import { Card, Chip } from "@/components/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { sameData } from "@/lib/same";
import { Pressable, Text, View } from "react-native";
import { Link, router, useFocusEffect, type Href } from "expo-router";
import Constants from "expo-constants";
import { SupportLink } from "@/components/SupportLink";
import { AnswerModeSwitch } from "@/components/AnswerModeSwitch";
import { BackupCard } from "@/components/BackupCard";
import { cloudSyncAvailable } from "@/lib/progress-cloud";
import { knownHandle } from "@/lib/social";
import { BitiLinkCard, MemoryCard } from "@/components/MotivationCards";
import { BitiMascot } from "@/components/BitiMascot";
import { ScreenTitle } from "@/components/ScreenTitle";
import { TabDrop } from "@/components/TabDrop";
import { Shell, useWide } from "@/components/Shell";
import { api } from "@/lib/api";
import { useA11y } from "@/lib/a11y";
import { useAuth } from "@/lib/auth";
import { flag } from "@/lib/flags";
import { toggleFpsMeter } from "@/lib/fps-store";
import { GlassSurface } from "@/lib/glass";
import { paywallOn, useEntitlement } from "@/lib/entitlements";
import { t } from "@/lib/i18n";
import { UI_LANGUAGE_OPTIONS } from "@/lib/ui-language";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { applyReminder, remindersAvailable } from "@/lib/reminders";
import { afterDrop } from "@/lib/tab-switch";
import { usePalette } from "@/lib/theme";

const COURSE_KEY: Record<string, string> = {
  "he-ru": "onboarding.courseHeRu",
  "he-uk": "onboarding.courseHeUk",
  "he-en": "onboarding.courseHeEn",
  "he-es": "onboarding.courseHeEs",
  "he-fr": "onboarding.courseHeFr",
};

type Stats = { lessons_done: number; words: number; xp: number; streak: number; badges: number; freezes?: number; usual_hour?: number };

let statsCache: Stats | null = null;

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
  const [stats, setStats] = useState<Stats | null>(statsCache);
  const [goal, setGoal] = useState<number | null>(null);
  // Three quick taps on the version line switch the hidden FPS meter on or off (for build testing).
  const versionTaps = useRef({ n: 0, at: 0 });
  const onVersionTap = () => {
    const now = Date.now();
    const v = versionTaps.current;
    v.n = now - v.at < 1200 ? v.n + 1 : 1;
    v.at = now;
    if (v.n >= 3) {
      v.n = 0;
      toggleFpsMeter();
    }
  };
  // Same screen, mounted in three steps: the top paints first, the lower cards follow a frame or two later.
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (stage >= 2) return;
    const id = setTimeout(() => setStage(stage + 1), stage === 0 ? 30 : 90);
    return () => clearTimeout(id);
  }, [stage]);
  // The screen stays mounted: refresh on every visit, after the drop has settled, and only re-render on new data.
  useFocusEffect(
    useCallback(() => {
      const job = afterDrop(() => {
        refresh().catch(() => undefined);
        api<Stats>("/me/stats")
          .then((next) => {
            if (sameData(statsCache, next)) return;
            statsCache = next;
            setStats(next);
          })
          .catch(() => undefined);
      });
      return () => job.cancel();
    }, [refresh]),
  );
  // The reminder follows the hour the learner usually finishes lessons.
  const usualHour = stats?.usual_hour;
  useEffect(() => {
    if (usualHour == null || prefs.reminderHour == null || usualHour === prefs.reminderHour || !remindersAvailable()) return;
    void setPrefs({ reminderHour: usualHour, reminderMinute: 0 });
    void applyReminder(usualHour, lang, 0);
  }, [usualHour, prefs.reminderHour, lang]);
  if (!user) return <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>;
  const build = Constants.expoConfig?.ios?.buildNumber;
  const version = `${Constants.expoConfig?.version || "1.0.0"}${build ? ` (${build})` : ""}`;
  const courseKey = COURSE_KEY[user.course_id || "he-en"] || "onboarding.courseHeEn";
  const currentGoal = goal ?? user.daily_goal_lessons ?? 1;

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
      <View style={{ width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: on ? palette.indigo : palette.track, alignItems: on ? "flex-end" : "flex-start" }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: palette.paper }} />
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
        <Card key={label} radius={22} padding={16} gap={4} style={{ flexBasis: "46%", flexGrow: 1 }}>
          <Text style={{ fontSize: 22, color: palette.ink }}>{icon}</Text>
          <Text style={{ fontSize: 26, fontWeight: "700", color: palette.ink }}>{value}</Text>
          <Text style={{ fontSize: 14, color: palette.inkSoft }}>{label}</Text>
        </Card>
      ))}
    </View>
  );

  const memory = (
    <View style={{ gap: 16 }}>
      <MemoryCard lang={lang} words={stats?.words ?? 0} freezes={stats?.freezes ?? 0} />
      <BitiLinkCard lang={lang} />
    </View>
  );

  const settings = (
    <View style={{ gap: 14 }}>
      <Card testID="profile-settings" gap={12}>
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
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {UI_LANGUAGE_OPTIONS.map((option) => (
              <Chip
                key={option.code}
                testID={`profile-lang-${option.code}`}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                on={lang === option.code}
                label={option.label}
                height={44}
                fontSize={15}
                onPress={() => void setLanguage(option.code)}
              />
            ))}
          </View>
        </View>
        <View testID="profile-theme" accessibilityRole="radiogroup" style={{ gap: 8 }}>
          <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "profile.theme")}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(["system", "light", "dark"] as const).map((option) => (
              <Chip
                key={option}
                testID={`profile-theme-${option}`}
                accessibilityRole="radio"
                on={prefs.theme === option}
                label={t(lang, option === "system" ? "profile.themeSystem" : option === "light" ? "profile.themeLight" : "profile.themeDark")}
                height={44}
                fontSize={15}
                flex={1}
                onPress={() => void setPrefs({ theme: option })}
              />
            ))}
          </View>
        </View>
        <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "progress.goal")}</Text>
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8 }}>
          {[1, 2, 3].map((n) => (
            <Chip
              key={n}
              testID={`profile-goal-${n}`}
              accessibilityRole="radio"
              on={currentGoal === n}
              label={t(lang, "profile.goalN", { n })}
              height={44}
              fontSize={15}
              flex={1}
              onPress={() => void chooseGoal(n)}
            />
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
                const hour = stats?.usual_hour ?? 19;
                void setPrefs({ reminderAsked: true, reminderHour: hour, reminderMinute: 0 });
                void applyReminder(hour, lang, 0);
              } else {
                void setPrefs({ reminderAsked: true, reminderHour: null });
                void applyReminder(null, lang);
              }
            }}
            style={{ minHeight: 48, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
          >
            <Text style={{ color: palette.ink, fontSize: 16 }}>{t(lang, "reminders.setting")}</Text>
            <Text style={{ color: palette.indigo, fontSize: 16 }}>{prefs.reminderHour == null ? t(lang, "reminders.off") : `${String(prefs.reminderHour).padStart(2, "0")}:${String(prefs.reminderMinute).padStart(2, "0")}`}</Text>
          </Pressable>
        ) : null}
        {flag("reminders") && remindersAvailable() && prefs.reminderHour != null ? <Text style={{ color: palette.inkSoft, fontSize: 13 }}>{t(lang, "reminders.adaptiveNote")}</Text> : null}
      </Card>
      {paywallOn() ? (
        <Pressable testID="profile-plus" accessibilityRole="button" onPress={() => router.push("/plus")} style={{ minHeight: 56 }}>
          <Card gap={12}>
            <Text style={{ color: palette.ink, fontSize: 17, fontWeight: "700" }}>{t(lang, "plus.title")}</Text>
            <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, plus.plus ? "plus.active" : "plus.subtitle")}</Text>
          </Card>
        </Pressable>
      ) : null}
      {cloudSyncAvailable() ? (
        <Pressable testID="profile-account" accessibilityRole="button" onPress={() => router.push("/account")} style={{ minHeight: 56 }}>
          <Card gap={8}>
            <Text style={{ color: palette.ink, fontSize: 17, fontWeight: "700" }}>{t(lang, "social.entry.title")}</Text>
            <Text style={{ color: palette.inkSoft, fontSize: 14, lineHeight: 20 }}>
              {knownHandle() ? t(lang, "social.entry.member", { handle: knownHandle() as string }) : t(lang, "social.entry.guest")}
            </Text>
          </Card>
        </Pressable>
      ) : null}
      {cloudSyncAvailable() && knownHandle() ? (
        <Pressable testID="profile-league" accessibilityRole="button" onPress={() => router.navigate("/leagues")} style={{ minHeight: 56 }}>
          <Card gap={8}>
            <Text style={{ color: palette.ink, fontSize: 17, fontWeight: "700" }}>{t(lang, "social.leagueScreen.title")}</Text>
            <Text style={{ color: palette.inkSoft, fontSize: 14, lineHeight: 20 }}>{t(lang, "social.leagueScreen.entry")}</Text>
          </Card>
        </Pressable>
      ) : null}
      <BackupCard />
      <Card gap={12}>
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
        <Link href="/terms" asChild>
          <Pressable testID="terms-link" accessibilityRole="link" accessibilityLabel={t(lang, "social.terms.title")} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: palette.indigo, fontWeight: "600", fontSize: 16 }}>{t(lang, "social.terms.title")}</Text>
          </Pressable>
        </Link>
        <SupportLink lang={lang} testID="profile-support" />
        <Text style={{ color: palette.inkSoft, fontSize: 14, lineHeight: 20 }}>{t(lang, "profile.offline")}</Text>
        <Pressable testID="version-line" accessible={false} onPress={onVersionTap}>
          <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "profile.version", { version })}</Text>
        </Pressable>
        {/* Dev spike only (flag `pronunciation`, off in every build): English on purpose, never shown to learners. */}
        {flag("pronunciation") ? (
          <Pressable testID="profile-pronunciation-spike" accessibilityRole="button" onPress={() => router.push("/dev/pronunciation-spike" as Href)} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: palette.indigo, fontSize: 14 }}>Pronunciation spike (dev)</Text>
          </Pressable>
        ) : null}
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
      </Card>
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
          <View style={{ flex: 1, gap: 16 }}>
            {progress}
            {stage >= 1 ? memory : null}
          </View>
          <View style={{ flex: 1 }}>{stage >= 2 ? settings : null}</View>
        </View>
      ) : (
        <>
          {progress}
          {stage >= 1 ? memory : null}
          {stage >= 2 ? settings : null}
        </>
      )}
    </View>
  );
}
