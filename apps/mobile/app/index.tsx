import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { BitiMascot } from "@/components/BitiMascot";
import { ScreenTitle } from "@/components/ScreenTitle";
import { SignUpPanel } from "@/components/SignUpPanel";
import { connectionState, remoteEnabled, userFacingError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { COURSE_FOR_LANG, deviceUiLang } from "@/lib/device-lang";
import { t, type UiLang } from "@/lib/i18n";
import { markFirstScreen } from "@/lib/launch";
import { cloudSyncAvailable, restoreAccount } from "@/lib/progress-cloud";
import { markSignUpOffered } from "@/lib/social";
import { usePalette } from "@/lib/theme";
import { useSideInsets } from "@/lib/from-left";

const LANGS: { code: UiLang; label: string }[] = [
  { code: "en", label: "English" },
  { code: "ru", label: "Русский" },
  { code: "uk", label: "Українська" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
];

const COURSES = [
  ["he-ru", "onboarding.courseHeRu"],
  ["he-uk", "onboarding.courseHeUk"],
  ["he-en", "onboarding.courseHeEn"],
  ["he-es", "onboarding.courseHeEs"],
  ["he-fr", "onboarding.courseHeFr"],
] as const;

const MOTIVATIONS = [
  ["aliyah", "🏠"],
  ["work", "💼"],
  ["travel", "✈️"],
  ["family", "👨‍👩‍👧"],
] as const;

const BETA_COURSES = new Set<string>(["he-uk", "he-es", "he-fr"]);
const ALL_STEPS = ["welcome", "account", "course", "motivation", "goal", "name", "start"] as const;
type Step = (typeof ALL_STEPS)[number];
/** Sign-up comes right after the welcome screen; builds without Supabase skip it. */
const STEPS: readonly Step[] = cloudSyncAvailable() ? ALL_STEPS : ALL_STEPS.filter((s) => s !== "account");

/** One question per screen. The interface starts in the phone's language; it can be changed on the first screen. */
export default function Onboarding() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const { width } = useWindowDimensions();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const { enter, refresh, user, ready } = useAuth();
  const initialLang = useMemo(() => deviceUiLang(), []);
  const [lang, setLang] = useState<UiLang>(initialLang);
  const [langOpen, setLangOpen] = useState(false);
  const [course, setCourse] = useState(COURSE_FOR_LANG[initialLang]);
  const [motivation, setMotivation] = useState<string | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [step, setStep] = useState<Step>("welcome");
  const [error, setError] = useState<string | null>(null);
  const [offlineNote, setOfflineNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const index = STEPS.indexOf(step);

  // A returning learner goes straight to the lessons. Not while `go` is taking a new learner to the
  // level picker or the placement test: `enter` sets the user first, and this would override that route.
  const leaving = useRef(false);
  useEffect(() => {
    if (ready && user && !leaving.current) router.replace("/learn");
  }, [ready, user]);
  useEffect(() => {
    if (ready && !user) markFirstScreen();
  }, [ready, user]);

  if (!ready || user) {
    return (
      <View testID="session-resume" style={{ flex: 1, backgroundColor: palette.sand, padding: 24, justifyContent: "center" }}>
        <Text style={{ color: palette.inkSoft }}>{t(lang, "states.loading")}</Text>
      </View>
    );
  }

  async function go(to: "/learn" | "/placement" | "/level") {
    setBusy(true);
    setError(null);
    setOfflineNote(null);
    leaving.current = true;
    try {
      await enter({
        ui_language: lang,
        display_name: name.trim() || t(lang, "onboarding.learner"),
        motivation: motivation || "aliyah",
        course_id: course,
        daily_goal_lessons: goal || 1,
      });
      if (remoteEnabled() && connectionState() === "offline") setOfflineNote(t(lang, "onboarding.workingOffline"));
      router.replace(to);
    } catch (err) {
      leaving.current = false;
      setError(userFacingError(err, lang));
    } finally {
      setBusy(false);
    }
  }

  const next = () => setStep(STEPS[Math.min(STEPS.length - 1, index + 1)]);
  const back = () => setStep(STEPS[Math.max(0, index - 1)]);

  const option = (active: boolean) => ({
    minHeight: 60,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: active ? palette.correctBg : palette.paper,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: active ? palette.olive : palette.line,
  });

  const primary = (label: string, onPress: () => void, testID: string, disabled = false) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 48, justifyContent: "center", backgroundColor: disabled ? palette.sandDeep : palette.olive, borderRadius: 999, paddingHorizontal: 24 }}
    >
      <Text style={{ color: disabled ? palette.ink : palette.paper, textAlign: "center", fontWeight: "700", fontSize: 18 }}>{label}</Text>
    </Pressable>
  );

  const title = (text: string) => (
    <ScreenTitle testID={`onboarding-q-${step}`}>{text}</ScreenTitle>
  );

  let body: React.ReactNode = null;
  let footer: React.ReactNode = null;
  if (step === "welcome") {
    body = (
      <View style={{ gap: 16, alignItems: "center", paddingTop: 24 }}>
        <View testID="onboarding-hero">
          <BitiMascot mood="happy" size={width >= 768 ? 180 : 148} lang={lang} />
        </View>
        <Text testID="onboarding-title" style={{ fontSize: 32, lineHeight: 40, fontWeight: "700", color: palette.ink, textAlign: "center" }}>
          {t(lang, "onboarding.title")}
        </Text>
        <Text style={{ fontSize: 18, lineHeight: 26, color: palette.inkSoft, textAlign: "center" }}>{t(lang, "brand.tagline")}</Text>
        <Pressable testID="change-language" accessibilityRole="button" onPress={() => setLangOpen((v) => !v)} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>
            {t(lang, "onboarding.language")}: {LANGS.find((l) => l.code === lang)?.label || "English"} ▾
          </Text>
        </Pressable>
        {langOpen ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            {LANGS.map(({ code, label }) => (
              <Pressable
                key={code}
                testID={`lang-${code}`}
                accessibilityRole="button"
                accessibilityState={{ selected: lang === code }}
                onPress={() => {
                  setLang(code);
                  setCourse(COURSE_FOR_LANG[code]);
                  setLangOpen(false);
                }}
                style={{ minHeight: 44, justifyContent: "center", borderRadius: 999, paddingHorizontal: 16, backgroundColor: lang === code ? palette.indigo : palette.paper, borderWidth: 1, borderColor: palette.line }}
              >
                <Text style={{ color: lang === code ? palette.paper : palette.ink, fontSize: 15 }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    );
    footer = (
      <>
        {primary(t(lang, "onboarding.getStarted"), next, "onboarding-start")}
        <Pressable testID="privacy-link" accessibilityRole="link" accessibilityLabel={t(lang, "onboarding.privacy")} onPress={() => router.push("/privacy")} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ color: palette.indigo, textAlign: "center", fontSize: 15 }}>{t(lang, "onboarding.privacy")}</Text>
        </Pressable>
      </>
    );
  } else if (step === "course") {
    body = (
      <View style={{ gap: 12 }}>
        {title(t(lang, "onboarding.courseQuestion"))}
        {COURSES.map(([id, key]) => (
          <Pressable key={id} testID={`course-${id}`} accessibilityRole="radio" accessibilityState={{ selected: course === id }} onPress={() => setCourse(id)} style={option(course === id)}>
            <Text style={{ color: palette.ink, fontSize: 18, flex: 1 }}>{t(lang, key)}</Text>
            {BETA_COURSES.has(id) ? (
              <View testID={`course-${id}-beta-badge`} style={{ borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: palette.sand }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: palette.indigo }}>{t(lang, "onboarding.betaBadge")}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
        {BETA_COURSES.has(course) ? (
          <Text testID="course-beta" style={{ fontSize: 15, lineHeight: 22, color: palette.inkSoft }}>
            {t(lang, "onboarding.betaCourse")}
          </Text>
        ) : null}
      </View>
    );
    footer = primary(t(lang, "onboarding.continue"), next, "onboarding-next");
  } else if (step === "motivation") {
    body = (
      <View style={{ gap: 12 }}>
        {title(t(lang, "onboarding.motivation"))}
        {MOTIVATIONS.map(([id, icon]) => (
          <Pressable key={id} testID={`motivation-${id}`} accessibilityRole="radio" accessibilityState={{ selected: motivation === id }} onPress={() => setMotivation(id)} style={option(motivation === id)}>
            <Text style={{ fontSize: 26, color: palette.ink }}>{icon}</Text>
            <Text style={{ color: palette.ink, fontSize: 18, flex: 1 }}>{t(lang, `onboarding.${id}`)}</Text>
          </Pressable>
        ))}
      </View>
    );
    footer = primary(t(lang, "onboarding.continue"), next, "onboarding-next", !motivation);
  } else if (step === "goal") {
    body = (
      <View style={{ gap: 12 }}>
        {title(t(lang, "onboarding.goalQuestion"))}
        {[1, 2, 3].map((n) => (
          <Pressable key={n} testID={`goal-${n}`} accessibilityRole="radio" accessibilityState={{ selected: goal === n }} onPress={() => setGoal(n)} style={option(goal === n)}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: palette.ink, fontSize: 18, fontWeight: "700" }}>{t(lang, `onboarding.goal${n}`)}</Text>
              <Text style={{ color: palette.inkSoft, fontSize: 15 }}>{t(lang, "onboarding.goalLessons", { n, min: n * 5 })}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    );
    footer = primary(t(lang, "onboarding.continue"), next, "onboarding-next", !goal);
  } else if (step === "account") {
    const leave = () => {
      void markSignUpOffered();
      next();
    };
    // Signed in to an account that already exists: take its course, name, goal, reason and progress
    // from the server and open the lessons. Only a brand-new account goes on through onboarding.
    const signedIn = async () => {
      void markSignUpOffered();
      setBusy(true);
      leaving.current = true;
      const result = await restoreAccount(async (saved) => {
        await enter({
          ui_language: saved.ui_language || lang,
          display_name: saved.display_name || t(lang, "onboarding.learner"),
          motivation: saved.motivation || "aliyah",
          course_id: saved.course_id || course,
          daily_goal_lessons: saved.daily_goal_lessons ?? 1,
        });
      });
      if (result === "restored" || result === "merged") {
        await refresh();
        router.replace("/learn");
        return;
      }
      leaving.current = false;
      setBusy(false);
      next();
    };
    body = <SignUpPanel lang={lang} onDone={() => void signedIn()} />;
    footer = (
      <Pressable testID="onboarding-later" accessibilityRole="button" accessibilityLabel={t(lang, "social.guest.later")} onPress={leave} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ color: palette.inkSoft, textAlign: "center", fontSize: 15 }}>{t(lang, "social.guest.later")}</Text>
      </Pressable>
    );
  } else if (step === "name") {
    body = (
      <View style={{ gap: 12 }}>
        {title(t(lang, "onboarding.namePrompt"))}
        <TextInput
          testID="onboarding-name"
          value={name}
          onChangeText={setName}
          autoFocus={Platform.OS !== "web"}
          placeholder={t(lang, "onboarding.learner")}
          placeholderTextColor={palette.inkSoft}
          accessibilityLabel={t(lang, "onboarding.namePrompt")}
          style={{ borderWidth: 2, borderColor: palette.line, backgroundColor: palette.paper, borderRadius: 18, padding: 16, fontSize: 20, color: palette.ink }}
        />
        <Text style={{ color: palette.inkSoft, fontSize: 15 }}>{t(lang, "onboarding.nameOptional")}</Text>
      </View>
    );
    footer = primary(t(lang, "onboarding.continue"), next, "onboarding-next");
  } else {
    body = (
      <View style={{ gap: 14, alignItems: "center", paddingTop: 12 }}>
        <BitiMascot mood="happy" size={120} lang={lang} />
        {title(t(lang, "onboarding.whereStart"))}
        <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 24, textAlign: "center" }}>{t(lang, "onboarding.whereStartNote")}</Text>
      </View>
    );
    footer = (
      <>
        {offlineNote ? <Text testID="onboarding-offline" style={{ color: palette.almost }}>{offlineNote}</Text> : null}
        {error ? (
          <Text testID="onboarding-error" style={{ color: palette.incorrect, fontSize: 15 }}>
            {error}
          </Text>
        ) : null}
        {primary(t(lang, "onboarding.skip"), () => go("/learn"), "start-alef", busy)}
        <Pressable
          testID="start-placement"
          accessibilityRole="button"
          disabled={busy}
          onPress={() => go("/placement")}
          style={{ minHeight: 48, justifyContent: "center", borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.paper, padding: 14, borderRadius: 999 }}
        >
          <Text style={{ color: palette.ink, textAlign: "center", fontSize: 17, fontWeight: "600" }}>{t(lang, "onboarding.placement")}</Text>
        </Pressable>
        <Pressable
          testID="choose-level"
          accessibilityRole="button"
          disabled={busy}
          onPress={() => go("/level")}
          style={{ minHeight: 48, justifyContent: "center", borderWidth: 1.5, borderColor: palette.line, backgroundColor: palette.paper, padding: 14, borderRadius: 999 }}
        >
          <Text style={{ color: palette.ink, textAlign: "center", fontSize: 17, fontWeight: "600" }}>{t(lang, "onboarding.chooseLevel")}</Text>
        </Pressable>
      </>
    );
  }

  return (
    <View testID="onboarding" style={{ flex: 1, backgroundColor: palette.sand, paddingTop: topInset, paddingBottom: bottomInset + 16, paddingLeft: side.left, paddingRight: side.right }}>
      <View style={{ width: "100%", maxWidth: 560, alignSelf: "center", flex: 1, paddingHorizontal: 24 }}>
        {index > 0 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
            <Pressable testID="onboarding-back" accessibilityRole="button" accessibilityLabel={t(lang, "onboarding.back")} onPress={back} hitSlop={8} style={{ width: 44, height: 44, justifyContent: "center" }}>
              <Text style={{ fontSize: 26, color: palette.inkSoft }}>‹</Text>
            </Pressable>
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: STEPS.length - 1, now: index }} style={{ flex: 1, height: 10, borderRadius: 999, backgroundColor: palette.track, overflow: "hidden" }}>
              <View style={{ width: `${Math.round((index / (STEPS.length - 1)) * 100)}%`, height: "100%", backgroundColor: palette.indigo }} />
            </View>
          </View>
        ) : null}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 16, gap: 16 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {body}
        </ScrollView>
        <View style={{ gap: 10 }}>{footer}</View>
      </View>
    </View>
  );
}
