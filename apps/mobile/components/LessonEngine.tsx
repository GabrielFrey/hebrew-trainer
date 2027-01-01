/**
 * Interactive lesson player for `lessonEngineV2`.
 * The state machine and the challenges live in lib/lesson-engine.ts. This file only renders them.
 * Glass is limited to the check button. Body text sits on the sand/paper surfaces.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, Pressable, Text, useWindowDimensions, Vibration, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { AmbientBackground } from "@/components/AmbientBackground";
import { LessonRewards, type LessonRewardsData } from "@/components/LessonRewards";
import { AnimatedBiti } from "@/components/AnimatedBiti";
import { BitiReaction } from "@/components/BitiReaction";
import { useShellFooter } from "@/components/Shell";
import { Card, GlassProgress, Pill, PrimaryButton, SecondaryButton } from "@/components/ui";
import { HebrewKeyboard } from "@/components/HebrewKeyboard";
import { LetterTiles } from "@/components/LetterTiles";
import { LessonGuide } from "@/components/LessonGuide";
import { HebrewText } from "@/components/HebrewText";
import { AudioButton } from "@/components/AudioButton";
import { DescribePicture } from "@/components/DescribePicture";
import { PronounceStep } from "@/components/PronounceStep";
import { GlassSurface } from "@/lib/glass";
import { api, type Lesson } from "@/lib/api";
import { playAudio } from "@/lib/audio";
import { isolateHebrew } from "@/lib/bidi";
import { glossText, loc, t, tp, type UiLang } from "@/lib/i18n";
import {
  engineProgress,
  freshMatchBoard,
  matchLabel,
  nikudFaded,
  startEngine,
  stepEngine,
  tapMatchTile,
  type EngineState,
  type LessonChallenge,
  type MatchBoard,
  type RelatedWord,
} from "@/lib/lesson-engine";
import { speechPause } from "@/lib/speech-pause-store";
import { useGlassTokens, usePalette } from "@/lib/theme";
import { translitOf } from "@/lib/translit";
import { adaptTranslit } from "@/lib/translit-lang";
import { useFoldPosture } from "@/lib/use-fold";
import { patternForChallenge } from "@/lib/mistake-pattern";
import { logMistake } from "@/lib/mistake-log";
import { explainMistake } from "@/lib/tutor";

type Grade = { result: string; rule_ids?: string[] };
type Done = LessonRewardsData & { accuracy: number; xp_awarded: number; words_total?: number };

const ICONS: Record<string, string> = { noun: "◆", verb: "▸", adjective: "●", adverb: "✦", other: "○" };

function iconFor(icon?: string): string {
  if (!icon) return ICONS.other;
  return ICONS[icon] || ICONS.other;
}

function playTone(correct: boolean) {
  const source = correct ? require("../assets/sfx/correct.wav") : require("../assets/sfx/wrong.wav");
  void import("expo-audio")
    .then(({ createAudioPlayer }) => {
      const player = createAudioPlayer(source);
      player.play();
    })
    .catch(() => undefined);
}

/** A single letter asked for with its dagesh (בּ): the keyboard then needs that mark. */
function wantsDagesh(pointed: string | undefined): boolean {
  const text = pointed || "";
  return text.includes("\u05BC") && text.replace(/[\u0591-\u05C7]/g, "").length === 1;
}

export function LessonEngine({
  lesson,
  attempt,
  lang,
  niqqud,
  translit,
  stabilityFor,
  onClose,
  onFinished,
}: {
  lesson: Lesson;
  attempt: string | null;
  lang: UiLang;
  niqqud: boolean;
  translit: boolean;
  stabilityFor: (lexemeId: string) => number | undefined;
  onClose: () => void;
  onFinished: () => void;
}) {
  const palette = usePalette();
  const glass = useGlassTokens();
  const tabletop = useFoldPosture() === "tabletop";
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Decided once, as the lesson opens: while "I can't speak now" lasts, the say-it-aloud step is left out.
  const [quiet] = useState(() => speechPause.active());
  const challenges = useMemo(() => ((lesson.challenges || []) as LessonChallenge[]).filter((item) => !quiet || item.kind !== "pronounce"), [lesson.challenges, quiet]);
  const [state, setState] = useState<EngineState>(() => startEngine(challenges.map((item) => item.id)));
  const [choice, setChoice] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [fullKeys, setFullKeys] = useState(false);
  // The explanation opens first and stays one tap away for the rest of the lesson.
  const [guideOpen, setGuideOpen] = useState(() => Boolean(lesson.guide));
  const [bank, setBank] = useState<string[]>([]);
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [xray, setXray] = useState(false);
  const [street, setStreet] = useState(false);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [expected, setExpected] = useState<string | null>(null);
  // A local explanation after a mistake, only when its type is known. Never an AI call while the core is off.
  const [hint, setHint] = useState<{ id: string; text: string } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The phrase of a "say it aloud" step was tried: the button says "Next" instead of "I can't speak now". */
  const [spoke, setSpoke] = useState(false);
  const bar = useRef(new Animated.Value(0)).current;
  const current = challenges.find((item) => item.id === state.queue[state.cursor]);

  useEffect(() => {
    const target = engineProgress(state, challenges);
    const spring = { toValue: target, useNativeDriver: false, speed: 14, bounciness: state.requeued ? 8 : 4 };
    if (state.requeued) {
      Animated.sequence([
        Animated.timing(bar, { toValue: Math.min(1, target + 0.06), duration: 80, useNativeDriver: false }),
        Animated.spring(bar, spring),
      ]).start();
    } else {
      Animated.spring(bar, spring).start();
    }
  }, [bar, challenges, state]);

  function resetAnswer() {
    setChoice(null);
    setTyped("");
    setFullKeys(false);
    setBank([]);
    setPairs({});
    setXray(false);
    setStreet(false);
    setGrade(null);
    setExpected(null);
    setSpoke(false);
  }

  async function finishLesson() {
    if (!attempt) return;
    setBusy(true);
    try {
      const res = await api<Done>(`/attempts/${attempt}/complete`, { method: "POST" });
      setDone(res);
      if (lesson.kind === "exam") {
        void api("/me/exams", {
          method: "POST",
          body: JSON.stringify({ slug: lesson.slug, best: res.accuracy, passed: Boolean(res.passed) }),
        }).catch(() => undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "lesson.error"));
    } finally {
      setBusy(false);
    }
  }

  const exam = lesson.kind === "exam";
  function advance(state: EngineState, event: { type: "check"; correct: boolean } | { type: "show" } | { type: "continue" }) {
    return stepEngine(state, event, challenges, exam ? { exam: true } : undefined);
  }

  function advanceIntro() {
    if (!current || !seenOnly || state.phase !== "answering") return;
    const checked = advance(state, { type: "check", correct: true });
    const shown = advance(checked, { type: "show" });
    const next = advance(shown, { type: "continue" });
    setState(next);
    resetAnswer();
    if (next.phase === "completed") void finishLesson();
  }

  async function check(matchOverride?: Record<string, string>) {
    if (!current || !attempt || busy || state.phase !== "answering" || seenOnly) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { exercise_id: current.id, answer_mode: "he" };
      if (current.kind === "wordBank") payload.value = bank;
      else if (current.kind === "matchPairs") payload.pairs = matchOverride || pairs;
      else if (current.kind === "freeInput") payload.value = typed;
      else payload.value = choice;
      const res = await api<{ grade: Grade; expected?: string | null; bonus?: number }>(`/attempts/${attempt}/submit`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const correct = res.grade.result === "correct";
      setGrade(res.grade);
      setExpected(res.expected || null);
      setHint(null);
      if (res.grade.result === "incorrect" || res.grade.result === "almost") void noteMistake(current, res.grade, res.expected || null, typeof payload.value === "string" ? payload.value : "");
      Vibration.vibrate(correct ? 12 : [0, 28, 40, 28]);
      playTone(correct);
      setState((prev) => {
        const checked = advance({ ...prev, phase: "answering" }, { type: "check", correct });
        return advance(checked, { type: "show" });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "lesson.error"));
      setState((prev) => ({ ...prev, phase: "answering" }));
    } finally {
      setBusy(false);
    }
  }

  async function noteMistake(challenge: LessonChallenge, graded: Grade, expectedHe: string | null, typedAnswer: string) {
    const pattern = patternForChallenge({
      kind: challenge.kind,
      typed: typedAnswer,
      expected: expectedHe,
      hebrewNikud: challenge.hebrewNikud,
      hebrewClean: challenge.hebrewClean,
      ruleIds: graded.rule_ids,
    });
    void logMistake({ id: challenge.id, kind: challenge.kind, pattern });
    if (!pattern) return;
    const reply = await explainMistake({ ui_language: lang, exercise_type: challenge.kind, pattern });
    const text = reply.summary.trim();
    if (text) setHint({ id: challenge.id, text });
  }

  async function continueOn() {
    if (state.phase !== "feedbackShown") return;
    setHint(null);
    const next = advance(state, { type: "continue" });
    setState(next);
    resetAnswer();
    if (next.phase === "completed") void finishLesson();
  }

  /** describe_picture grades itself on the device; it is ungraded for XP, so just step the machine. */
  function finishDescribe(correct: boolean) {
    if (state.phase !== "answering") return;
    const checked = advance(state, { type: "check", correct });
    const shown = advance(checked, { type: "show" });
    const next = advance(shown, { type: "continue" });
    setState(next);
    resetAnswer();
    if (next.phase === "completed") void finishLesson();
  }

  const width = bar.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  const faded = current?.lexemeId ? nikudFaded(stabilityFor(current.lexemeId)) : false;
  const showPoints = niqqud && (!faded || xray);
  const sheetOk = grade?.result === "correct";

  // Steps with nothing to check: the learner reads (or says) them and goes on.
  const seenOnly = current?.kind === "newWord" || current?.kind === "pronounce";
  const unsaid = current?.kind === "pronounce" && !spoke;
  const ready = current
    ? seenOnly ||
      (current.kind === "wordBank" && bank.length >= 3) ||
      (current.kind === "matchPairs" && Boolean(current.left) && Object.keys(pairs).length === current.left?.length) ||
      (current.kind === "freeInput" && typed.trim().length > 0) ||
      ((current.kind === "multipleChoice" || current.kind === "listening" || current.kind === "clozeDialogue") && Boolean(choice))
    : false;

  const actions =
    current && !done ? (
      <View style={{ gap: 12 }}>
        {state.phase === "answering" ? (
          <PrimaryButton
            testID="engine-check"
            label={unsaid ? t(lang, "pronounce.cantSpeak") : seenOnly ? t(lang, "engine.next") : t(lang, "engine.check")}
            disabled={!ready || busy}
            onPress={() => {
              if (unsaid) speechPause.start();
              void (seenOnly ? advanceIntro() : check());
            }}
          />
        ) : null}
        {current.kind === "pronounce" && state.phase === "answering" ? (
          // Hidden but still in place once the phrase was said, so the button stays where it was.
          <Text testID="engine-speech-pause" accessibilityElementsHidden={!unsaid} importantForAccessibility={unsaid ? "auto" : "no-hide-descendants"} style={{ opacity: unsaid ? 1 : 0, color: palette.inkSoft, fontSize: 14, lineHeight: 20, textAlign: "center" }}>{t(lang, "pronounce.cantSpeakNote")}</Text>
        ) : null}
        {state.phase === "checking" ? <Text style={{ color: palette.inkSoft }}>{t(lang, "engine.checking")}</Text> : null}
        {state.phase === "feedbackShown" && grade ? (
          <View
            testID="engine-feedback"
            style={{
              borderRadius: 28,
              padding: 16,
              gap: 8,
              backgroundColor: sheetOk ? glass.okSurface : glass.badSurface,
              borderWidth: 1,
              borderColor: sheetOk ? palette.correct : palette.incorrect,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <BitiReaction correct={Boolean(sheetOk)} lang={lang} size={56} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: glass.onSheet, fontSize: 20, fontWeight: "700" }}>{sheetOk ? t(lang, "engine.correct") : t(lang, "engine.incorrect")}</Text>
                {state.lastBonus > 0 ? <Text style={{ color: glass.onSheet, fontWeight: "700" }}>{t(lang, "engine.bonus", { xp: state.lastBonus })}</Text> : null}
              </View>
            </View>
            {!sheetOk && expected ? (
              <HebrewText pointed={expected} showNiqqud style={{ fontSize: 22, color: glass.onSheet, writingDirection: "rtl" }}>
                {expected}
              </HebrewText>
            ) : null}
            {current.reveal ? (
              <View testID="engine-reveal" style={{ gap: 2 }}>
                {sheetOk ? <Text style={{ fontSize: 20, color: glass.onSheet, writingDirection: "rtl", textAlign: "right" }}>{current.reveal.he}</Text> : null}
                {translit && (current.reveal.translit || translitOf(current.reveal.he)) ? (
                  <Text style={{ color: glass.onSheet, fontSize: 15, fontStyle: "italic", textAlign: "right" }}>{adaptTranslit(lang, current.reveal.translit || translitOf(current.reveal.he))}</Text>
                ) : null}
                {glossText(current.reveal.tr, lang) ? <Text style={{ color: glass.onSheet, fontSize: 16 }}>{glossText(current.reveal.tr, lang)}</Text> : null}
              </View>
            ) : null}
            {current.shoresh && current.shoreshFamily && current.shoreshFamily.length >= 2 ? (
              <View testID="engine-shoresh" style={{ gap: 4 }}>
                <Text style={{ color: glass.onSheet, fontWeight: "700" }}>{t(lang, "engine.shoresh")}: {current.shoresh}</Text>
                {current.shoreshFamily.slice(0, 3).map((item) => (
                  <Text key={item.he} style={{ color: glass.onSheet, writingDirection: "rtl", textAlign: "right" }}>
                    {item.he}{translit && (item.translit || translitOf(item.he)) ? ` (${adaptTranslit(lang, item.translit || translitOf(item.he))})` : ""} · {glossText(item.label, lang)}
                  </Text>
                ))}
              </View>
            ) : null}
            {!sheetOk && hint && hint.id === current.id ? (
              <View testID="engine-mistake-hint" style={{ gap: 4 }}>
                <Text style={{ color: glass.onSheet, fontSize: 15 }}>{hint.text}</Text>
                {lesson.guide ? (
                  <Pressable testID="engine-mistake-more" accessibilityRole="link" onPress={() => setGuideOpen(true)} style={{ minHeight: 44, justifyContent: "center" }}>
                    <Text style={{ color: glass.onSheet, fontSize: 15, fontWeight: "700", textDecorationLine: "underline" }}>{t(lang, "mistake.more")}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <Pressable
              testID="engine-continue"
              accessibilityRole="button"
              accessibilityLabel={t(lang, "engine.continue")}
              onPress={() => void continueOn()}
              style={{ minHeight: 52, borderRadius: 26, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", marginTop: 4 }}
            >
              <Text style={{ color: "#111827", fontSize: 17, fontWeight: "700" }}>{t(lang, "engine.continue")}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    ) : null;
  const pinned = useShellFooter(guideOpen ? null : actions);


  if (done) {
    const percent = Math.round((done.accuracy || 0) * 100);
    if (lesson.kind === "exam") {
      const ok = done.passed !== false;
      return (
        <GlassSurface testID={ok ? "exam-pass" : "exam-fail"} variant="content" style={{ borderRadius: 28 }}>
        <AmbientBackground boost />
        <View style={{ gap: 16, padding: 24 }}>
          <Text style={{ fontSize: 28, fontWeight: "700", color: palette.ink }}>{t(lang, ok ? "exam.passed" : "exam.failed")}</Text>
          <Text testID="exam-score" style={{ color: palette.ink, fontSize: 18 }}>{t(lang, "exam.score", { percent })}</Text>
          <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 23 }}>{t(lang, ok ? "exam.passedNote" : "exam.failedNote")}</Text>
          <PrimaryButton testID="engine-finish" label={t(lang, "engine.finish")} onPress={onFinished} />
        </View>
        </GlassSurface>
      );
    }
    return (
      <GlassSurface testID="engine-done" variant="content" style={{ borderRadius: 28 }}>
        <AmbientBackground boost />
        <View style={{ gap: 16, padding: 24, alignItems: "center" }}>
          <AnimatedBiti size={done.word_milestone ? 128 : 96} mood="happy" lang={lang} state={done.word_milestone ? "milestone" : "cheer"} />
          <Text style={{ fontSize: 28, fontWeight: "700", color: palette.ink, textAlign: "center" }}>{t(lang, done.passed === false ? "engine.notPassed" : "engine.done")}</Text>
          <Text style={{ color: palette.ink, fontSize: 18 }}>{t(lang, "engine.accuracy", { pct: percent })}</Text>
          <LessonRewards lang={lang} done={done} />
          {done.passed === false ? <Text testID="engine-need-pass" style={{ color: palette.inkSoft, fontSize: 16, textAlign: "center" }}>{t(lang, "engine.needPass", { need: Math.round(lesson.threshold * 100) })}</Text> : null}
          {done.xp_awarded > 0 ? (
            <Pill icon="⭐" value={t(lang, "engine.bonus", { xp: done.xp_awarded })} color={palette.gold} />
          ) : (
            <View testID="engine-no-xp" style={{ alignItems: "center", gap: 2 }}>
              <Pill icon="⭐" value={t(lang, "lessonComplete.noXp")} color={glass.muted} />
              <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "lessonComplete.noXpCaption")}</Text>
            </View>
          )}
          <View style={{ alignSelf: "stretch" }}>
            <PrimaryButton testID="engine-finish" label={t(lang, "engine.finish")} onPress={onFinished} />
          </View>
        </View>
      </GlassSurface>
    );
  }

  if (!current) return <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>;

  const typing = current.kind === "freeInput";
  // The lesson's explanation, next to the words it is about. Generated lessons only repeat their title there.
  const explained = loc(lesson.explanation, lang);
  const introduces = challenges.some((item) => item.kind === "newWord");
  const note = explained && explained !== loc(lesson.title, lang) && (introduces ? current.kind === "newWord" : state.cursor === 0) ? explained : "";
  const showKeyboard = typing && state.phase === "answering";
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  // Focused shell already pads the top inset, 16px of scroll padding, and 32px plus the bottom inset.
  const available = Math.max(320, windowHeight - topInset - 16 - (32 + bottomInset));
  const typedGloss = glossText(current.translation, lang);
  const letterCount = (current.hebrewClean || "").replace(/[^\u05D0-\u05EA]/g, "").length;

  if (guideOpen && lesson.guide) {
    return (
      <View testID="lesson-engine" style={{ gap: 16 }}>
        <Pressable testID="engine-close" accessibilityRole="button" accessibilityLabel={t(lang, "lesson.close")} onPress={onClose} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <GlassSurface style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: palette.ink, fontSize: 22 }}>×</Text>
          </GlassSurface>
        </Pressable>
        <LessonGuide
          guide={lesson.guide}
          intro={explained && explained !== loc(lesson.title, lang) ? explained : ""}
          lang={lang}
          showPoints={niqqud}
          translit={translit}
          onStart={() => setGuideOpen(false)}
        />
      </View>
    );
  }

  if (current.kind === "describe_picture" && current.describe) {
    const lessonWords = ((lesson as { vocabulary?: Array<Record<string, unknown>> }).vocabulary || []).map((row) => String(row.unpointed || row.lemma || "")).filter(Boolean);
    return (
      <View testID="lesson-engine" style={{ flexGrow: 1, gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Pressable testID="engine-close" accessibilityRole="button" accessibilityLabel={t(lang, "lesson.close")} onPress={onClose}>
            <GlassSurface style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: palette.ink, fontSize: 22, lineHeight: 26 }}>×</Text>
            </GlassSurface>
          </Pressable>
          <View style={{ flex: 1, height: 10, borderRadius: 999, backgroundColor: palette.sandDeep, overflow: "hidden" }}>
            <Animated.View testID="engine-progress" style={{ width, height: "100%", backgroundColor: palette.olive }} />
          </View>
        </View>
        <DescribePicture key={current.id} step={current.describe} lang={lang} lessonWords={lessonWords} niqqud={niqqud} onDone={finishDescribe} />
      </View>
    );
  }

  return (
    <View testID="lesson-engine" style={{ flexGrow: 1, minHeight: tabletop || showKeyboard ? available : undefined, gap: tabletop ? 0 : 16, justifyContent: tabletop ? "space-between" : undefined }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable testID="engine-close" accessibilityRole="button" accessibilityLabel={t(lang, "lesson.close")} onPress={onClose} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <GlassSurface style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: palette.ink, fontSize: 22 }}>×</Text>
          </GlassSurface>
        </Pressable>
        <View style={{ flex: 1 }}>
          <GlassProgress
            height={12}
            pct={0}
            fill={<Animated.View testID="engine-progress" style={{ width, height: "100%", borderRadius: 6, backgroundColor: palette.olive }} />}
          />
        </View>
        {state.combo >= 3 ? <Text style={{ color: palette.indigo, fontWeight: "700" }}>{t(lang, "engine.combo", { n: state.combo })}</Text> : null}
      </View>
      {error ? <Text style={{ color: palette.incorrect }}>{error}</Text> : null}
      {lesson.guide && !guideOpen ? (
        <Pressable testID="guide-open" accessibilityRole="button" onPress={() => setGuideOpen(true)} style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: palette.line }}>
          <Text style={{ color: palette.ink, fontWeight: "700" }}>{t(lang, "guide.title")}</Text>
        </Pressable>
      ) : null}
      {note ? (
        <View testID="lesson-note" style={{ borderRadius: 20, padding: 16, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line }}>
          <Text style={{ color: palette.ink, fontSize: 16, lineHeight: 28 }}>{isolateHebrew(note)}</Text>
        </View>
      ) : null}
      <View style={{ marginTop: 24, flex: tabletop ? 1 : undefined }}>
      {/* The speaking step has its own large Biti. */}
      {current.kind === "pronounce" ? null : (
        <View pointerEvents="none" style={{ position: "absolute", top: -34, right: 20, zIndex: 2 }}>
          <AnimatedBiti size={58} mood="idle" lang={lang} state={choice || typed || bank.length ? "select" : "idle"} />
        </View>
      )}
      <GlassSurface variant="content" style={{ borderRadius: 28, flex: tabletop ? 1 : undefined }}>
      <View style={{ gap: 12, padding: 16, flex: tabletop ? 1 : undefined, justifyContent: tabletop ? "center" : undefined }}>
        {current.review ? <Text testID="engine-review" style={{ color: palette.inkSoft, fontSize: 13, fontWeight: "700" }}>{t(lang, "engine.review")}</Text> : null}
        {typing ? (
          <View testID="engine-type-prompt" style={{ gap: 4 }}>
            <Text style={{ color: palette.ink, fontSize: 22, lineHeight: 30, fontWeight: "700" }}>
              {typedGloss ? t(lang, "engine.typePrompt", { gloss: typedGloss }) : isolateHebrew(loc(current.prompt, lang))}
            </Text>
            {letterCount > 0 ? (
              <Text testID="engine-letter-hint" style={{ color: palette.inkSoft, fontSize: 15 }}>{tp(lang, "engine.letterHint", letterCount)}</Text>
            ) : null}
          </View>
        ) : (
          <Text style={{ color: palette.inkSoft, fontWeight: "700" }}>{current.review && current.direction === "hebrew" ? t(lang, "engine.sayIt", { word: loc(current.prompt, lang) }) : isolateHebrew(loc(current.prompt, lang))}</Text>
        )}
        {typing ? (
          <View testID="engine-type-input" style={{ minHeight: 52, borderRadius: 16, borderWidth: 2, borderColor: palette.line, backgroundColor: palette.sand, paddingHorizontal: 12, justifyContent: "center" }}>
            <Text accessibilityLanguage="he" style={{ fontSize: 28, lineHeight: 44, writingDirection: "rtl", textAlign: "right", color: palette.ink }} {...({ lang: "he" } as object)}>
              {typed || "…"}
            </Text>
          </View>
        ) : null}
        {current.kind === "multipleChoice" && current.hebrewClean ? (
          <HebrewText pointed={current.hebrewNikud || current.hebrewClean} showNiqqud={showPoints} style={{ fontSize: 40, lineHeight: 60, textAlign: "center", color: palette.ink }}>
            {current.hebrewClean}
          </HebrewText>
        ) : null}
        {current.kind === "newWord" ? <NewWordCard challenge={current} showPoints={showPoints} translit={translit} lang={lang} street={street} setStreet={setStreet} onXray={setXray} faded={faded} /> : null}
        {current.kind === "pronounce" ? <PronounceStep key={current.id} challenge={current} showPoints={niqqud} translit={translit} lang={lang} onTried={() => setSpoke(true)} /> : null}
        {current.kind === "multipleChoice" || current.kind === "listening" || current.kind === "clozeDialogue" ? (
          <ChoiceList
            challenge={current}
            choice={choice}
            setChoice={setChoice}
            lang={lang}
            showPoints={showPoints}
            revealed={state.phase === "feedbackShown"}
            correct={state.phase === "feedbackShown" ? Boolean(sheetOk) : null}
            expected={expected}
          />
        ) : null}
        {current.kind === "listening" ? (
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <AudioButton he={current.hebrewClean} lang={lang} />
            <Pressable accessibilityRole="button" onPress={() => current.hebrewClean && void playAudio(current.hebrewClean, 0.7)} style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: 999, justifyContent: "center", backgroundColor: palette.sandDeep }}>
              <Text style={{ color: palette.ink, fontWeight: "700" }}>{t(lang, "engine.turtle")}</Text>
            </Pressable>
          </View>
        ) : null}
        {current.kind === "wordBank" ? <WordBank challenge={current} bank={bank} setBank={setBank} showPoints={showPoints} /> : null}
        {current.kind === "matchPairs" ? (
          <MatchGrid
            key={current.id}
            challenge={current}
            lang={lang}
            showPoints={showPoints}
            onSolved={(locked) => {
              setPairs(locked);
              void check(locked);
            }}
          />
        ) : null}
        {current.kind === "clozeDialogue" && current.lines ? (
          <View style={{ gap: 6 }}>
            {current.lines.map((line, i) => (
              <Text key={`${line.he}-${i}`} style={{ color: palette.ink, writingDirection: "rtl", textAlign: "right" }}>
                {line.speaker ? `${line.speaker}: ` : ""}
                {line.he}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
      </GlassSurface>
      </View>
      {tabletop ? <View testID="hinge-gap" style={{ height: 28 }} /> : null}
      <View style={{ gap: 16, flex: tabletop ? 1 : undefined, justifyContent: tabletop ? "flex-end" : undefined }}>
      {showKeyboard ? <View style={{ flexGrow: 1, minHeight: 12 }} /> : null}
      {showKeyboard && current.tiles && !fullKeys ? (
        <LetterTiles letters={current.tiles} value={typed} onChange={setTyped} space={(current.hebrewClean || "").includes(" ")} onFullKeyboard={() => setFullKeys(true)} />
      ) : null}
      {showKeyboard && (!current.tiles || fullKeys) ? <HebrewKeyboard value={typed} onChange={setTyped} preview={false} compact={windowHeight < 700} dagesh={wantsDagesh(current.hebrewNikud)} /> : null}
      {pinned ? null : actions}
      </View>
    </View>
  );
}

function NewWordCard({
  challenge,
  showPoints,
  translit,
  lang,
  street,
  setStreet,
  onXray,
  faded,
}: {
  challenge: LessonChallenge;
  showPoints: boolean;
  translit: boolean;
  lang: UiLang;
  street: boolean;
  setStreet: (value: boolean) => void;
  onXray: (value: boolean) => void;
  faded: boolean;
}) {
  const palette = usePalette();
  const shown = street && challenge.slang ? challenge.slang : null;
  const he = shown?.he || challenge.hebrewClean || "";
  const pointed = shown?.nikud || challenge.hebrewNikud || he;
  // Many sourced words carry no stored reading; derive it from the vowel points like <Translit> does.
  const reading = adaptTranslit(lang, shown?.translit || challenge.transliteration || translitOf(pointed));
  const exampleGloss = challenge.example ? glossText(challenge.example.tr, lang) : "";
  const family = challenge.shoreshFamily || [];
  const synonyms = challenge.related || [];
  return (
    <Pressable
      testID="engine-new-word"
      delayLongPress={250}
      onLongPress={() => onXray(true)}
      onPressOut={() => onXray(false)}
      style={{ alignItems: "center", gap: 8, paddingVertical: 12 }}
    >
      <HebrewText pointed={pointed} showNiqqud={showPoints} style={{ fontSize: 48, lineHeight: 72, textAlign: "center", color: palette.ink }}>
        {he}
      </HebrewText>
      {translit && reading ? <Text style={{ color: palette.inkSoft, fontSize: 18 }}>{reading}</Text> : null}
      <Text style={{ color: palette.ink, fontSize: 18, textAlign: "center" }}>
        {shown ? glossText(shown.label, lang) : glossText(challenge.translation, lang)}
      </Text>
      {challenge.example && !shown ? (
        <View style={{ alignSelf: "stretch", gap: 2 }}>
          <Text style={{ color: palette.inkSoft, writingDirection: "rtl", textAlign: "right" }}>{challenge.example.he}</Text>
          {translit && (challenge.example.translit || translitOf(challenge.example.he)) ? (
            <Text style={{ color: palette.inkSoft, fontSize: 13, fontStyle: "italic", textAlign: "right" }}>{adaptTranslit(lang, challenge.example.translit || translitOf(challenge.example.he))}</Text>
          ) : null}
          {exampleGloss ? <Text style={{ color: palette.inkSoft, fontSize: 14, textAlign: "right" }}>{exampleGloss}</Text> : null}
        </View>
      ) : null}
      {!shown && (family.length || synonyms.length) ? (
        <View testID="engine-shoresh" style={{ gap: 10, alignSelf: "stretch", marginTop: 6 }}>
          <Text style={{ color: palette.ink, fontWeight: "700", fontSize: 16 }}>{t(lang, "engine.related")}</Text>
          {family.length ? (
            <RelatedChips title={`${t(lang, "engine.sameRoot")}${challenge.shoresh ? ` · ${challenge.shoresh}` : ""}`} words={family} lang={lang} translit={translit} />
          ) : null}
          {synonyms.length ? <RelatedChips title={t(lang, "engine.synonyms")} words={synonyms} lang={lang} translit={translit} /> : null}
        </View>
      ) : null}
      {challenge.audioUrl ? <AudioButton he={challenge.hebrewClean} lang={lang} /> : null}
      {faded ? <Text style={{ color: palette.inkSoft, fontSize: 13 }}>{t(lang, "engine.xray")}</Text> : null}
      {challenge.slang ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable accessibilityRole="button" onPress={() => setStreet(false)} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: street ? palette.paper : palette.sandDeep }}>
            <Text style={{ color: palette.ink }}>{t(lang, "engine.ulpan")}</Text>
          </Pressable>
          <Pressable testID="engine-street" accessibilityRole="button" onPress={() => setStreet(true)} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: street ? palette.sandDeep : palette.paper }}>
            <Text style={{ color: palette.ink }}>{t(lang, "engine.street")}</Text>
          </Pressable>
        </View>
      ) : null}
      {street && glossText(challenge.slang?.note, lang) ? <Text style={{ color: palette.inkSoft }}>{glossText(challenge.slang?.note, lang)}</Text> : null}
      {!street && glossText(challenge.registerNote, lang) ? <Text style={{ color: palette.inkSoft }}>{glossText(challenge.registerNote, lang)}</Text> : null}
    </Pressable>
  );
}

/** Chips like a dictionary's "related words": Hebrew, its reading and the gloss in the learner's language. */
function RelatedChips({ title, words, lang, translit }: { title: string; words: RelatedWord[]; lang: UiLang; translit: boolean }) {
  const palette = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: palette.inkSoft, fontSize: 13 }}>{title}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {words.map((item) => {
          const reading = adaptTranslit(lang, item.translit || translitOf(item.he));
          const label = glossText(item.label, lang);
          return (
            <View key={item.he} style={{ borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: palette.sandDeep, maxWidth: "100%" }}>
              <Text style={{ color: palette.ink, fontSize: 17, writingDirection: "rtl" }}>{item.he}</Text>
              {translit && reading ? <Text style={{ color: palette.inkSoft, fontSize: 12, fontStyle: "italic" }}>{reading}</Text> : null}
              {label ? <Text numberOfLines={1} style={{ color: palette.inkSoft, fontSize: 12 }}>{label}</Text> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function ChoiceList({
  challenge,
  choice,
  setChoice,
  lang,
  showPoints,
  revealed,
  correct,
  expected,
}: {
  challenge: LessonChallenge;
  choice: string | null;
  setChoice: (id: string) => void;
  lang: UiLang;
  showPoints: boolean;
  revealed: boolean;
  correct: boolean | null;
  expected: string | null;
}) {
  const palette = usePalette();
  const glass = useGlassTokens();
  return (
    <View style={{ gap: 10 }}>
      {challenge.gender ? <Text style={{ color: palette.inkSoft }}>{challenge.gender === "f" ? t(lang, "engine.feminine") : t(lang, "engine.masculine")}</Text> : null}
      {(challenge.choices || []).map((item) => {
        const selected = choice === item.id;
        const label = glossText(item.label, lang);
        const isAnswer = item.he ? item.he === expected : label === expected;
        const isRight = revealed && (correct ? selected : isAnswer);
        const isWrong = revealed && selected && correct === false;
        const border = isRight ? palette.correct : isWrong ? palette.incorrect : selected ? palette.indigo : glass.rowBorder;
        const fill = isRight ? glass.okSurface : isWrong ? glass.badSurface : selected ? palette.selectedBg : glass.cardFill;
        const ink = isRight || isWrong ? glass.onSheet : palette.ink;
        const mark = isWrong ? palette.incorrect : isRight ? palette.correct : palette.indigo;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: revealed }}
            disabled={revealed}
            onPress={() => setChoice(item.id)}
            style={{ minHeight: 58, borderRadius: 18, borderWidth: selected || isRight || isWrong ? 2.5 : 1, borderColor: border, backgroundColor: fill, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                borderWidth: 2,
                borderColor: selected || isRight || isWrong ? mark : palette.line,
                backgroundColor: selected || isRight ? mark : "transparent",
              }}
            />
            <Text style={{ color: palette.indigo, width: 22 }}>{iconFor(item.icon)}</Text>
            {challenge.direction === "gloss" || challenge.kind === "listening" || !item.he ? (
              <Text style={{ color: ink, fontSize: 17, flex: 1 }}>{label}</Text>
            ) : (
              <HebrewText pointed={item.he} showNiqqud={showPoints} style={{ fontSize: 20, color: ink, writingDirection: "rtl", flex: 1 }}>
                {item.he}
              </HebrewText>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

function WordBank({
  challenge,
  bank,
  setBank,
  showPoints,
}: {
  challenge: LessonChallenge;
  bank: string[];
  setBank: (tokens: string[]) => void;
  showPoints: boolean;
}) {
  const palette = usePalette();
  const glass = useGlassTokens();
  const used = new Map<string, number>();
  for (const token of bank) used.set(token, (used.get(token) || 0) + 1);
  const seen = new Map<string, number>();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ minHeight: 52, borderRadius: 16, backgroundColor: glass.trackBg, padding: 8, flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {bank.map((token, i) => (
          <Pressable key={`${token}-${i}`} accessibilityRole="button" onPress={() => setBank(bank.filter((_, index) => index !== i))} style={{ minHeight: 44, paddingHorizontal: 10, borderRadius: 14, backgroundColor: glass.cardFill, borderWidth: 1, borderColor: glass.rowBorder, justifyContent: "center" }}>
            <HebrewText pointed={token} showNiqqud={showPoints} style={{ color: palette.ink, writingDirection: "rtl" }}>
              {token}
            </HebrewText>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {(challenge.bank || []).map((token, i) => {
          const taken = seen.get(token) || 0;
          seen.set(token, taken + 1);
          const spent = taken < (used.get(token) || 0);
          if (spent) return null;
          return (
            <Pressable key={`${token}-pool-${i}`} accessibilityRole="button" onPress={() => setBank([...bank, token])} style={{ minHeight: 44, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: glass.rowBorder, backgroundColor: glass.cardFill, justifyContent: "center" }}>
              <HebrewText pointed={token} showNiqqud={showPoints} style={{ color: palette.ink, writingDirection: "rtl" }}>
                {token}
              </HebrewText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function MatchGrid({
  challenge,
  lang,
  showPoints,
  onSolved,
}: {
  challenge: LessonChallenge;
  lang: UiLang;
  showPoints: boolean;
  onSolved: (locked: Record<string, string>) => void;
}) {
  const palette = usePalette();
  const glass = useGlassTokens();
  const answer = challenge.pairs || {};
  const labels = challenge.labels || {};
  const [board, setBoard] = useState<MatchBoard>(freshMatchBoard);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Two match exercises can sit next to each other. Without a reset, the solved
  // latch from the first board stays mounted and every tile on the next one ignores the press.
  useEffect(() => {
    setBoard(freshMatchBoard());
    return () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, [challenge.id]);

  function tap(side: "left" | "right", id: string) {
    const next = tapMatchTile(board, answer, side, id);
    if (next === board) return;
    setBoard(next);
    if (next.flash.length) {
      if (flashTimer.current) clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => {
        setBoard((current) => (current.flash.length ? { ...current, flash: [] } : current));
      }, 420);
    }
    if (next.solved && !board.solved) onSolved(next.locked);
  }

  function tile(side: "left" | "right", id: string) {
    const held = board.pick?.side === side && board.pick.id === id;
    const done = board.locked[id] != null || Object.values(board.locked).includes(id);
    const bad = board.flash.includes(id);
    const border = done ? palette.correct : bad ? palette.incorrect : held ? palette.indigo : glass.rowBorder;
    const fill = done ? glass.okSurface : bad ? glass.badSurface : held ? palette.selectedBg : glass.cardFill;
    const ink = done || bad ? glass.onSheet : palette.ink;
    return (
      <Pressable
        key={`${side}-${id}`}
        accessibilityRole="button"
        disabled={done}
        onPress={() => tap(side, id)}
        style={{ minHeight: 48, minWidth: 0, borderRadius: 14, justifyContent: "center", paddingHorizontal: 8, paddingVertical: 6, backgroundColor: fill, borderWidth: held || done || bad ? 2.5 : 1, borderColor: border }}
      >
        {side === "left" ? (
          <HebrewText pointed={id} showNiqqud={showPoints} style={{ color: ink, writingDirection: "rtl", textAlign: "right", fontSize: 18, lineHeight: 28 }}>
            {id}
          </HebrewText>
        ) : (
          <Text style={{ color: ink, fontSize: 16 }}>{matchLabel(labels[id], lang)}</Text>
        )}
      </Pressable>
    );
  }

  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 8 }}>{(challenge.left || []).map((id) => tile("left", id))}</View>
      <View style={{ flex: 1, minWidth: 0, gap: 8 }}>{(challenge.right || []).map((id) => tile("right", id))}</View>
    </View>
  );
}
