/**
 * Interactive lesson player for `lessonEngineV2`.
 * The state machine and the challenges live in lib/lesson-engine.ts. This file only renders them.
 * Glass is limited to the check button. Body text sits on the sand/paper surfaces.
 */
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, Text, Vibration, View } from "react-native";
import { HebrewKeyboard } from "@/components/HebrewKeyboard";
import { HebrewText } from "@/components/HebrewText";
import { AudioButton } from "@/components/AudioButton";
import { api, type Lesson } from "@/lib/api";
import { playAudio } from "@/lib/audio";
import { isolateHebrew } from "@/lib/bidi";
import { loc, t, type UiLang } from "@/lib/i18n";
import {
  engineProgress,
  nikudFaded,
  startEngine,
  stepEngine,
  type EngineState,
  type LessonChallenge,
} from "@/lib/lesson-engine";
import { usePalette } from "@/lib/theme";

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
  const challenges = (lesson.challenges || []) as LessonChallenge[];
  const [state, setState] = useState<EngineState>(() => startEngine(challenges.map((item) => item.id)));
  const [choice, setChoice] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [bank, setBank] = useState<string[]>([]);
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [armed, setArmed] = useState<string | null>(null);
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
    setArmed(null);
    setXray(false);
    setStreet(false);
    setGrade(null);
    setExpected(null);
  }

  async function check() {
    if (!current || !attempt || busy || state.phase !== "answering") return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { exercise_id: current.id, answer_mode: "he" };
      if (current.kind === "newWord") payload.value = "seen";
      else if (current.kind === "wordBank") payload.value = bank;
      else if (current.kind === "matchPairs") payload.pairs = pairs;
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
        const checked = stepEngine({ ...prev, phase: "answering" }, { type: "check", correct }, challenges);
        return stepEngine(checked, { type: "show" }, challenges);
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
    const next = stepEngine(state, { type: "continue" }, challenges);
    setState(next);
    resetAnswer();
    if (next.phase !== "completed" || !attempt) return;
    setBusy(true);
    try {
      const res = await api<Done>(`/attempts/${attempt}/complete`, { method: "POST" });
      setDone(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(lang, "lesson.error"));
    } finally {
      setBusy(false);
    }
  }

  const width = bar.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  const faded = current?.lexemeId ? nikudFaded(stabilityFor(current.lexemeId)) : false;
  const showPoints = niqqud && (!faded || xray);
  const sheetOk = grade?.result === "correct";

  if (done) {
    return (
      <View testID="engine-done" style={{ gap: 16, backgroundColor: palette.paper, borderRadius: 28, padding: 24 }}>
        <Text style={{ fontSize: 28, fontWeight: "700", color: palette.ink }}>{t(lang, "engine.done")}</Text>
        <Text style={{ color: palette.ink, fontSize: 18 }}>{t(lang, "engine.accuracy", { pct: Math.round((done.accuracy || 0) * 100) })}</Text>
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
    (current.kind === "wordBank" && bank.length >= 3) ||
    (current.kind === "matchPairs" && current.left && Object.keys(pairs).length === current.left.length) ||
    (current.kind === "freeInput" && typed.trim().length > 0) ||
    ((current.kind === "multipleChoice" || current.kind === "listening" || current.kind === "clozeDialogue") && Boolean(choice));

  return (
    <View testID="lesson-engine" style={{ flex: 1, gap: 16 }}>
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
        <Text style={{ color: palette.inkSoft, fontWeight: "700" }}>{isolateHebrew(loc(current.prompt, lang))}</Text>
        {current.kind === "multipleChoice" && current.hebrewClean ? (
          <HebrewText pointed={current.hebrewNikud || current.hebrewClean} showNiqqud={showPoints} style={{ fontSize: 40, lineHeight: 60, textAlign: "center", color: palette.ink }}>
            {current.hebrewClean}
          </HebrewText>
        ) : null}
        {current.kind === "newWord" ? <NewWordCard challenge={current} showPoints={showPoints} translit={translit} lang={lang} street={street} setStreet={setStreet} onXray={setXray} faded={faded} /> : null}
        {current.kind === "multipleChoice" || current.kind === "listening" || current.kind === "clozeDialogue" ? (
          <ChoiceList challenge={current} choice={choice} setChoice={setChoice} lang={lang} showPoints={showPoints} />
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
        {current.kind === "matchPairs" ? <MatchGrid challenge={current} pairs={pairs} setPairs={setPairs} armed={armed} setArmed={setArmed} showPoints={showPoints} /> : null}
        {current.kind === "freeInput" ? <HebrewKeyboard value={typed} onChange={setTyped} /> : null}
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
      {state.phase === "answering" ? (
        <Pressable
          testID="engine-check"
          accessibilityRole="button"
          disabled={!ready || busy}
          onPress={() => void check()}
          style={{ minHeight: 48, borderRadius: 999, justifyContent: "center", backgroundColor: ready ? palette.olive : palette.sandDeep }}
        >
          <Text style={{ textAlign: "center", fontWeight: "700", color: ready ? palette.sand : palette.ink }}>{current.kind === "newWord" ? t(lang, "engine.continue") : t(lang, "engine.check")}</Text>
        </Pressable>
      ) : null}
      {state.phase === "checking" ? <Text style={{ color: palette.inkSoft }}>{t(lang, "engine.checking")}</Text> : null}
      {state.phase === "feedbackShown" && grade ? (
        <View testID="engine-feedback" style={{ borderRadius: 28, padding: 16, gap: 8, backgroundColor: sheetOk ? palette.correctBg : palette.incorrectBg }}>
          <Text style={{ color: palette.ink, fontSize: 20, fontWeight: "700" }}>{sheetOk ? t(lang, "engine.correct") : t(lang, "engine.incorrect")}</Text>
          {state.lastBonus > 0 ? <Text style={{ color: palette.ink, fontWeight: "700" }}>{t(lang, "engine.bonus", { xp: state.lastBonus })}</Text> : null}
          {!sheetOk && expected ? (
            <HebrewText pointed={expected} showNiqqud style={{ fontSize: 22, color: palette.ink, writingDirection: "rtl" }}>
              {expected}
            </HebrewText>
          ) : null}
          {current.shoresh && current.shoreshFamily && current.shoreshFamily.length >= 2 ? (
            <View testID="engine-shoresh" style={{ gap: 4 }}>
              <Text style={{ color: palette.ink, fontWeight: "700" }}>{t(lang, "engine.shoresh")}: {current.shoresh}</Text>
              {current.shoreshFamily.slice(0, 3).map((item) => (
                <Text key={item.he} style={{ color: palette.ink, writingDirection: "rtl", textAlign: "right" }}>
                  {item.he} · {item.label[lang] || item.label.en || item.label.ru}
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
      {translit && (shown?.translit || challenge.transliteration) ? (
        <Text style={{ color: palette.inkSoft, fontSize: 18 }}>{shown?.translit || challenge.transliteration}</Text>
      ) : null}
      <Text style={{ color: palette.ink, fontSize: 18, textAlign: "center" }}>
        {shown ? shown.label[lang] || shown.label.en : challenge.translation?.[lang] || challenge.translation?.en}
      </Text>
      {challenge.example && !shown ? (
        <Text style={{ color: palette.inkSoft, writingDirection: "rtl", textAlign: "right" }}>{challenge.example.he}</Text>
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
      {street && challenge.slang?.note ? <Text style={{ color: palette.inkSoft }}>{challenge.slang.note[lang] || challenge.slang.note.en}</Text> : null}
      {!street && challenge.registerNote ? <Text style={{ color: palette.inkSoft }}>{challenge.registerNote[lang] || challenge.registerNote.en}</Text> : null}
    </Pressable>
  );
}

function ChoiceList({
  challenge,
  choice,
  setChoice,
  lang,
  showPoints,
}: {
  challenge: LessonChallenge;
  choice: string | null;
  setChoice: (id: string) => void;
  lang: UiLang;
  showPoints: boolean;
}) {
  const palette = usePalette();
  return (
    <View style={{ gap: 8 }}>
      {challenge.gender ? <Text style={{ color: palette.inkSoft }}>{challenge.gender === "f" ? t(lang, "engine.feminine") : t(lang, "engine.masculine")}</Text> : null}
      {(challenge.choices || []).map((item) => {
        const selected = choice === item.id;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            onPress={() => setChoice(item.id)}
            style={{ minHeight: 48, borderRadius: 16, borderWidth: 1.5, borderColor: selected ? palette.indigo : palette.line, backgroundColor: palette.paper, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 }}
          >
            <Text style={{ color: palette.indigo, width: 22 }}>{iconFor(item.icon)}</Text>
            {challenge.direction === "gloss" || challenge.kind === "listening" || !item.he ? (
              <Text style={{ color: palette.ink, fontSize: 17, flex: 1 }}>{item.label?.[lang] || item.label?.en || item.label?.ru}</Text>
            ) : (
              <HebrewText pointed={item.he} showNiqqud={showPoints} style={{ fontSize: 20, color: palette.ink, writingDirection: "rtl" }}>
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
  pairs,
  setPairs,
  armed,
  setArmed,
  showPoints,
}: {
  challenge: LessonChallenge;
  pairs: Record<string, string>;
  setPairs: (next: Record<string, string>) => void;
  armed: string | null;
  setArmed: (id: string | null) => void;
  showPoints: boolean;
}) {
  const palette = usePalette();
  const used = new Set(Object.values(pairs));
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ flex: 1, gap: 8 }}>
        {(challenge.left || []).map((he) => (
          <Pressable key={he} accessibilityRole="button" onPress={() => setArmed(he)} style={{ minHeight: 44, borderRadius: 12, justifyContent: "center", paddingHorizontal: 8, backgroundColor: armed === he ? palette.sandDeep : palette.paper, borderWidth: 1, borderColor: palette.line }}>
            <HebrewText pointed={he} showNiqqud={showPoints} style={{ color: palette.ink, writingDirection: "rtl", textAlign: "right" }}>
              {he}
            </HebrewText>
          </Pressable>
        ))}
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        {(challenge.right || []).map((label) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            disabled={!armed || used.has(label)}
            onPress={() => {
              if (!armed) return;
              setPairs({ ...pairs, [armed]: label });
              setArmed(null);
            }}
            style={{ minHeight: 44, borderRadius: 12, justifyContent: "center", paddingHorizontal: 8, backgroundColor: used.has(label) ? palette.sandDeep : palette.paper, borderWidth: 1, borderColor: palette.line }}
          >
            <Text style={{ color: palette.ink }}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
