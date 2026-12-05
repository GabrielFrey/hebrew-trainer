/**
 * Interactive lesson player for `lessonEngineV2`.
 * The state machine and the challenges live in lib/lesson-engine.ts. This file only renders them.
 * Glass is limited to the check button. Body text sits on the sand/paper surfaces.
 */
import { useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, Text, useWindowDimensions, Vibration, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { BitiReaction } from "@/components/BitiReaction";
import { HebrewKeyboard } from "@/components/HebrewKeyboard";
import { HebrewText } from "@/components/HebrewText";
import { AudioButton } from "@/components/AudioButton";
import { DescribePicture } from "@/components/DescribePicture";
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
import { usePalette } from "@/lib/theme";
import { translitOf } from "@/lib/translit";
import { adaptTranslit } from "@/lib/translit-lang";

type Grade = { result: string; rule_ids?: string[] };
type Done = { accuracy: number; xp_awarded: number; passed?: boolean; streak?: number };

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
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const challenges = (lesson.challenges || []) as LessonChallenge[];
  const [state, setState] = useState<EngineState>(() => startEngine(challenges.map((item) => item.id)));
  const [choice, setChoice] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [bank, setBank] = useState<string[]>([]);
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [xray, setXray] = useState(false);
  const [street, setStreet] = useState(false);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [expected, setExpected] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
    setBank([]);
    setPairs({});
    setXray(false);
    setStreet(false);
    setGrade(null);
    setExpected(null);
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
    if (!current || current.kind !== "newWord" || state.phase !== "answering") return;
    const checked = advance(state, { type: "check", correct: true });
    const shown = advance(checked, { type: "show" });
    const next = advance(shown, { type: "continue" });
    setState(next);
    resetAnswer();
    if (next.phase === "completed") void finishLesson();
  }

  async function check(matchOverride?: Record<string, string>) {
    if (!current || !attempt || busy || state.phase !== "answering" || current.kind === "newWord") return;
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

  async function continueOn() {
    if (state.phase !== "feedbackShown") return;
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

  if (done) {
    const percent = Math.round((done.accuracy || 0) * 100);
    if (lesson.kind === "exam") {
      const ok = done.passed !== false;
      return (
        <View testID={ok ? "exam-pass" : "exam-fail"} style={{ gap: 16, backgroundColor: palette.paper, borderRadius: 28, padding: 24, borderWidth: 2, borderColor: ok ? palette.olive : palette.incorrect }}>
          <Text style={{ fontSize: 28, fontWeight: "700", color: palette.ink }}>{t(lang, ok ? "exam.passed" : "exam.failed")}</Text>
          <Text testID="exam-score" style={{ color: palette.ink, fontSize: 18 }}>{t(lang, "exam.score", { percent })}</Text>
          <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 23 }}>{t(lang, ok ? "exam.passedNote" : "exam.failedNote")}</Text>
          <Pressable testID="engine-finish" accessibilityRole="button" onPress={onFinished} style={{ minHeight: 48, borderRadius: 999, backgroundColor: palette.olive, justifyContent: "center" }}>
            <Text style={{ textAlign: "center", color: palette.sand, fontWeight: "700" }}>{t(lang, "engine.finish")}</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View testID="engine-done" style={{ gap: 16, backgroundColor: palette.paper, borderRadius: 28, padding: 24 }}>
        <Text style={{ fontSize: 28, fontWeight: "700", color: palette.ink }}>{t(lang, "engine.done")}</Text>
        <Text style={{ color: palette.ink, fontSize: 18 }}>{t(lang, "engine.accuracy", { pct: percent })}</Text>
        <Text style={{ color: palette.inkSoft }}>{t(lang, "engine.bonus", { xp: done.xp_awarded })}</Text>
        <Pressable testID="engine-finish" accessibilityRole="button" onPress={onFinished} style={{ minHeight: 48, borderRadius: 999, backgroundColor: palette.olive, justifyContent: "center" }}>
          <Text style={{ textAlign: "center", color: palette.sand, fontWeight: "700" }}>{t(lang, "engine.finish")}</Text>
        </Pressable>
      </View>
    );
  }

  if (!current) return <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>;

  const ready =
    current.kind === "newWord" ||
    current.kind === "describe_picture" ||
    (current.kind === "wordBank" && bank.length >= 3) ||
    (current.kind === "matchPairs" && current.left && Object.keys(pairs).length === current.left.length) ||
    (current.kind === "freeInput" && typed.trim().length > 0) ||
    ((current.kind === "multipleChoice" || current.kind === "listening" || current.kind === "clozeDialogue") && Boolean(choice));

  const typing = current.kind === "freeInput";
  const showKeyboard = typing && state.phase === "answering";
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  // Focused shell already pads the top inset, 16px of scroll padding, and 32px plus the bottom inset.
  const available = Math.max(320, windowHeight - topInset - 16 - (32 + bottomInset));
  const typedGloss = glossText(current.translation, lang);
  const letterCount = (current.hebrewClean || "").replace(/[^\u05D0-\u05EA]/g, "").length;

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
    <View testID="lesson-engine" style={{ flexGrow: 1, minHeight: showKeyboard ? available : undefined, gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable testID="engine-close" accessibilityRole="button" accessibilityLabel={t(lang, "lesson.close")} onPress={onClose} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: palette.ink, fontSize: 22 }}>×</Text>
        </Pressable>
        <View style={{ flex: 1, height: 12, borderRadius: 999, backgroundColor: palette.sandDeep, overflow: "hidden" }}>
          <Animated.View testID="engine-progress" style={{ width, height: "100%", backgroundColor: palette.olive }} />
        </View>
        {state.combo >= 3 ? <Text style={{ color: palette.indigo, fontWeight: "700" }}>{t(lang, "engine.combo", { n: state.combo })}</Text> : null}
      </View>
      {error ? <Text style={{ color: palette.incorrect }}>{error}</Text> : null}
      <View style={{ gap: 12, backgroundColor: palette.paper, borderRadius: 24, padding: 16 }}>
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
          <Text style={{ color: palette.inkSoft, fontWeight: "700" }}>{isolateHebrew(loc(current.prompt, lang))}</Text>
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
      {showKeyboard ? <View style={{ flexGrow: 1, minHeight: 12 }} /> : null}
      {showKeyboard ? <HebrewKeyboard value={typed} onChange={setTyped} preview={false} compact={windowHeight < 700} /> : null}
      {state.phase === "answering" ? (
        <Pressable
          testID="engine-check"
          accessibilityRole="button"
          disabled={!ready || busy}
          onPress={() => void (current.kind === "newWord" ? advanceIntro() : check())}
          style={{ minHeight: 48, borderRadius: 999, justifyContent: "center", backgroundColor: ready ? palette.olive : palette.sandDeep }}
        >
          <Text style={{ textAlign: "center", fontWeight: "700", color: ready ? palette.sand : palette.ink }}>{current.kind === "newWord" ? t(lang, "engine.next") : t(lang, "engine.check")}</Text>
        </Pressable>
      ) : null}
      {state.phase === "checking" ? <Text style={{ color: palette.inkSoft }}>{t(lang, "engine.checking")}</Text> : null}
      {state.phase === "feedbackShown" && grade ? (
        <View testID="engine-feedback" style={{ borderRadius: 28, padding: 16, gap: 8, backgroundColor: sheetOk ? palette.correctBg : palette.incorrectBg }}>
          <BitiReaction correct={Boolean(sheetOk)} lang={lang} />
          <Text style={{ color: palette.ink, fontSize: 20, fontWeight: "700" }}>{sheetOk ? t(lang, "engine.correct") : t(lang, "engine.incorrect")}</Text>
          {state.lastBonus > 0 ? <Text style={{ color: palette.ink, fontWeight: "700" }}>{t(lang, "engine.bonus", { xp: state.lastBonus })}</Text> : null}
          {!sheetOk && expected ? (
            <HebrewText pointed={expected} showNiqqud style={{ fontSize: 22, color: palette.ink, writingDirection: "rtl" }}>
              {expected}
            </HebrewText>
          ) : null}
          {current.reveal ? (
            <View testID="engine-reveal" style={{ gap: 2 }}>
              {sheetOk ? (
                <Text style={{ fontSize: 20, color: palette.ink, writingDirection: "rtl", textAlign: "right" }}>{current.reveal.he}</Text>
              ) : null}
              {translit && (current.reveal.translit || translitOf(current.reveal.he)) ? (
                <Text style={{ color: palette.inkSoft, fontSize: 15, fontStyle: "italic", textAlign: "right" }}>{adaptTranslit(lang, current.reveal.translit || translitOf(current.reveal.he))}</Text>
              ) : null}
              {glossText(current.reveal.tr, lang) ? <Text style={{ color: palette.ink, fontSize: 16 }}>{glossText(current.reveal.tr, lang)}</Text> : null}
            </View>
          ) : null}
          {current.shoresh && current.shoreshFamily && current.shoreshFamily.length ? (
            <View testID="engine-shoresh" style={{ gap: 4 }}>
              <Text style={{ color: palette.ink, fontWeight: "700" }}>{t(lang, "engine.shoresh")}: {current.shoresh}</Text>
              {current.shoreshFamily.slice(0, 3).map((item) => (
                <Text key={item.he} style={{ color: palette.ink, writingDirection: "rtl", textAlign: "right" }}>
                  {item.he}{translit && (item.translit || translitOf(item.he)) ? ` (${adaptTranslit(lang, item.translit || translitOf(item.he))})` : ""} · {glossText(item.label, lang)}
                </Text>
              ))}
            </View>
          ) : null}
          <Pressable testID="engine-continue" accessibilityRole="button" onPress={() => void continueOn()} style={{ minHeight: 48, borderRadius: 999, backgroundColor: palette.paper, justifyContent: "center" }}>
            <Text style={{ textAlign: "center", color: palette.ink, fontWeight: "700" }}>{t(lang, "engine.continue")}</Text>
          </Pressable>
        </View>
      ) : null}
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
  return (
    <View style={{ gap: 8 }}>
      {challenge.gender ? <Text style={{ color: palette.inkSoft }}>{challenge.gender === "f" ? t(lang, "engine.feminine") : t(lang, "engine.masculine")}</Text> : null}
      {(challenge.choices || []).map((item) => {
        const selected = choice === item.id;
        const label = glossText(item.label, lang);
        const isAnswer = item.he ? item.he === expected : label === expected;
        const isRight = revealed && (correct ? selected : isAnswer);
        const isWrong = revealed && selected && correct === false;
        const border = isRight ? palette.correct : isWrong ? palette.incorrect : selected ? palette.indigo : palette.line;
        const fill = isRight ? palette.correctBg : isWrong ? palette.incorrectBg : selected ? palette.selectedBg : palette.paper;
        const mark = isWrong ? palette.incorrect : isRight ? palette.correct : palette.indigo;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: revealed }}
            disabled={revealed}
            onPress={() => setChoice(item.id)}
            style={{ minHeight: 52, borderRadius: 16, borderWidth: selected || isRight || isWrong ? 3 : 1.5, borderColor: border, backgroundColor: fill, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 }}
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
              <Text style={{ color: palette.ink, fontSize: 17, flex: 1 }}>{label}</Text>
            ) : (
              <HebrewText pointed={item.he} showNiqqud={showPoints} style={{ fontSize: 20, color: palette.ink, writingDirection: "rtl", flex: 1 }}>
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
  const used = new Map<string, number>();
  for (const token of bank) used.set(token, (used.get(token) || 0) + 1);
  const seen = new Map<string, number>();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ minHeight: 52, borderRadius: 16, backgroundColor: palette.sand, padding: 8, flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {bank.map((token, i) => (
          <Pressable key={`${token}-${i}`} accessibilityRole="button" onPress={() => setBank(bank.filter((_, index) => index !== i))} style={{ minHeight: 44, paddingHorizontal: 10, borderRadius: 12, backgroundColor: palette.paper, justifyContent: "center" }}>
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
            <Pressable key={`${token}-pool-${i}`} accessibilityRole="button" onPress={() => setBank([...bank, token])} style={{ minHeight: 44, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: palette.line, justifyContent: "center" }}>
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
    const border = done ? palette.correct : bad ? palette.incorrect : held ? palette.indigo : palette.line;
    const fill = done ? palette.correctBg : bad ? palette.incorrectBg : held ? palette.selectedBg : palette.paper;
    return (
      <Pressable
        key={`${side}-${id}`}
        accessibilityRole="button"
        disabled={done}
        onPress={() => tap(side, id)}
        style={{ minHeight: 48, minWidth: 0, borderRadius: 12, justifyContent: "center", paddingHorizontal: 8, paddingVertical: 6, backgroundColor: fill, borderWidth: held || done || bad ? 3 : 1.5, borderColor: border }}
      >
        {side === "left" ? (
          <HebrewText pointed={id} showNiqqud={showPoints} style={{ color: palette.ink, writingDirection: "rtl", textAlign: "right", fontSize: 18, lineHeight: 28 }}>
            {id}
          </HebrewText>
        ) : (
          <Text style={{ color: palette.ink, fontSize: 16 }}>{matchLabel(labels[id], lang)}</Text>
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
