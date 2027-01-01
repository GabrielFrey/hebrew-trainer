/**
 * "Say it aloud": the learner reads a phrase of the lesson, the phone writes down what it heard, and the words
 * that were understood are marked. Never graded: the lesson goes on from the button below whatever happens here.
 * Recording lives in lib/pronounce-listen.ts, the comparison in @biti/speech.
 */
import { comparePronunciation, type PronunciationResult, type WordStatus } from "@biti/speech";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, I18nManager, Linking, Pressable, Text, useWindowDimensions, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { HebrewText } from "@/components/HebrewText";
import { SpeakingBiti } from "@/components/SpeakingBiti";
import { SecondaryButton } from "@/components/ui";
import { useA11y } from "@/lib/a11y";
import { glossText, t, type UiLang } from "@/lib/i18n";
import type { LessonChallenge } from "@/lib/lesson-engine";
import { askToListen, listen, MAX_MS } from "@/lib/pronounce-listen";
import { speakingFace, wordsFollowed } from "@/lib/speaking-biti";
import { loadRecognizer } from "@/lib/speech-recognition";
import { usePalette } from "@/lib/theme";
import { translitOf } from "@/lib/translit";
import { adaptTranslit } from "@/lib/translit-lang";

type Phase = "idle" | "opening" | "listening" | "thinking" | "result" | "denied" | "settings" | "unsupported" | "failed";

/** Room kept for the message under the phrase: two lines of verdict and the line with what was heard. */
const NOTE_HEIGHT = 86;

const MARK: Record<WordStatus, string> = { match: "✓", close: "≈", missing: "×", extra: "" };

export function PronounceStep({ challenge, showPoints, translit, lang, onTried }: { challenge: LessonChallenge; showPoints: boolean; translit: boolean; lang: UiLang; onTried: (heard: boolean) => void }) {
  const palette = usePalette();
  const { reduceMotion } = useA11y();
  const { fontScale } = useWindowDimensions();
  const [recognizer] = useState(loadRecognizer);
  const [phase, setPhase] = useState<Phase>(recognizer ? "idle" : "unsupported");
  const [result, setResult] = useState<PronunciationResult | null>(null);
  const [heard, setHeard] = useState("");
  const [nods, setNods] = useState(0);
  const recording = useRef<{ stop: () => void; cancel: () => void } | null>(null);
  const opening = useRef(false);
  const mounted = useRef(true);
  const volume = useSharedValue(0);
  const elapsed = useSharedValue(0);

  const pointed = challenge.hebrewNikud || challenge.hebrewClean || "";
  const reading = adaptTranslit(lang, challenge.transliteration || translitOf(pointed));
  // Hebrew runs right to left in every interface language; a mirrored (RTL) layout turns "row" around by itself.
  const wordRow = I18nManager.isRTL ? "row" : "row-reverse";

  function cancel() {
    recording.current?.cancel();
    recording.current = null;
    cancelAnimation(elapsed);
    volume.value = 0;
  }

  useEffect(() => {
    mounted.current = true;
    if (!recognizer) onTried(false); // Nothing to try here, so nothing to skip.
    // Leaving the app closes the microphone. The system permission question only makes it "inactive".
    const app = AppState.addEventListener("change", (state) => {
      if (state !== "background" || !recording.current) return;
      cancel();
      setPhase("idle");
    });
    return () => {
      mounted.current = false;
      app.remove();
      cancel();
    };
  }, []);

  async function speak() {
    if (!recognizer || opening.current || recording.current) return;
    opening.current = true;
    setPhase("opening");
    const access = await askToListen(recognizer).catch(() => "failed" as const);
    opening.current = false;
    if (!mounted.current) return;
    if (access !== "granted") return setPhase(access);
    setResult(null);
    setHeard("");
    setNods(0);
    recording.current = listen(recognizer, {
      onStart: () => {
        setPhase("listening");
        elapsed.value = 0;
        elapsed.value = withTiming(1, { duration: MAX_MS, easing: Easing.linear });
      },
      onThinking: () => {
        cancelAnimation(elapsed);
        volume.value = withTiming(0, { duration: 120 });
        setPhase("thinking");
      },
      // The package reports about -2 (silence) to 10 (loud). Straight to the UI thread: no render per sample.
      onVolume: (value) => {
        volume.value = withTiming(Math.min(1, Math.max(0, (value + 2) / 12)), { duration: 100 });
      },
      // One nod per new word; a word the recognizer takes back is not a shake of the head.
      onWords: (text) => setNods((n) => Math.max(n, wordsFollowed(pointed, text))),
      onEnd: (end) => {
        recording.current = null;
        cancelAnimation(elapsed);
        volume.value = 0;
        if (end.kind !== "heard") return setPhase(end.kind);
        const next = comparePronunciation(pointed, end.text);
        setResult(next);
        setHeard(end.text);
        setPhase("result");
        onTried(Boolean(end.text));
        void Haptics.notificationAsync(next.verdict === "understood" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
        AccessibilityInfo.announceForAccessibility(t(lang, message(next, end.text)));
      },
    });
  }

  const ring = useAnimatedStyle(() => ({ transform: [{ scale: 1 + volume.value * 0.35 }], opacity: 0.18 + volume.value * 0.2 }));
  const bar = useAnimatedStyle(() => ({ width: `${elapsed.value * 100}%` }));

  const active = phase === "listening";
  const waiting = phase === "opening" || phase === "thinking";
  const note =
    phase === "result" && result ? message(result, heard)
    : phase === "idle" ? "pronounce.privacy"
    : `pronounce.${phase}`;
  const tint: Record<WordStatus, string> = { match: palette.correct, close: palette.gold, missing: palette.incorrect, extra: palette.inkSoft };
  const markStyle = { fontSize: 15, lineHeight: 18, fontWeight: "700" } as const;
  const phraseStyle = { fontSize: 34, lineHeight: 54, textAlign: "center" } as const;

  return (
    <View testID="engine-pronounce" style={{ alignItems: "center", gap: 8, paddingVertical: 12 }}>
      <SpeakingBiti face={speakingFace(phase, heard && result ? result.verdict : null)} volume={volume} nods={nods} lang={lang} />
      {result && heard ? (
        <View testID="pronounce-words" style={{ flexDirection: wordRow, flexWrap: "wrap", justifyContent: "center", columnGap: 12 }}>
          {result.wordDiff.map((word, i) =>
            word.target ? (
              <View key={i} accessible accessibilityLabel={`${word.target}: ${t(lang, `pronounce.word_${word.status}`)}`} style={{ alignItems: "center" }}>
                <HebrewText pointed={word.target} showNiqqud={showPoints} style={{ ...phraseStyle, color: tint[word.status] }}>
                  {word.target}
                </HebrewText>
                <Text style={{ ...markStyle, color: tint[word.status] }}>{MARK[word.status]}</Text>
              </View>
            ) : null,
          )}
        </View>
      ) : (
        // Laid out as the result is, with room for the marks, so nothing moves when they appear.
        <View accessible accessibilityLanguage="he" accessibilityLabel={challenge.hebrewClean || pointed} style={{ flexDirection: wordRow, flexWrap: "wrap", justifyContent: "center", columnGap: 12 }}>
          {(showPoints ? pointed : challenge.hebrewClean || pointed).split(/\s+/).filter(Boolean).map((word, i) => (
            <View key={i} style={{ alignItems: "center" }}>
              <HebrewText showNiqqud={showPoints} style={{ ...phraseStyle, color: palette.ink }}>{word}</HebrewText>
              <Text style={markStyle}> </Text>
            </View>
          ))}
        </View>
      )}
      {translit && reading ? <Text style={{ color: palette.inkSoft, fontSize: 18, textAlign: "center" }}>{reading}</Text> : null}
      <Text style={{ color: palette.ink, fontSize: 18, textAlign: "center" }}>{glossText(challenge.translation, lang)}</Text>

      {/* One height for every state: the microphone and the button below must not jump as the learner speaks. */}
      <View style={{ minHeight: NOTE_HEIGHT * fontScale, alignSelf: "stretch", alignItems: "center", gap: 8, marginTop: 8 }}>
      <Text testID={`pronounce-${phase === "result" && result ? result.verdict : phase}`} style={{ color: phase === "result" ? palette.ink : palette.inkSoft, fontSize: phase === "result" ? 18 : 15, lineHeight: 23, fontWeight: phase === "result" ? "700" : "400", textAlign: "center" }}>
        {t(lang, note)}
      </Text>
      {phase === "result" && heard ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", columnGap: 8 }}>
          <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "pronounce.heard")}</Text>
          <HebrewText style={{ fontSize: 20, lineHeight: 32, textAlign: "center", color: palette.ink }}>{heard}</HebrewText>
        </View>
      ) : null}

      {active ? (
        <View style={{ width: 160, height: 4, borderRadius: 2, backgroundColor: palette.sandDeep, overflow: "hidden" }}>
          <Animated.View style={[{ height: "100%", borderRadius: 2, backgroundColor: palette.indigo }, bar]} />
        </View>
      ) : null}
      </View>
      {phase === "settings" ? (
        <SecondaryButton testID="pronounce-open-settings" label={t(lang, "pronounce.openSettings")} onPress={() => void Linking.openSettings()} />
      ) : null}
      {phase === "unsupported" || phase === "settings" ? null : (
        <View style={{ alignItems: "center", gap: 6, marginTop: 8 }}>
          <View style={{ width: 104, height: 76, alignItems: "center", justifyContent: "center" }}>
            {active && !reduceMotion ? (
              <Animated.View pointerEvents="none" style={[{ position: "absolute", width: 76, height: 76, borderRadius: 38, backgroundColor: palette.indigo }, ring]} />
            ) : null}
            <Pressable
              testID="pronounce-mic"
              accessibilityRole="button"
              accessibilityLabel={t(lang, active ? "pronounce.stop" : result ? "pronounce.again" : "pronounce.speak")}
              accessibilityState={{ disabled: waiting, busy: waiting }}
              disabled={waiting}
              onPress={() => (active ? recording.current?.stop() : void speak())}
              style={{ width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", backgroundColor: waiting ? palette.sandDeep : palette.indigo }}
            >
              {active ? <View style={{ width: 24, height: 24, borderRadius: 5, backgroundColor: palette.paper }} /> : <Text style={{ fontSize: 30 }}>🎤</Text>}
            </Pressable>
          </View>
          <Text importantForAccessibility="no" accessibilityElementsHidden style={{ color: palette.ink, fontSize: 16, fontWeight: "700" }}>
            {t(lang, active ? "pronounce.stop" : result ? "pronounce.again" : "pronounce.speak")}
          </Text>
        </View>
      )}
    </View>
  );
}

function message(result: PronunciationResult, heard: string): string {
  return heard ? `pronounce.${result.verdict}` : "pronounce.nothing";
}
