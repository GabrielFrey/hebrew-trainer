import { goTab } from "@/lib/tab-switch";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { AnimatedBiti } from "@/components/AnimatedBiti";
import { BitiMascot } from "@/components/BitiMascot";
import { LessonRewards } from "@/components/LessonRewards";
import { ReminderOffer } from "@/components/ReminderOffer";
import { HebrewKeyboard } from "@/components/HebrewKeyboard";
import { HandwritingCanvas } from "@/components/HandwritingCanvas";
import { HebrewText } from "@/components/HebrewText";
import { AnswerModeSwitch } from "@/components/AnswerModeSwitch";
import { AudioButton } from "@/components/AudioButton";
import { LessonHud } from "@/components/LessonHud";
import { Shell, useWide } from "@/components/Shell";
import { Translit } from "@/components/Translit";
import { PrimaryButton as UiPrimaryButton, SecondaryButton as UiSecondaryButton } from "@/components/ui";
import { api, remoteEnabled, userFacingError, type Exercise, type Lesson } from "@/lib/api";
import { GlassSurface } from "@/lib/glass";
import { useAuth } from "@/lib/auth";
import { isolateHebrew } from "@/lib/bidi";
import { glossText, loc, t, type UiLang } from "@/lib/i18n";
import { glyphForChar, recognise, type Stroke } from "@/lib/handwriting";
import { enqueueSubmit } from "@/lib/offline";
import { askTutor, explainMistake, tutorAvailable } from "@/lib/tutor";
import { patternForExercise } from "@/lib/mistake-pattern";
import { logMistake } from "@/lib/mistake-log";
import type { ErrorPattern } from "@/lib/progress-core";
import { flag } from "@/lib/flags";
import { peekSession } from "@/lib/session";
import { LessonEngine } from "@/components/LessonEngine";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { hebrewRuns, translitOf } from "@/lib/translit";
import { toCoreTranslit } from "@/lib/translit-lang";
import { usePalette, type Palette } from "@/lib/theme";
import { speechPause } from "@/lib/speech-pause-store";

type Grade = {
  result: string;
  rule_ids: string[];
  diff: Array<{ start: number; end: number; expected: string; got: string }>;
};

type CompleteResult = {
  accuracy: number;
  xp_awarded: number;
  passed?: boolean;
  kind?: string;
  review?: Array<{ id: string; source_slug?: string; prompt?: Record<string, string>; he?: string }>;
  badge?: { stage_id: string; title: Record<string, string> } | null;
  next_stage_unlocked?: string | null;
  streak?: number;
  streak_extended?: boolean;
  streak_froze?: boolean;
  streak_restored?: boolean;
  streak_earned_freeze?: boolean;
  streak_comeback_need?: number;
  streak_comeback_to?: number;
  word_milestone?: number | null;
  daily?: { lessons: number; goal_lessons: number };
  new_cards?: number;
};

const COURSE_LANG: Record<string, string> = { "he-ru": "ru", "he-uk": "uk", "he-en": "en", "he-es": "es", "he-fr": "fr" };
const GATE_KINDS = new Set(["checkpoint", "boss", "legendary"]);

export default function LessonScreen() {
  return (
    <Shell focused wideContent>
      <Player />
    </Shell>
  );
}

function Player() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { lang, user, refresh } = useAuth();
  const palette = usePalette();
  const wide = useWide();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [attempt, setAttempt] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);
  const [value, setValue] = useState("");
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [done, setDone] = useState<CompleteResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gateOpen, setGateOpen] = useState(true);
  const [phase, setPhase] = useState<"teach" | "quiz">("teach");
  const [showReading, setShowReading] = useState(false);
  const prefs = usePrefs();
  const niqqud = prefs.niqqud;
  const translit = prefs.translit;
  const [explain, setExplain] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [hearts, setHearts] = useState<number | null>(null);
  const [combo, setCombo] = useState(0);
  const [expected, setExpected] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [shownAt, setShownAt] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [data] = await Promise.all([api<Lesson>(`/lessons/${slug}`), speechPause.load()]);
        if (cancelled) return;
        setLesson(data);
        const gate = GATE_KINDS.has(String(data.kind));
        const exam = data.kind === "exam";
        setGateOpen(gate || exam);
        // Teach before testing: new material is shown first (skippable); stage tests and skip-ahead exams go straight to questions.
        setPhase(gate || exam || !teachable(data) ? "quiz" : "teach");
        if (!gate && !exam) {
          const started = await api<{ attempt_id: string }>(`/lessons/${slug}/start`, {
            method: "POST",
            ...(flag("lessonEngineV2") ? { body: JSON.stringify({ engine: "v2" }) } : {}),
          });
          if (!cancelled) setAttempt(started.attempt_id);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error && (err.message === "no_hearts" || err.message === "plus_required" || err.message === "exam_cooldown") ? err.message : userFacingError(err, lang));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, nonce, lang]);

  const exercises = useMemo(
    () =>
      (lesson?.exercises || []).filter(
        (e) => !(e.requires_audio && lesson?.audio.capability === "unavailable") && !(e.type === "speak" && lesson?.speech.capability === "unavailable"),
      ),
    [lesson],
  );
  const current = exercises[idx];
  // The exercise on screen, so a late local explanation never lands on the next one.
  const shownId = useRef<string | null>(null);
  shownId.current = current?.id ?? null;
  const courseLang = COURSE_LANG[user?.course_id || ""] || "en";
  const glossFallback = Boolean(lesson?.l10n_fallback?.includes(courseLang));

  function ready(): boolean {
    if (!current) return false;
    if (current.type === "match" || current.type === "match_tap") return Object.keys(pairs).length >= (current.left?.length || 1);
    if (current.type === "order_rtl" || current.type === "tiles") return order.length > 0;
    return value.trim().length > 0;
  }

  async function check() {
    if (!attempt || !current) return;
    const payload: Record<string, unknown> = { exercise_id: current.id, client_key: `${attempt}-${current.id}` };
    if (current.type === "match" || current.type === "match_tap") payload.pairs = pairs;
    else if (current.type === "order_rtl" || current.type === "tiles") payload.value = order;
    else payload.value = prefs.answerMode === "latin" ? toCoreTranslit(lang, value) : value;
    payload.answer_mode = prefs.answerMode ?? "he";
    payload.ms = Date.now() - shownAt;
    try {
      const res = await api<{ grade: Grade; hearts?: number; combo?: number; expected?: string | null }>(`/attempts/${attempt}/submit`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setGrade(res.grade);
      if (typeof res.hearts === "number") setHearts(res.hearts);
      setCombo(res.combo || 0);
      setExpected(res.expected || null);
      setQueued(false);
      if (res.grade.result === "incorrect" || res.grade.result === "almost") void noteMistake(current, res.grade, res.expected || null, typeof payload.value === "string" ? payload.value : "", String(payload.answer_mode));
    } catch {
      await enqueueSubmit(attempt, payload);
      setQueued(true);
    }
  }

  async function next() {
    setGrade(null);
    setExpected(null);
    setValue("");
    setPairs({});
    setOrder([]);
    setExplain(null);
    if (idx + 1 < exercises.length) {
      setIdx(idx + 1);
      setShownAt(Date.now());
      return;
    }
    if (!attempt) return;
    const res = await api<CompleteResult>(`/attempts/${attempt}/complete`, { method: "POST" });
    setDone(res);
    void refresh();
  }

  async function beginGate() {
    if (!slug) return;
    const started = await api<{ attempt_id: string }>(`/lessons/${slug}/start`, {
      method: "POST",
      ...(lesson?.engine === "v2" && flag("lessonEngineV2") ? { body: JSON.stringify({ engine: "v2" }) } : {}),
    });
    setAttempt(started.attempt_id);
    setGateOpen(false);
    setShownAt(Date.now());
  }

  function mistakePattern(exercise: Exercise, graded: Grade, expectedHe: string | null, typed: string, answerMode: string): ErrorPattern | null {
    return patternForExercise({ type: exercise.type, value: typed, answerMode, expected: expectedHe, ruleIds: graded.rule_ids });
  }

  /** After a mistake: log it on the device and show the local explanation when the type is known. */
  async function noteMistake(exercise: Exercise, graded: Grade, expectedHe: string | null, typed: string, answerMode: string) {
    const pattern = mistakePattern(exercise, graded, expectedHe, typed, answerMode);
    void logMistake({ id: exercise.id, kind: exercise.type, pattern });
    if (!pattern) return;
    const reply = await explainMistake({ ui_language: lang, exercise_type: exercise.type, pattern });
    const text = reply.summary.trim();
    if (text && shownId.current === exercise.id) setExplain((prev) => prev ?? text);
  }

  async function askExplain() {
    if (!current || !grade) return;
    const reply = await askTutor({
      ui_language: lang,
      exercise_type: current.type,
      prompt: loc(current.prompt, lang),
      expected: expected || "",
      answer: current.type === "order_rtl" || current.type === "tiles" ? order.join(" ") : value,
      result: grade.result === "correct" || grade.result === "almost" ? grade.result : "incorrect",
    });
    if (reply) {
      setExplain([reply.summary, reply.next_step].filter(Boolean).join("\n"));
      return;
    }
    // No server answer: the local explanation instead of "unavailable", and nothing when the type is unknown.
    const pattern = mistakePattern(current, grade, expected, current.type === "order_rtl" || current.type === "tiles" ? "" : value, prefs.answerMode ?? "he");
    if (!pattern) return;
    const local = await explainMistake({ ui_language: lang, exercise_type: current.type, pattern });
    if (local.summary.trim() && shownId.current === current.id) setExplain(local.summary);
  }

  const close = () => (router.canGoBack() ? router.back() : goTab("/learn"));

  if (lesson?.kind === "exam" && gateOpen) {
    return (
      <View testID="exam-start" style={{ gap: 14 }}>
        <TopBar onClose={close} lang={lang} />
        <View style={{ backgroundColor: palette.paper, borderRadius: 28, padding: 24, gap: 10, borderWidth: 2, borderColor: palette.gold }}>
          <Text testID="exam-badge" style={{ alignSelf: "flex-start", color: palette.ink, backgroundColor: palette.gold, borderRadius: 999, overflow: "hidden", paddingHorizontal: 12, paddingVertical: 4, fontWeight: "700" }}>
            {t(lang, lesson.exam_scope === "level" ? "exam.levelBadge" : "exam.badge")}
          </Text>
          <Text style={{ fontSize: 28, fontWeight: "700", color: palette.ink }}>{t(lang, lesson.exam_scope === "level" ? "exam.levelTitle" : "exam.startTitle")}</Text>
          <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 24 }}>{t(lang, lesson.exam_scope === "level" ? "exam.levelBody" : "exam.startBody")}</Text>
          <Text style={{ color: palette.ink, fontSize: 16 }}>✓ {t(lang, "exam.passNeed")}</Text>
          <Text style={{ color: palette.ink, fontSize: 16 }}>× {t(lang, "exam.mistakes")}{lesson.mistake_limit != null ? ` · ${lesson.mistake_limit}` : ""}</Text>
          <PrimaryButton testID="exam-begin" label={t(lang, "exam.begin")} onPress={() => void beginGate()} />
        </View>
      </View>
    );
  }

  if (error === "exam_cooldown") {
    return (
      <View testID="exam-cooldown" style={{ backgroundColor: palette.paper, borderRadius: 28, padding: 24, gap: 12 }}>
        <Text style={{ fontSize: 22, fontWeight: "700", color: palette.ink }}>{t(lang, "exam.failed")}</Text>
        <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 23 }}>{t(lang, "exam.cooldown")}</Text>
        <SecondaryButton label={t(lang, "review.backToPath")} onPress={() => goTab("/learn")} />
      </View>
    );
  }

  // A stage gate shows its intro first: the attempt the engine waits for is created by its Begin button.
  if (lesson?.engine === "v2" && lesson.challenges?.length && !(gateOpen && GATE_KINDS.has(String(lesson.kind)))) {
    if (!attempt) return <Text style={{ color: palette.ink }}>{t(lang, "states.loading")}</Text>;
    return (
      <LessonEngine
        lesson={lesson}
        attempt={attempt}
        lang={lang}
        niqqud={niqqud}
        translit={translit}
        stabilityFor={(lexeme) => {
          const cards = peekSession()?.srs || {};
          const card = Object.values(cards).find((row) => row.accepted?.some((form) => form.replace(/[\u0591-\u05C7]/g, "") === lexeme));
          return card?.fsrs?.s;
        }}
        onClose={close}
        onFinished={() => {
          void refresh();
          close();
        }}
      />
    );
  }

  if (error === "plus_required") {
    return (
      <View testID="plus-required" style={{ backgroundColor: palette.paper, borderRadius: 28, padding: 24, gap: 14, alignItems: "center" }}>
        <BitiMascot lang={lang} mood="happy" />
        <Text style={{ fontSize: 20, lineHeight: 28, color: palette.ink, textAlign: "center" }}>{t(lang, "plus.lockedLesson")}</Text>
        <PrimaryButton testID="plus-see" label={t(lang, "plus.see")} onPress={() => router.push("/plus")} />
        <SecondaryButton label={t(lang, "review.backToPath")} onPress={() => goTab("/learn")} />
      </View>
    );
  }

  if (error === "no_hearts") {
    return (
      <View testID="no-hearts" style={{ backgroundColor: palette.paper, borderRadius: 28, padding: 24, gap: 14, alignItems: "center" }}>
        <BitiMascot lang={lang} mood="sad" />
        <Text style={{ fontSize: 20, lineHeight: 28, color: palette.ink, textAlign: "center" }}>{t(lang, "states.noHearts", { time: "4 h" })}</Text>
        <PrimaryButton testID="no-hearts-practice" label={t(lang, "practice.startReview")} onPress={() => goTab("/practice")} />
        <SecondaryButton label={t(lang, "review.backToPath")} onPress={() => goTab("/learn")} />
      </View>
    );
  }
  // A failed /start after the lesson loaded used to leave the screen on the loading text for good.
  if (error && (!lesson || (!attempt && lesson.kind !== "exam" && !GATE_KINDS.has(String(lesson.kind))))) {
    return (
      <View style={{ gap: 12 }}>
        <TopBar onClose={close} lang={lang} />
        <Text testID="lesson-error" style={{ color: palette.incorrect, fontSize: 16 }}>
          {error}
        </Text>
        <SecondaryButton
          testID="lesson-retry"
          label={t(lang, "states.retry")}
          onPress={() => {
            setError(null);
            setNonce((n) => n + 1);
          }}
        />
      </View>
    );
  }
  if (!lesson) return <Text style={{ color: palette.inkSoft }}>{t(lang, "states.loading")}</Text>;
  const stageTitle = lesson.stage ? loc(lesson.stage.title, lang) : lesson.level;

  if (gateOpen && GATE_KINDS.has(String(lesson.kind))) {
    return (
      <View style={{ gap: 14 }}>
        <TopBar onClose={close} lang={lang} />
        <View testID="checkpoint-start" style={{ backgroundColor: palette.paper, borderRadius: 28, padding: 24, gap: 10 }}>
          <Text style={{ fontSize: 44, color: palette.ink }}>🏆</Text>
          <Text style={{ color: palette.inkSoft, fontSize: 14, fontWeight: "600" }}>
            {stageTitle} · {lesson.cefr}
          </Text>
          <Text style={{ fontSize: 28, fontWeight: "700", color: palette.ink }}>{t(lang, "checkpoint.startTitle")}</Text>
          <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 24 }}>{t(lang, "checkpoint.startBody")}</Text>
          <Text style={{ color: palette.ink, fontSize: 16 }}>✓ {t(lang, "checkpoint.passNeed")}</Text>
          <Text style={{ color: palette.ink, fontSize: 16 }}>
            × {t(lang, "checkpoint.mistakes")}
            {lesson.mistake_limit != null ? ` · ${lesson.mistake_limit}` : ""}
          </Text>
          <PrimaryButton testID="checkpoint-begin" label={t(lang, "checkpoint.begin")} onPress={beginGate} />
        </View>
      </View>
    );
  }

  if (phase === "teach") {
    return <Teach lesson={lesson} lang={lang} niqqud={niqqud} translit={translit} onClose={close} onStart={() => { setPhase("quiz"); setShownAt(Date.now()); }} glossFallback={glossFallback} />;
  }

  if (done) return <Complete done={done} lesson={lesson} lang={lang} translit={translit} onClose={close} />;
  if (!current) return <Text style={{ color: palette.inkSoft }}>{t(lang, "states.loading")}</Text>;

  const tutorOn = tutorAvailable();
  const bigHebrew = promptWord(current, lang);
  const review = Boolean((current as { review?: boolean }).review);

  const quiz = (
    <View testID="lesson-player" style={{ gap: 16, flex: 1 }}>
      {review ? (
        <Text testID="review-question-tag" style={{ alignSelf: "flex-start", color: palette.paper, backgroundColor: palette.indigo, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, fontSize: 13, fontWeight: "700", overflow: "hidden" }}>
          {t(lang, "lesson.reviewQuestion")}
        </Text>
      ) : null}
      {current.context?.length ? <ContextLines lines={current.context} lang={lang} niqqud={niqqud} translit={translit} graded={Boolean(grade)} /> : null}
      {bigHebrew ? (
        <View style={{ gap: 6 }}>
          <Text testID="exercise-prompt" style={{ fontSize: 18, color: palette.inkSoft, fontWeight: "600" }}>
            {t(lang, "lesson.whatMeans")}
          </Text>
          <View testID="big-prompt" style={{ alignItems: "center", paddingVertical: 12 }}>
            <HebrewText pointed={bigHebrew} showNiqqud={niqqud} style={{ fontSize: 56, lineHeight: 84, textAlign: "center", fontFamily: "NotoSansHebrew_700Bold" }}>
              {bigHebrew.replace(/[\u0591-\u05C7]/g, "")}
            </HebrewText>
            <Translit he={bigHebrew} show={translit} align="center" style={{ fontSize: 18, lineHeight: 26 }} />
            <AudioButton he={bigHebrew} lang={lang} />
          </View>
        </View>
      ) : (
        <View style={{ gap: 4 }}>
          <Text testID="exercise-prompt" style={{ fontSize: 22, lineHeight: 32, color: palette.ink, fontWeight: "700" }}>
            {isolateHebrew(loc(current.prompt, lang))}
          </Text>
          <PromptReading exercise={current} lang={lang} show={translit} />
        </View>
      )}
      <ExerciseBody
        exercise={current}
        value={value}
        setValue={setValue}
        pairs={pairs}
        setPairs={setPairs}
        order={order}
        setOrder={setOrder}
        niqqud={niqqud}
        translit={translit}
        revealed={Boolean(grade)}
        grade={grade}
        expected={expected}
      />
    </View>
  );

  return (
    <View style={{ gap: 16 }}>
      <TopBar onClose={close} lang={lang} onReading={() => setShowReading((v) => !v)}>
        <LessonHud lang={lang} index={idx + (grade ? 1 : 0)} total={exercises.length} hearts={hearts ?? user?.hearts ?? null} combo={combo} />
      </TopBar>
      {showReading ? <ReadingToggles lang={lang} /> : null}
      {glossFallback ? (
        <Text testID="l10n-fallback" style={{ color: palette.inkSoft, fontSize: 14 }}>
          {t(lang, "lesson.enFallback")}
        </Text>
      ) : null}
      {wide ? (
        <View style={{ flexDirection: "row", gap: 24, alignItems: "flex-start" }}>
          <View style={{ flex: 3 }}>{quiz}</View>
          <View style={{ flex: 2 }}>
            <WordList lesson={lesson} lang={lang} niqqud={niqqud} translit={translit} />
          </View>
        </View>
      ) : (
        quiz
      )}
      {queued && remoteEnabled() ? <Text style={{ color: palette.almost }}>{t(lang, "lesson.offline")}</Text> : null}
      <ActionBar>
        {grade ? (
          <Feedback grade={grade} label={gradeLabel(grade.result, lang)} expected={expected} lang={lang} niqqud={niqqud} translit={translit}>
            {explain ? <Text style={{ backgroundColor: palette.paper, padding: 10, borderRadius: 12, color: palette.ink }}>{explain}</Text> : null}
            {grade.result !== "correct" && tutorOn ? <SecondaryButton label={t(lang, "lesson.explain")} onPress={askExplain} /> : null}
            <PrimaryButton
              testID="next-exercise"
              tone={grade.result === "correct" ? "olive" : grade.result === "almost" ? "gold" : "rust"}
              label={idx + 1 < exercises.length ? t(lang, "lesson.next") : t(lang, "lesson.finish")}
              onPress={next}
            />
          </Feedback>
        ) : (
          <PrimaryButton testID="check-answer" label={t(lang, "lesson.check")} onPress={check} disabled={!ready()} />
        )}
      </ActionBar>
    </View>
  );
}

/**
 * The Hebrew word a "what does X mean?" question is about, shown big on its own line.
 * Only when the question text itself contains that word (legacy lessons keep a Hebrew translation of the whole question in prompt.he).
 */
function promptWord(exercise: Exercise, lang: UiLang): string | null {
  const he = exercise.prompt?.he;
  if (exercise.type !== "mc" || typeof he !== "string" || exercise.context?.length) return null;
  if (/[A-Za-z?]/.test(he) || he.trim().split(/\s+/).length > 4) return null;
  const plain = he.replace(/[\u0591-\u05C7]/g, "");
  return loc(exercise.prompt, lang === "he" ? "en" : lang).includes(plain) ? he : null;
}

function teachable(lesson: Lesson): boolean {
  return lesson.vocabulary.length > 0;
}

/** Close button + optional progress + reading-aid button: the whole chrome of a focused lesson. */
function TopBar({ onClose, lang, onReading, children }: { onClose: () => void; lang: UiLang; onReading?: () => void; children?: React.ReactNode }) {
  const palette = usePalette();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <GlassSurface style={{ width: 44, height: 44, borderRadius: 22 }}>
        <Pressable testID="lesson-close" accessibilityRole="button" accessibilityLabel={t(lang, "lesson.close")} onPress={onClose} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 22, color: palette.ink }}>✕</Text>
        </Pressable>
      </GlassSurface>
      <View style={{ flex: 1 }}>{children}</View>
      {onReading ? (
        <GlassSurface style={{ width: 44, height: 44, borderRadius: 22 }}>
          <Pressable testID="reading-aids" accessibilityRole="button" accessibilityLabel={t(lang, "lesson.readingAids")} onPress={onReading} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: palette.ink }} {...({ lang: "he" } as object)}>
              אָ
            </Text>
          </Pressable>
        </GlassSurface>
      ) : null}
    </View>
  );
}

function ReadingToggles({ lang }: { lang: UiLang }) {
  const palette = usePalette();
  const prefs = usePrefs();
  const row = (testID: string, label: string, on: boolean, toggle: () => void) => (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={toggle} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44, gap: 12 }}>
      <Text style={{ color: palette.ink, fontSize: 16 }}>{label}</Text>
      <View style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: on ? palette.indigo : palette.track, alignItems: on ? "flex-end" : "flex-start" }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: palette.paper }} />
      </View>
    </Pressable>
  );
  return (
    <View testID="reading-toggles" style={{ backgroundColor: palette.paper, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 4 }}>
      {row("toggle-niqqud", t(lang, "lesson.niqqud"), prefs.niqqud, () => void setPrefs({ niqqud: !prefs.niqqud }))}
      {row("toggle-translit", t(lang, "lesson.translit"), prefs.translit, () => void setPrefs({ translit: !prefs.translit }))}
    </View>
  );
}

function ActionBar({ children }: { children: React.ReactNode }) {
  return <View style={{ gap: 10, marginTop: 4 }}>{children}</View>;
}

export function PrimaryButton({ label, onPress, disabled, testID, tone = "olive" }: { label: string; onPress: () => void; disabled?: boolean; testID?: string; tone?: "olive" | "rust" | "gold" }) {
  return <UiPrimaryButton label={label} onPress={onPress} disabled={disabled} testID={testID} tone={tone} />;
}

export function SecondaryButton({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return <UiSecondaryButton label={label} onPress={onPress} testID={testID} />;
}

/** Teach step: the lesson's new material, one card at a time (words) or as a whole (dialogues, verses). */
function Teach({
  lesson,
  lang,
  niqqud,
  translit,
  onClose,
  onStart,
  glossFallback,
}: {
  lesson: Lesson;
  lang: UiLang;
  niqqud: boolean;
  translit: boolean;
  onClose: () => void;
  onStart: () => void;
  glossFallback: boolean;
}) {
  const palette = usePalette();
  const rows = lesson.vocabulary;
  const kind = rows[0]?.kind;
  const whole = kind === "line" || kind === "verse";
  const [i, setI] = useState(0);
  const total = whole ? 1 : rows.length;
  const last = whole || i >= rows.length - 1;
  return (
    <View testID="lesson-teach" style={{ gap: 18 }}>
      <TopBar onClose={onClose} lang={lang}>
        <View style={{ height: 14, borderRadius: 999, backgroundColor: palette.track, overflow: "hidden" }}>
          <View style={{ width: `${Math.round(((i + 1) / Math.max(1, total)) * 100)}%`, height: "100%", backgroundColor: palette.indigo }} />
        </View>
      </TopBar>
      <View style={{ gap: 4 }}>
        <Text style={{ color: palette.inkSoft, fontSize: 14, fontWeight: "600" }}>{t(lang, "lesson.newMaterial")}</Text>
        <Text testID="lesson-title" style={{ fontSize: 26, fontWeight: "700", color: palette.ink }}>{loc(lesson.title, lang)}</Text>
        {glossFallback ? <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "lesson.enFallback")}</Text> : null}
      </View>
      {whole ? (
        <View style={{ gap: 12 }}>
          {rows.map((v, n) => (
            <TeachCard key={`${v.lemma}-${n}`} row={v} lang={lang} niqqud={niqqud} translit={translit} compact />
          ))}
        </View>
      ) : (
        <TeachCard row={rows[i]} lang={lang} niqqud={niqqud} translit={translit} />
      )}
      <View style={{ gap: 10 }}>
        <PrimaryButton
          testID={last ? "teach-start" : "teach-next"}
          label={last ? t(lang, "lesson.startPractice") : t(lang, "lesson.nextWord")}
          onPress={() => (last ? onStart() : setI(i + 1))}
        />
        {!last ? <SecondaryButton testID="teach-skip" label={t(lang, "lesson.skipIntro")} onPress={onStart} /> : null}
      </View>
    </View>
  );
}

function glossOf(v: Record<string, string | null>, lang: UiLang): string {
  return glossText(v, lang);
}

function TeachCard({ row: v, lang, niqqud, translit, compact = false }: { row: Record<string, string | null>; lang: UiLang; niqqud: boolean; translit: boolean; compact?: boolean }) {
  const palette = usePalette();
  const lemma = String(v.lemma || "");
  const letter = [...lemma.replace(/[\u0591-\u05C7]/g, "")].length === 1;
  const exampleGloss = lang === "ru" ? String(v.example_ru || "") : String(v[`example_${lang}`] || v.example_en || "");
  const usage = lang === "ru" ? String(v.usage_ru || "") : String(v[`usage_${lang}`] || v.usage_en || "");
  const ref = lang === "ru" ? v.ref_ru || "" : v[`ref_${lang}`] || v.ref_en || "";
  const size = compact ? 28 : letter ? 96 : 56;
  return (
    <View testID="teach-card" style={{ backgroundColor: palette.paper, borderRadius: 28, padding: compact ? 16 : 24, gap: 8, alignItems: compact ? "stretch" : "center" }}>
      <HebrewText pointed={v.pointed} showNiqqud={niqqud} style={{ fontSize: size, lineHeight: Math.round(size * 1.5), textAlign: compact ? "right" : "center", fontFamily: compact ? "NotoSansHebrew_400Regular" : "NotoSansHebrew_700Bold" }}>
        {lemma}
      </HebrewText>
      <AudioButton he={lemma} lang={lang} />
      <Translit he={v.pointed || lemma} text={v.translit} show={translit} align={compact ? "right" : "center"} style={{ fontSize: compact ? 15 : 18, lineHeight: compact ? 22 : 26 }} />
      <Text style={{ color: palette.ink, fontSize: compact ? 16 : 22, lineHeight: compact ? 23 : 30, fontWeight: compact ? "400" : "600", textAlign: compact ? "left" : "center" }}>{glossOf(v, lang)}</Text>
      {ref ? <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{ref}</Text> : null}
      {v.example_he && !compact ? (
        <View style={{ alignSelf: "stretch", backgroundColor: palette.sand, borderRadius: 16, padding: 14, gap: 4, marginTop: 6 }}>
          <Text style={{ color: palette.inkSoft, fontSize: 13, fontWeight: "600" }}>{t(lang, "lesson.example")}</Text>
          <HebrewText showNiqqud={niqqud} style={{ fontSize: 24, lineHeight: 38 }}>{String(v.example_he)}</HebrewText>
          <Translit he={v.example_he} text={v.example_translit} show={translit} align="right" />
          {exampleGloss ? <Text style={{ color: palette.ink, fontSize: 16, lineHeight: 23 }}>{exampleGloss}</Text> : null}
        </View>
      ) : null}
      {usage && !compact ? <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22, textAlign: "center" }}>{usage}</Text> : null}
    </View>
  );
}

/** Dialogue lines as chat bubbles: speaker a on one side, b on the other. */
function ContextLines({ lines, lang, niqqud, translit, graded }: { lines: NonNullable<Exercise["context"]>; lang: UiLang; niqqud: boolean; translit: boolean; graded: boolean }) {
  const palette = usePalette();
  return (
    <View style={{ gap: 10 }}>
      {lines.map((line, i) => {
        const b = line.speaker === "b";
        const speaker = line.speaker ? t(lang, "lesson.speaker", { name: line.speaker === "a" ? "1" : "2" }) : undefined;
        return (
          <View
            key={`${line.he}-${i}`}
            testID="context-line"
            accessibilityLabel={speaker}
            style={{
              alignSelf: line.speaker ? (b ? "flex-start" : "flex-end") : "stretch",
              maxWidth: line.speaker ? "88%" : "100%",
              backgroundColor: line.speaker ? (b ? palette.paper : palette.correctBg) : palette.paper,
              borderRadius: 20,
              borderBottomRightRadius: line.speaker && !b ? 6 : 20,
              borderBottomLeftRadius: b ? 6 : 20,
              paddingHorizontal: 16,
              paddingVertical: 10,
              gap: 2,
            }}
          >
            <HebrewText showNiqqud={niqqud} style={{ fontSize: 26, lineHeight: 42 }}>{line.he}</HebrewText>
            <AudioButton he={line.he} lang={lang} size={36} />
            <Translit he={line.he} text={line.translit} show={translit} align="right" />
            {graded && line.tr ? <Text style={{ color: palette.inkSoft, fontSize: 15 }}>{loc(line.tr, lang)}</Text> : null}
            {line.source ? (
              <Text style={{ color: palette.inkSoft, fontSize: 13 }}>
                {t(lang, "lesson.source")}: {loc(line.source, lang)}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** Side pane on wide screens: the lesson's words for reference while answering. */
function WordList({ lesson, lang, niqqud, translit }: { lesson: Lesson; lang: UiLang; niqqud: boolean; translit: boolean }) {
  const palette = usePalette();
  const kind = lesson.vocabulary[0]?.kind;
  const heading = kind === "line" ? t(lang, "lesson.lines") : kind === "verse" ? t(lang, "lesson.verses") : t(lang, "lesson.vocabulary");
  return (
    <View testID="word-list" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 18, gap: 10 }}>
      <Text style={{ fontWeight: "700", color: palette.ink, fontSize: 17 }}>{heading}</Text>
      {lesson.vocabulary.map((v, i) => (
        <View key={`${v.lemma}-${i}`} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: palette.line, paddingTop: i ? 8 : 0 }}>
          <HebrewText pointed={v.pointed} showNiqqud={niqqud} style={{ fontSize: 22, lineHeight: 34 }}>{String(v.lemma || "")}</HebrewText>
          <Translit he={v.pointed || v.lemma} text={v.translit} show={translit} align="right" />
          <Text style={{ color: palette.inkSoft, fontSize: 15 }}>{glossOf(v, lang)}</Text>
        </View>
      ))}
    </View>
  );
}

function Complete({ done, lesson, lang, translit, onClose }: { done: CompleteResult; lesson: Lesson; lang: UiLang; translit: boolean; onClose: () => void }) {
  const palette = usePalette();
  const gate = done.kind ? GATE_KINDS.has(done.kind) : GATE_KINDS.has(String(lesson.kind));
  const percent = Math.round(done.accuracy * 100);
  if (gate && !done.passed) {
    return (
      <View testID="checkpoint-fail" style={{ backgroundColor: palette.paper, borderRadius: 28, padding: 24, gap: 12, borderWidth: 2, borderColor: palette.incorrect }}>
        <BitiMascot lang={lang} mood="sad" />
        <Text testID="feedback-result" style={{ fontSize: 24, fontWeight: "700", color: palette.incorrect }}>
          {t(lang, "checkpoint.failed")}
        </Text>
        <Text style={{ fontSize: 16, color: palette.ink }}>{t(lang, "lesson.accuracy", { percent })}</Text>
        <Text style={{ fontWeight: "700", fontSize: 16, color: palette.ink }}>{t(lang, "checkpoint.reviewThese")}</Text>
        <View testID="checkpoint-review" style={{ gap: 8 }}>
          {(done.review || []).map((item) => (
            <View key={item.id} style={{ backgroundColor: palette.sand, borderRadius: 16, padding: 12 }}>
              <Text style={{ color: palette.ink, fontSize: 15 }}>{item.prompt ? isolateHebrew(loc(item.prompt, lang)) : item.id}</Text>
              {item.he ? <HebrewText style={{ fontSize: 26, lineHeight: 40 }}>{item.he}</HebrewText> : null}
              {item.he ? <Translit he={item.he} show={translit} align="right" /> : null}
            </View>
          ))}
        </View>
        <PrimaryButton label={t(lang, "review.backToPath")} onPress={onClose} />
      </View>
    );
  }
  const goal = done.daily;
  return (
    <View testID={gate ? "checkpoint-pass" : "lesson-complete"} style={{ backgroundColor: palette.paper, borderRadius: 28, padding: 24, gap: 14, alignItems: "center" }}>
      {done.word_milestone ? (
        <AnimatedBiti lang={lang} mood="happy" state="milestone" size={140} />
      ) : (
        <BitiMascot lang={lang} mood={done.passed === false ? "think" : done.streak_extended ? "streak" : "happy"} size={120} />
      )}
      <Text testID="feedback-result" style={{ fontSize: 28, fontWeight: "700", color: palette.ink, textAlign: "center" }}>
        {gate ? t(lang, "checkpoint.passed") : done.passed === false ? t(lang, "lesson.keepPractising") : t(lang, "lesson.complete")}
      </Text>
      {!gate && done.passed === false ? <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 23, textAlign: "center" }}>{t(lang, "lesson.keepPractisingNote")}</Text> : null}
      {gate && done.badge ? <Text style={{ fontSize: 18, fontWeight: "600", color: palette.indigo }}>{loc(done.badge.title, lang)}</Text> : null}
      {gate && done.next_stage_unlocked ? <Text style={{ color: palette.ink }}>{t(lang, "checkpoint.nextOpen")}</Text> : null}
      <View style={{ flexDirection: "row", gap: 12, alignSelf: "stretch" }}>
        <Stat label={t(lang, "progress.accuracy")} value={`${percent}%`} />
        <Stat label="XP" value={`+${done.xp_awarded}`} />
        {done.streak ? <Stat label={t(lang, "progress.streak")} value={`🔥 ${done.streak}`} /> : null}
      </View>
      {done.streak_extended && done.streak ? <Text testID="streak-up" style={{ color: palette.gold, fontSize: 18, fontWeight: "700" }}>{t(lang, "lesson.streakUp", { n: done.streak })}</Text> : null}
      <LessonRewards lang={lang} done={done} />
      {goal ? (
        <Text style={{ color: goal.lessons >= goal.goal_lessons ? palette.olive : palette.inkSoft, fontSize: 16, fontWeight: "600" }}>
          {goal.lessons >= goal.goal_lessons ? t(lang, "lesson.goalMet") : t(lang, "path.dailyGoal", { done: goal.lessons, goal: goal.goal_lessons })}
        </Text>
      ) : null}
      {done.new_cards ? <Text style={{ color: palette.inkSoft, fontSize: 15 }}>{t(lang, "lesson.newCards", { n: done.new_cards })}</Text> : null}
      <ReminderOffer lang={lang} />
      <View style={{ alignSelf: "stretch" }}>
        <PrimaryButton testID="lesson-continue" label={t(lang, "lesson.continue")} onPress={() => goTab("/learn")} />
      </View>
      {!gate && done.passed === false ? (
        <View style={{ alignSelf: "stretch" }}>
          <SecondaryButton testID="lesson-retry-again" label={t(lang, "lesson.retryLesson")} onPress={() => router.replace(`/learn/${lesson.slug}`)} />
        </View>
      ) : null}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const palette = usePalette();
  return (
    <View style={{ flex: 1, borderRadius: 16, borderWidth: 1, borderColor: palette.line, padding: 12, alignItems: "center", gap: 2 }}>
      <Text style={{ color: palette.inkSoft, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: palette.ink, fontSize: 20, fontWeight: "700" }}>{value}</Text>
    </View>
  );
}

function chip(palette: { line: string; paper: string }) {
  return {
    minHeight: 44,
    justifyContent: "center" as const,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  };
}

function gradeLabel(result: string, lang: UiLang) {
  if (result === "correct") return t(lang, "lesson.correct");
  if (result === "almost") return t(lang, "lesson.almost");
  return t(lang, "lesson.incorrect");
}

function shuffleStable(items: string[], seed: string): string[] {
  const out = [...items];
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
    const j = h % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  if (out.length > 1 && out.every((item, i) => item === items[i])) {
    const first = out.shift();
    if (first) out.push(first);
  }
  return out;
}

function MatchTap({
  exercise,
  pairs,
  setPairs,
  niqqud,
  translit,
}: {
  exercise: Exercise;
  pairs: Record<string, string>;
  setPairs: (v: Record<string, string>) => void;
  niqqud: boolean;
  translit: boolean;
}) {
  const palette = usePalette();
  const { lang } = useAuth();
  const [picked, setPicked] = useState<string | null>(null);
  const left = exercise.left || [];
  const right = useMemo(() => shuffleStable(exercise.right || [], exercise.id), [exercise.id, exercise.right]);
  const used = new Set(Object.values(pairs));
  const tile = (active: boolean, done: boolean) => ({
    minHeight: 64,
    justifyContent: "center" as const,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: active ? palette.indigo : done ? palette.olive : palette.line,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: active ? palette.sand : done ? palette.correctBg : palette.paper,
  });
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: palette.inkSoft, fontSize: 15 }}>{t(lang, "lesson.matchHint")}</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1, gap: 10 }}>
          {right.map((gloss, i) => {
            const taken = used.has(gloss);
            return (
              <Pressable
                key={`${gloss}-${i}`}
                testID={`match-right-${i}`}
                accessibilityRole="button"
                accessibilityLabel={gloss}
                accessibilityState={{ disabled: !picked || taken }}
                disabled={!picked || taken}
                onPress={() => {
                  if (!picked) return;
                  setPairs({ ...pairs, [picked]: gloss });
                  setPicked(null);
                }}
                style={tile(false, taken)}
              >
                <Text style={{ color: palette.ink, fontSize: 16, lineHeight: 22, textAlign: "center" }}>{gloss}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flex: 1, gap: 10 }}>
          {left.map((item) => {
            const selected = picked === item;
            const paired = pairs[item];
            return (
              <Pressable
                key={item}
                testID={`match-${item}`}
                accessibilityRole="button"
                accessibilityLabel={paired ? `${item} ${paired}` : item}
                accessibilityState={{ selected }}
                onPress={() => {
                  if (paired) {
                    const next = { ...pairs };
                    delete next[item];
                    setPairs(next);
                    setPicked(null);
                    return;
                  }
                  setPicked(item);
                }}
                style={tile(selected, Boolean(paired))}
              >
                <HebrewText showNiqqud={niqqud} style={{ fontSize: 26, lineHeight: 40, textAlign: "center" }}>{item}</HebrewText>
                <Translit he={item} show={translit} align="center" />
                {paired ? <Text style={{ color: palette.inkSoft, fontSize: 13, textAlign: "center" }}>{paired}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** Handwriting pad with on-device recognition (ported from main), keyboard as fallback. */
function TracePad({ exercise, value, setValue }: { exercise: Exercise; value: string; setValue: (v: string) => void }) {
  const palette = usePalette();
  const { lang } = useAuth();
  const [keyboard, setKeyboard] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [reset, setReset] = useState(0);
  const target = typeof (exercise as { glyph?: unknown }).glyph === "string" ? String((exercise as { glyph?: string }).glyph) : "";
  const glyph = target ? glyphForChar(target) : undefined;
  const onStrokes = (strokes: Stroke[]) => {
    if (!glyph) return;
    const r = recognise(strokes, glyph.id);
    if (r.verdict === "match") {
      setValue(glyph.char);
      setNote(t(lang, "lesson.writeMatch"));
    } else if (r.verdict === "mismatch" && r.best) {
      setValue(r.best.char);
      setNote(t(lang, "lesson.writeWrong", { char: r.best.char }));
    } else {
      setValue("");
      setNote(t(lang, "lesson.writeUnsure"));
    }
  };
  if (!glyph || keyboard) {
    return (
      <View style={{ backgroundColor: palette.sandDeep, borderRadius: 16, padding: 12, gap: 8 }}>
        <HebrewKeyboard value={value} onChange={setValue} />
      </View>
    );
  }
  return (
    <View testID="trace-pad" style={{ gap: 8 }}>
      <Text style={{ color: palette.ink, textAlign: "center", fontSize: 48 }} {...({ lang: "he" } as object)}>
        {glyph.char}
      </Text>
      <HandwritingCanvas onChange={onStrokes} hint={t(lang, "lesson.writeHint")} resetKey={`${exercise.id}-${reset}`} />
      {note ? (
        <Text testID="trace-note" style={{ color: value === glyph.char ? palette.correct : palette.almost, textAlign: "center" }}>
          {note}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8, justifyContent: "center" }}>
        <Pressable
          testID="trace-clear"
          accessibilityRole="button"
          accessibilityLabel={t(lang, "lesson.clear")}
          onPress={() => {
            setReset((n) => n + 1);
            setValue("");
            setNote(null);
          }}
          style={chip(palette)}
        >
          <Text style={{ color: palette.ink }}>{t(lang, "lesson.clear")}</Text>
        </Pressable>
        <Pressable
          testID="trace-keyboard"
          accessibilityRole="button"
          accessibilityLabel={t(lang, "lesson.useKeyboard")}
          onPress={() => setKeyboard(true)}
          style={chip(palette)}
        >
          <Text style={{ color: palette.ink }}>{t(lang, "lesson.useKeyboard")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ExerciseBody({
  exercise,
  value,
  setValue,
  pairs,
  setPairs,
  order,
  setOrder,
  niqqud,
  translit,
  revealed,
  grade,
  expected,
}: {
  exercise: Exercise;
  value: string;
  setValue: (v: string) => void;
  pairs: Record<string, string>;
  setPairs: (v: Record<string, string>) => void;
  order: string[];
  setOrder: (v: string[]) => void;
  niqqud: boolean;
  translit: boolean;
  /** True once the answer is graded: reading aids that would give the answer away appear only then. */
  revealed: boolean;
  grade: Grade | null;
  expected: string | null;
}) {
  const palette = usePalette();
  const { lang } = useAuth();
  const { answerMode } = usePrefs();
  if (exercise.type === "mc" || exercise.type === "identify_root" || exercise.type === "identify_binyan" || exercise.type === "listen_mc") {
    const choices = exercise.choices || [];
    const label = (c: Record<string, string>) => glossText(c, lang);
    const hebrew = choices.some((c) => c.he);
    // Four short options sit in a 2×2 grid; long sentences stay one per row.
    const grid = choices.length === 4 && choices.every((c) => (c.he ? c.he.length <= 14 : label(c).length <= 22));
    return (
      <View testID={grid ? "choices-grid" : "choices-list"} style={{ flexDirection: grid ? "row" : "column", flexWrap: "wrap", gap: 12 }}>
        {choices.map((c) => {
          const id = c.id;
          const text = label(c);
          const selected = value === id;
          const isAnswer = revealed && expected != null && (expected === text || expected === c.he || expected === c.pointed);
          const wrongPick = revealed && selected && grade?.result !== "correct";
          const rightPick = revealed && selected && grade?.result === "correct";
          const border = rightPick || isAnswer ? palette.correct : wrongPick ? palette.incorrect : selected ? palette.indigo : palette.line;
          const bg = rightPick || isAnswer ? palette.correctBg : wrongPick ? palette.incorrectBg : selected ? palette.sand : palette.paper;
          return (
            <Pressable
              key={id}
              testID={`choice-${id}`}
              accessibilityRole="button"
              accessibilityLabel={c.he || text || id}
              accessibilityState={{ selected, disabled: revealed }}
              disabled={revealed}
              onPress={() => setValue(id)}
              style={{
                ...(grid ? { flexBasis: "47%", flexGrow: 1 } : {}),
                minHeight: grid ? (hebrew ? 104 : 84) : 60,
                justifyContent: "center",
                alignItems: grid ? "center" : "stretch",
                borderWidth: 2,
                borderBottomWidth: 4,
                borderColor: border,
                backgroundColor: bg,
                borderRadius: 20,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              {c.he ? (
                <>
                  <HebrewText pointed={c.pointed} showNiqqud={niqqud} style={{ fontSize: 32, lineHeight: 50, textAlign: grid ? "center" : "right" }}>
                    {c.he}
                  </HebrewText>
                  {/* Recognition: the transliteration would give the answer away, so it shows only after checking. */}
                  <Translit he={c.pointed || c.he} text={c.translit} show={translit && revealed} align={grid ? "center" : "right"} />
                </>
              ) : (
                <Text style={{ color: palette.ink, fontSize: 18, lineHeight: 25, textAlign: grid ? "center" : "left" }}>{text || id}</Text>
              )}
            </Pressable>
          );
        })}
      </View>
    );
  }
  if (exercise.type === "match" || exercise.type === "match_tap") {
    return <MatchTap exercise={exercise} pairs={pairs} setPairs={setPairs} niqqud={niqqud} translit={translit} />;
  }
  if (exercise.type === "order_rtl" || exercise.type === "tiles") {
    const tile = { minHeight: 52, justifyContent: "center" as const, borderRadius: 14, paddingHorizontal: 14, borderWidth: 2, borderBottomWidth: 4 };
    return (
      <View {...({ dir: "rtl" } as object)} style={{ gap: 14 }}>
        <View testID="order-answer" style={{ minHeight: 64, flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, borderBottomWidth: 2, borderColor: palette.line, paddingVertical: 8 }}>
          {order.map((tok, i) => (
            <Pressable
              key={`${tok}-${i}`}
              accessibilityRole="button"
              accessibilityLabel={tok}
              disabled={revealed}
              onPress={() => setOrder(order.filter((_, j) => j !== i))}
              style={[tile, { backgroundColor: palette.paper, borderColor: palette.indigo }]}
            >
              <HebrewText showNiqqud={niqqud} style={{ fontSize: 24, lineHeight: 36, textAlign: "center" }}>{tok}</HebrewText>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
          {(exercise.tokens || []).map((tok) => {
            const used = order.includes(tok);
            return (
              <Pressable
                key={tok}
                testID={`token-${tok}`}
                accessibilityRole="button"
                accessibilityLabel={tok}
                accessibilityState={{ disabled: used || revealed }}
                disabled={used || revealed}
                onPress={() => setOrder([...order, tok])}
                style={[tile, { backgroundColor: used ? palette.sandDeep : palette.paper, borderColor: palette.line }]}
              >
                <HebrewText showNiqqud={niqqud} style={{ fontSize: 24, lineHeight: 36, textAlign: "center" }}>{tok}</HebrewText>
                <Translit he={tok} show={translit} align="center" style={{ fontSize: 12, lineHeight: 16 }} />
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }
  if (exercise.type === "trace") {
    return <TracePad exercise={exercise} value={value} setValue={setValue} />;
  }
  const latin = answerMode === "latin";
  return (
    <View style={{ gap: 12 }}>
      <AnswerModeSwitch />
      {latin ? (
        <TextInput
          testID="latin-input"
          accessibilityLabel={loc(exercise.prompt, lang)}
          accessibilityLanguage="en"
          value={value}
          onChangeText={setValue}
          editable={!revealed}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholder={t(lang, "lesson.latinPlaceholder")}
          placeholderTextColor={palette.inkSoft}
          style={{ borderWidth: 2, borderColor: palette.line, backgroundColor: palette.paper, borderRadius: 18, padding: 14, fontSize: 24, lineHeight: 34, textAlign: "left", writingDirection: "ltr", color: palette.ink }}
          {...({ lang: "en", dir: "ltr" } as object)}
        />
      ) : (
        <>
          <TextInput
            testID="hebrew-input"
            accessibilityLabel={loc(exercise.prompt, lang)}
            accessibilityLanguage="he"
            value={value}
            onChangeText={setValue}
            editable={!revealed}
            showSoftInputOnFocus={false}
            autoCapitalize="none"
            autoCorrect={false}
            style={{ borderWidth: 2, borderColor: palette.line, backgroundColor: palette.paper, borderRadius: 18, padding: 14, fontSize: 34, lineHeight: 52, textAlign: "right", writingDirection: "rtl", color: palette.ink, fontFamily: "NotoSansHebrew_400Regular" }}
            {...({ lang: "he", dir: "rtl" } as object)}
          />
          {!revealed ? <HebrewKeyboard value={value} onChange={setValue} preview={false} /> : null}
        </>
      )}
    </View>
  );
}

function Feedback({
  grade,
  label,
  expected,
  lang,
  niqqud,
  translit,
  children,
}: {
  grade: Grade;
  label: string;
  expected?: string | null;
  lang: UiLang;
  niqqud: boolean;
  translit: boolean;
  children?: React.ReactNode;
}) {
  const palette = usePalette();
  const kind = grade.result === "correct" ? "correct" : grade.result === "almost" ? "almost" : "incorrect";
  const icon = kind === "correct" ? "✓" : kind === "almost" ? "~" : "✕";
  const tone = palette[kind];
  const bg = palette[`${kind}Bg` as "correctBg"];
  return (
    <View testID="feedback" accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ backgroundColor: bg, borderRadius: 24, padding: 18, gap: 10 }}>
      <Text testID="feedback-result" style={{ color: tone, fontWeight: "700", fontSize: 22 }}>
        {icon} {label}
      </Text>
      {grade.diff?.length
        ? grade.diff.map((d) => (
            <Text key={`${d.start}-${d.end}`} testID="diff-span" style={{ color: palette.ink, fontSize: 16 }}>
              {isolateHebrew(`${d.got || "∅"} → ${d.expected}`)}
            </Text>
          ))
        : null}
      {kind !== "correct" && expected ? (
        <View testID="feedback-answer" style={{ gap: 2 }}>
          <Text style={{ color: palette.inkSoft, fontSize: 14, fontWeight: "600" }}>{t(lang, "lesson.correctAnswer")}</Text>
          {/[\u0590-\u05FF]/.test(expected) ? (
            <>
              <HebrewText showNiqqud={niqqud} style={{ fontSize: 32, lineHeight: 50 }}>{expected}</HebrewText>
              <Translit he={expected} show={translit} align="right" />
            </>
          ) : (
            <Text style={{ color: palette.ink, fontSize: 20, fontWeight: "600" }}>{expected}</Text>
          )}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Reading aid for Hebrew inside the question ("Which is “house”?" has none; "Write “שלום”" has one). */
function PromptReading({ exercise, lang, show }: { exercise: Exercise; lang: UiLang; show: boolean }) {
  if (!show) return null;
  const shown = loc(exercise.prompt, lang);
  const runs = hebrewRuns(shown);
  if (!runs.length) return null;
  const pointed = lang !== "he" ? exercise.prompt?.he : undefined;
  const parts = runs.map((run) => (runs.length === 1 && pointed && /[\u0591-\u05C7]/.test(pointed) ? translitOf(pointed) : translitOf(run))).filter(Boolean);
  if (!parts.length) return null;
  return <Translit text={parts.join(" · ")} show testID="prompt-translit" />;
}
