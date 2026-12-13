import { gradeDescription, describeTokens, stemHebrew, type DescribeGrade } from "@biti/grading";
import { useAudioRecorder, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync } from "expo-audio";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { useEffect, useMemo, useState } from "react";
import { Image, Platform, Pressable, Text, TextInput, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { HebrewKeyboard } from "@/components/HebrewKeyboard";
import { HebrewText } from "@/components/HebrewText";
import { LiquidGlassCard } from "@/components/LiquidGlassCard";
import { CHECK_HE, pictureCheck, type DescribeStep } from "@/content/describe-scenes";
import { SCENE_IMAGES } from "@/content/scene-images";
import { hasAudio, playAudio } from "@/lib/audio";
import { flag } from "@/lib/flags";
import { GlassSurface } from "@/lib/glass";
import { t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";
import { uiDirection } from "@/lib/ui-language";

const SPRING = { damping: 12, stiffness: 180, mass: 0.8 };
const tap = (style: Haptics.ImpactFeedbackStyle) => {
  if (Platform.OS !== "web") void Haptics.impactAsync(style);
};

/**
 * Picture-description step, laid out like the iOS 26 system apps: an opaque scene card on top, a Liquid
 * Glass prompt card below it with the voice drop merged into its bottom edge, then the answer field and a
 * capsule check button. Speech is recorded for practice only (no recogniser on the device yet); the check
 * runs on the typed answer with `gradeDescription`, without the network.
 */
export function DescribePicture({ step, lang, lessonWords, niqqud, onDone }: { step: DescribeStep; lang: UiLang; lessonWords: string[]; niqqud: boolean; onDone: (correct: boolean) => void }) {
  const palette = usePalette();
  const rtl = uiDirection(lang) === "rtl";
  const [answer, setAnswer] = useState("");
  const [recording, setRecording] = useState(false);
  const [spoke, setSpoke] = useState(false);
  const [grade, setGrade] = useState<DescribeGrade | null>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const grounded = pictureCheck(step);
  const image = SCENE_IMAGES[step.id] ?? step.imageSource;

  const press = useSharedValue(0);
  const pulse = useSharedValue(0);
  const dragY = useSharedValue(0);

  useEffect(() => {
    if (recording) {
      pulse.value = withRepeat(withSequence(withTiming(1, { duration: 520, easing: Easing.inOut(Easing.quad) }), withTiming(0.25, { duration: 520, easing: Easing.inOut(Easing.quad) })), -1);
    } else {
      cancelAnimation(pulse);
      pulse.value = withSpring(0, SPRING);
    }
  }, [recording, pulse]);

  useEffect(() => () => void Speech.stop(), []);

  async function toggleRecording() {
    tap(recording ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
    if (recording) {
      await recorder.stop();
      setRecording(false);
      setSpoke(true);
      return;
    }
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setRecording(true);
  }

  const gesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Pan()
          .onBegin(() => {
            press.value = withSpring(1, SPRING);
          })
          .onUpdate((e) => {
            // Stretch the neck with the finger, never far enough to tear the drop off the card.
            dragY.value = Math.max(-10, Math.min(18, e.translationY * 0.35));
          })
          .onFinalize(() => {
            press.value = withSpring(0, SPRING);
            dragY.value = withSpring(0, { damping: 9, stiffness: 160 });
          }),
        Gesture.Tap()
          .runOnJS(true)
          .onEnd((_e, ok) => {
            if (ok) void toggleRecording();
          }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recording],
  );

  const wave = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.18 * pulse.value }], opacity: 0.6 + 0.4 * pulse.value }));

  function check() {
    // Checking while the mic is still on would leave "recording…" next to the result.
    if (recording) {
      setRecording(false);
      setSpoke(true);
      void recorder.stop().catch(() => undefined);
    }
    // Keywords and the reference come from this step, the same id as the photo above.
    const res = gradeDescription(answer, grounded.keywords, lessonWords, grounded.reference);
    setGrade(res);
    if (Platform.OS !== "web") void Haptics.notificationAsync(res.result === "correct" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  }

  function listen() {
    tap(Haptics.ImpactFeedbackStyle.Light);
    if (hasAudio(grounded.reference)) return void playAudio(grounded.reference);
    if (!flag("synthSample")) return;
    void Speech.stop();
    // The pointed text gives the voice the vowels it would otherwise have to guess.
    Speech.speak(step.sampleAnswerHe, { language: "he-IL", rate: 0.9 });
  }

  const used = useMemo(() => new Set((grade?.usedTokens || []).map(stemHebrew)), [grade]);
  const lessonSet = useMemo(() => new Set((grade?.usedLessonWords || []).map(stemHebrew)), [grade]);
  const canListen = hasAudio(grounded.reference) || flag("synthSample");
  const ready = describeTokens(answer).length >= 2;
  const prompt = (step.prompts as Record<string, string>)[lang] || step.prompts.en;
  const heAlign = rtl ? "left" : "right"; // RN mirrors left/right under RTL, so this is always the Hebrew start edge

  return (
    <View testID="describe-picture" style={{ gap: 14 }}>
      <View testID="describe-scene" style={{ height: 200, borderRadius: 28, overflow: "hidden", backgroundColor: palette.paper, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: palette.line }}>
        {image ? (
          <Image source={image} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityIgnoresInvertColors accessibilityLabel={step.sampleAnswerPlain} />
        ) : (
          <Text style={{ fontSize: 76 }} accessibilityLabel={t(lang, "describe.title")}>{step.emoji}</Text>
        )}
        {image && step.credit ? (
          <Text testID="describe-credit" style={{ position: "absolute", left: 8, bottom: 8, maxWidth: "92%", color: "#FFFFFF", fontSize: 11, lineHeight: 14, backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 8, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 3 }}>
            {step.credit}
          </Text>
        ) : null}
      </View>

      <LiquidGlassCard
        testID="describe-card"
        press={press}
        pulse={pulse}
        dragY={dragY}
        height={128}
        backdropSource={typeof image === "number" ? image : null}
        dropSlot={
          <GestureDetector gesture={gesture}>
            <Animated.View
              accessible
              accessibilityRole="button"
              accessibilityLabel={recording ? t(lang, "describe.rec") : t(lang, "describe.mic")}
              accessibilityState={{ selected: recording }}
              testID="describe-mic"
              style={[{ width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" }, wave]}
            >
              <Text style={{ fontSize: 26, color: recording ? palette.pomegranate : palette.ink }}>{recording ? "●" : "🎙"}</Text>
            </Animated.View>
          </GestureDetector>
        }
      >
        <Text testID="describe-prompt-he" style={{ color: palette.ink, fontSize: 24, lineHeight: 36, fontWeight: "700", writingDirection: "rtl", textAlign: heAlign }}>
          {step.promptHe}
        </Text>
        <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 21, marginTop: 4 }}>{recording ? t(lang, "describe.rec") : prompt}</Text>
      </LiquidGlassCard>

      {spoke && !recording && !grade ? <Text style={{ color: palette.inkSoft, textAlign: "center" }}>{t(lang, "describe.hint")}</Text> : null}

      {!grade ? (
        <View style={{ gap: 12 }}>
          <TextInput
            testID="describe-input"
            value={answer}
            onChangeText={setAnswer}
            placeholder={t(lang, "describe.ph")}
            placeholderTextColor={palette.inkSoft}
            multiline
            showSoftInputOnFocus={false}
            style={{ minHeight: 96, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 14, fontSize: 20, lineHeight: 30, color: palette.ink, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, writingDirection: "rtl", textAlign: heAlign }}
          />
          <HebrewKeyboard value={answer} onChange={setAnswer} niqqud={false} preview={false} compact newline />
          <Pressable
            testID="describe-check"
            accessibilityRole="button"
            accessibilityLabel={t(lang, "engine.check")}
            disabled={!ready}
            onPress={check}
            style={{ minHeight: 52, borderRadius: 999, justifyContent: "center", backgroundColor: ready ? palette.olive : palette.sandDeep }}
          >
            <Text style={{ textAlign: "center", fontSize: 17, fontWeight: "700", color: ready ? palette.sand : palette.inkSoft }}>{CHECK_HE}</Text>
          </Pressable>
        </View>
      ) : (
        <View testID="describe-feedback" style={{ gap: 12, borderRadius: 28, padding: 18, backgroundColor: grade.result === "correct" ? palette.correctBg : palette.incorrectBg }}>
          <Text style={{ color: palette.ink, fontSize: 20, fontWeight: "700" }}>
            {t(lang, grade.result === "correct" ? "describe.good" : grade.result === "almost" ? "describe.almost" : "describe.retry")}
          </Text>
          <Text testID="describe-answer" style={{ color: palette.ink, writingDirection: "rtl", textAlign: heAlign, fontSize: 20, lineHeight: 32 }}>
            {answer.split(/(\s+)/).map((tok, i) => {
              const st = stemHebrew(tok);
              const hit = Boolean(st) && used.has(st);
              if (!hit) return <Text key={i}>{tok}</Text>;
              const lessonWord = lessonSet.has(st);
              return (
                <Text key={i} style={{ fontWeight: "700", color: lessonWord ? palette.olive : palette.indigo, textDecorationLine: "underline" }}>
                  {tok}
                </Text>
              );
            })}
          </Text>
          <Text style={{ color: palette.inkSoft }}>{t(lang, "describe.found", { n: grade.found, need: grade.need })}</Text>
          {grade.missing.length ? (
            <Text style={{ color: palette.inkSoft }}>
              {t(lang, "describe.missing")}: <Text style={{ writingDirection: "rtl" }}>{grade.missing.slice(0, 3).join(" · ")}</Text>
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: palette.paper, borderRadius: 22, padding: 14 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: palette.inkSoft, fontWeight: "700", fontSize: 13 }}>{t(lang, "describe.sample")}</Text>
              <HebrewText pointed={step.sampleAnswerHe} showNiqqud={niqqud} style={{ fontSize: 20, lineHeight: 32, color: palette.ink, writingDirection: "rtl", textAlign: heAlign }}>
                {grounded.reference}
              </HebrewText>
            </View>
            {canListen ? (
              <Pressable testID="describe-listen" accessibilityRole="button" accessibilityLabel={t(lang, "describe.listen")} onPress={listen}>
                <GlassSurface style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 20, color: palette.indigo }}>🔊</Text>
                </GlassSurface>
              </Pressable>
            ) : null}
          </View>
          <Pressable testID="describe-continue" accessibilityRole="button" onPress={() => onDone(grade.result === "correct")} style={{ minHeight: 52, borderRadius: 999, backgroundColor: palette.olive, justifyContent: "center" }}>
            <Text style={{ textAlign: "center", color: palette.sand, fontSize: 17, fontWeight: "700" }}>{t(lang, "describe.cont")}</Text>
          </Pressable>
          {grade.result !== "correct" ? (
            <Pressable testID="describe-again" accessibilityRole="button" onPress={() => setGrade(null)} style={{ minHeight: 44, borderRadius: 999, backgroundColor: palette.paper, justifyContent: "center" }}>
              <Text style={{ textAlign: "center", color: palette.ink, fontWeight: "700" }}>{t(lang, "describe.again")}</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}
