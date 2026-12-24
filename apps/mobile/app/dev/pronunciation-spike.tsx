/**
 * Pronunciation spike (phase 0, docs/pronunciation-spike.md). A dev screen behind the flag `pronunciation`
 * (off by default): does Apple speech recognition work fully on the device for he-IL?
 *
 * - Every start passes requiresOnDeviceRecognition: true. The package then refuses to start when the
 *   recognizer cannot run on the device, so there is no fallback to Apple's servers.
 * - No contextual strings, no punctuation, no recording file (recordingOptions.persist stays false).
 *   Only the text results stay in memory on this screen; nothing is sent or saved.
 * - The audio session is read before a run and put back after it, so lesson playback (expo-audio) is unchanged.
 *
 * English only on purpose: a developer tool that the store build never reaches (flag off, no entry point).
 */
import Constants from "expo-constants";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { flag } from "@/lib/flags";
import { SPIKE_PHRASES } from "@/lib/pronunciation-spike-phrases";
import { usePalette } from "@/lib/theme";

type SR = typeof import("expo-speech-recognition");
type Session = ReturnType<SR["ExpoSpeechRecognitionModule"]["getAudioSessionCategoryAndOptionsIOS"]>;

/** Loaded only when the flag is on, so a build without the native module never touches it. */
function loadRecognition(): SR | null {
  if (!flag("pronunciation")) return null;
  try {
    return require("expo-speech-recognition") as SR;
  } catch {
    return null;
  }
}

const LANG = "he-IL";
const MAX_MS = 5000;
const CONDITIONS = ["normal", "airplane", "mistake", "quiet", "noise", "single word"] as const;
type Condition = (typeof CONDITIONS)[number];

type Segment = { segment: string; confidence: number; startTimeMillis: number; endTimeMillis: number };
type Run = {
  n: number;
  phrase: number;
  target: string;
  condition: Condition;
  partials: string[];
  transcript: string;
  confidence: number | null;
  alternatives: string[];
  segments: Segment[];
  latencyMs: number | null;
  error: string | null;
  sessionRestored: string;
};

type Probe = { lang: string; result: string };

function sessionText(s: Session | null): string {
  if (!s) return "n/a";
  return `${s.category} / ${s.mode} / [${s.categoryOptions.join(", ")}]`;
}

export default function PronunciationSpike() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const sr = useRef<SR | null>(loadRecognition()).current;

  const [info, setInfo] = useState<Record<string, string>>({});
  const [probes, setProbes] = useState<Probe[]>([]);
  const [phrase, setPhrase] = useState(0);
  const [condition, setCondition] = useState<Condition>("normal");
  const [listening, setListening] = useState(false);
  const [volume, setVolume] = useState<number | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);

  const saved = useRef<Session | null>(null);
  const current = useRef<Run | null>(null);
  const stopAt = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const probing = useRef<((result: string) => void) | null>(null);

  const refreshInfo = useCallback(async () => {
    if (!sr) return;
    const m = sr.ExpoSpeechRecognitionModule;
    const next: Record<string, string> = {
      platform: `${Platform.OS} ${String(Platform.Version)}`,
      device: Constants.deviceName ?? "n/a",
      "recognition available": String(m.isRecognitionAvailable()),
      "on-device (device default locale only)": String(m.supportsOnDeviceRecognition()),
      "audio session now": Platform.OS === "ios" ? sessionText(m.getAudioSessionCategoryAndOptionsIOS()) : "n/a",
    };
    try {
      const locales = await m.getSupportedLocales({});
      next["supported locales"] = `${locales.locales.length}: ${locales.locales.join(", ")}`;
      next["he-IL listed"] = String(locales.locales.some((l) => l.replace("_", "-") === "he-IL"));
      next["en-US listed"] = String(locales.locales.some((l) => l.replace("_", "-") === "en-US"));
    } catch (e) {
      next["supported locales"] = `error: ${String(e)}`;
    }
    const mic = await m.getMicrophonePermissionsAsync();
    const speech = await m.getSpeechRecognizerPermissionsAsync();
    next["permission: microphone"] = `${mic.status}${mic.canAskAgain ? "" : " (cannot ask again)"}`;
    next["permission: speech recognition"] = `${speech.status}${speech.restricted ? " (restricted)" : ""}`;
    setInfo(next);
  }, [sr]);

  useEffect(() => {
    void refreshInfo();
  }, [refreshInfo]);

  const restoreSession = useCallback((): string => {
    if (!sr || Platform.OS !== "ios" || !saved.current) return "n/a";
    const m = sr.ExpoSpeechRecognitionModule;
    const before = saved.current;
    saved.current = null;
    try {
      m.setCategoryIOS({ category: before.category, categoryOptions: before.categoryOptions, mode: before.mode });
      m.setAudioSessionActiveIOS(false, { notifyOthersOnDeactivation: true });
      const after = m.getAudioSessionCategoryAndOptionsIOS();
      const same = after.category === before.category && after.mode === before.mode;
      return `${same ? "restored" : "DIFFERENT"}: ${sessionText(after)}`;
    } catch (e) {
      return `restore failed: ${String(e)}`;
    }
  }, [sr]);

  const finish = useCallback(
    (patch: Partial<Run>) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const run = current.current;
      current.current = null;
      setListening(false);
      setVolume(null);
      if (!run) return;
      const done: Run = { ...run, ...patch, sessionRestored: restoreSession() };
      setRuns((all) => [done, ...all]);
    },
    [restoreSession],
  );

  // Events. Each handler first serves a running locale probe, then a recording run.
  sr?.useSpeechRecognitionEvent("start", () => {
    if (probing.current) {
      probing.current("on-device OK (recognizer started)");
      probing.current = null;
      sr.ExpoSpeechRecognitionModule.abort();
    }
  });
  // The recognizer may end the audio itself after a pause; latency then counts from the end of the audio.
  sr?.useSpeechRecognitionEvent("audioend", () => {
    if (current.current && !stopAt.current) stopAt.current = Date.now();
  });
  sr?.useSpeechRecognitionEvent("volumechange", (e) => {
    if (current.current) setVolume(e.value);
  });
  sr?.useSpeechRecognitionEvent("result", (e) => {
    const run = current.current;
    if (!run) return;
    const best = e.results[0];
    if (!e.isFinal) {
      run.partials.push(best?.transcript ?? "");
      return;
    }
    const latency = stopAt.current ? Date.now() - stopAt.current : null;
    finish({
      transcript: best?.transcript ?? "",
      confidence: best ? best.confidence : null,
      alternatives: e.results.slice(1).map((r) => r.transcript),
      segments: best?.segments ?? [],
      latencyMs: latency,
    });
  });
  sr?.useSpeechRecognitionEvent("error", (e) => {
    if (probing.current) {
      probing.current(`NOT available: ${e.error} – ${e.message}`);
      probing.current = null;
      return;
    }
    if (current.current) finish({ error: `${e.error}: ${e.message}` });
  });
  sr?.useSpeechRecognitionEvent("end", () => {
    if (probing.current) {
      probing.current("ended without start or error");
      probing.current = null;
    }
    if (current.current) finish({ error: current.current.transcript ? null : "ended without a final result" });
  });

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (current.current || probing.current) sr?.ExpoSpeechRecognitionModule.abort();
      restoreSession();
    },
    [sr, restoreSession],
  );

  const saveSession = () => {
    if (sr && Platform.OS === "ios" && !saved.current) saved.current = sr.ExpoSpeechRecognitionModule.getAudioSessionCategoryAndOptionsIOS();
  };

  const probe = (lang: string) => {
    if (!sr || listening || probing.current) return;
    saveSession();
    new Promise<string>((resolve) => {
      probing.current = resolve;
      sr.ExpoSpeechRecognitionModule.start({ lang, requiresOnDeviceRecognition: true, interimResults: false, addsPunctuation: false });
    }).then((result) => {
      const restored = restoreSession();
      setProbes((all) => [{ lang, result: `${result} · session ${restored}` }, ...all.filter((p) => p.lang !== lang)]);
    });
  };

  const record = () => {
    if (!sr || listening || probing.current) return;
    const target = SPIKE_PHRASES[phrase];
    current.current = {
      n: runs.length + 1,
      phrase: phrase + 1,
      target: target.he,
      condition,
      partials: [],
      transcript: "",
      confidence: null,
      alternatives: [],
      segments: [],
      latencyMs: null,
      error: null,
      sessionRestored: "",
    };
    stopAt.current = null;
    saveSession();
    setListening(true);
    sr.ExpoSpeechRecognitionModule.start({
      lang: LANG,
      requiresOnDeviceRecognition: true,
      interimResults: true,
      maxAlternatives: 3,
      continuous: false,
      addsPunctuation: false,
      volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
    });
    timer.current = setTimeout(stop, MAX_MS);
  };

  function stop() {
    if (!sr || !current.current || stopAt.current) return;
    stopAt.current = Date.now();
    sr.ExpoSpeechRecognitionModule.stop();
  }

  const shareLog = () => {
    const lines = [
      ...Object.entries(info).map(([k, v]) => `${k}: ${v}`),
      ...probes.map((p) => `probe ${p.lang}: ${p.result}`),
      "",
      ...[...runs].reverse().map((r) =>
        [
          `#${r.n} phrase ${r.phrase} [${r.condition}]`,
          `  target: ${r.target}`,
          `  heard:  ${r.transcript || "—"}`,
          `  confidence ${r.confidence ?? "—"} · latency ${r.latencyMs ?? "—"} ms · partials ${r.partials.length}`,
          r.alternatives.length ? `  alternatives: ${r.alternatives.join(" | ")}` : "",
          r.segments.length ? `  words: ${r.segments.map((s) => `${s.segment}(${s.confidence.toFixed(2)})`).join(" ")}` : "",
          r.error ? `  error: ${r.error}` : "",
          `  audio session: ${r.sessionRestored}`,
        ]
          .filter(Boolean)
          .join("\n"),
      ),
    ];
    void Share.share({ message: lines.join("\n") });
  };

  const text = { color: palette.ink, fontSize: 15, lineHeight: 21 } as const;
  const small = { color: palette.inkSoft, fontSize: 13, lineHeight: 18 } as const;
  const button = (label: string, onPress: () => void, testID: string, disabled = false) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 12, justifyContent: "center", backgroundColor: disabled ? palette.inkSoft : palette.indigo }}
    >
      <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );

  const back = (
    <Pressable testID="spike-back" accessibilityRole="button" onPress={() => router.back()} style={{ minHeight: 44, justifyContent: "center" }}>
      <Text style={{ color: palette.indigo, fontSize: 17 }}>Back</Text>
    </Pressable>
  );

  if (!sr) {
    return (
      <View style={{ flex: 1, paddingTop: topInset + 20, paddingHorizontal: 24, backgroundColor: palette.sand, gap: 12 }}>
        {back}
        <Text style={text}>{flag("pronunciation") ? "expo-speech-recognition is not in this build." : "The pronunciation flag is off."}</Text>
      </View>
    );
  }

  const m = sr.ExpoSpeechRecognitionModule;
  const target = SPIKE_PHRASES[phrase];
  return (
    <ScrollView
      testID="pronunciation-spike"
      contentContainerStyle={{ paddingTop: topInset + 20, paddingBottom: insets.bottom + 40, paddingHorizontal: 20, gap: 14, backgroundColor: palette.sand }}
    >
      {back}
      <Text style={{ fontSize: 26, fontWeight: "700", color: palette.ink }}>Pronunciation spike · he-IL</Text>
      <Text style={small}>On-device only (requiresOnDeviceRecognition). No audio file, nothing leaves this screen except a log you share yourself.</Text>

      <View style={{ gap: 4 }}>
        {Object.entries(info).map(([k, v]) => (
          <Text key={k} style={small} selectable>
            <Text style={{ fontWeight: "700", color: palette.ink }}>{k}: </Text>
            {v}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {button("Ask microphone", () => void m.requestMicrophonePermissionsAsync().then(refreshInfo), "spike-ask-mic")}
        {button("Ask speech recognition", () => void m.requestSpeechRecognizerPermissionsAsync().then(refreshInfo), "spike-ask-speech")}
        {button("Refresh", () => void refreshInfo(), "spike-refresh")}
      </View>

      <Text style={{ ...text, fontWeight: "700" }}>On-device probe per locale</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {button("Probe he-IL", () => probe("he-IL"), "spike-probe-he", listening)}
        {button("Probe en-US", () => probe("en-US"), "spike-probe-en", listening)}
      </View>
      {probes.map((p) => (
        <Text key={p.lang} style={small} selectable>
          {p.lang}: {p.result}
        </Text>
      ))}

      <Text style={{ ...text, fontWeight: "700" }}>
        Phrase {phrase + 1}/{SPIKE_PHRASES.length} · {target.words} {target.words === 1 ? "word" : "words"}
      </Text>
      <Text style={{ color: palette.ink, fontSize: 30, lineHeight: 44, textAlign: "right", writingDirection: "rtl" }}>{target.he}</Text>
      <Text style={small}>
        {target.en} · {target.lesson} · {target.source}
      </Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {button("‹ Prev", () => setPhrase((p) => (p + SPIKE_PHRASES.length - 1) % SPIKE_PHRASES.length), "spike-prev", listening)}
        {button("Next ›", () => setPhrase((p) => (p + 1) % SPIKE_PHRASES.length), "spike-next", listening)}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {CONDITIONS.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityState={{ selected: c === condition }}
            onPress={() => setCondition(c)}
            style={{ minHeight: 36, paddingHorizontal: 10, borderRadius: 18, justifyContent: "center", borderWidth: 1.5, borderColor: c === condition ? palette.indigo : palette.inkSoft }}
          >
            <Text style={{ color: c === condition ? palette.indigo : palette.inkSoft, fontSize: 13 }}>{c}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        {listening ? button("Stop", stop, "spike-stop") : button("Record (max 5 s)", record, "spike-record")}
        {listening ? <Text style={small}>listening… volume {volume === null ? "—" : volume.toFixed(1)}</Text> : null}
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {button("Share log", shareLog, "spike-share", runs.length === 0)}
        {button("Clear", () => setRuns([]), "spike-clear", runs.length === 0 || listening)}
      </View>
      {runs.map((r) => (
        <View key={r.n} style={{ gap: 2, paddingVertical: 8, borderTopWidth: 1, borderColor: palette.inkSoft }}>
          <Text style={small}>
            #{r.n} · phrase {r.phrase} · {r.condition} · latency {r.latencyMs ?? "—"} ms · confidence {r.confidence ?? "—"} · partials {r.partials.length}
          </Text>
          <Text style={{ ...text, textAlign: "right", writingDirection: "rtl" }} selectable>
            {r.transcript || "—"}
          </Text>
          {r.alternatives.length ? <Text style={small}>alternatives: {r.alternatives.join(" | ")}</Text> : null}
          {r.segments.length ? <Text style={small}>words: {r.segments.map((s) => `${s.segment} (${s.confidence.toFixed(2)})`).join(" · ")}</Text> : null}
          {r.error ? <Text style={{ ...small, color: palette.ink, fontWeight: "700" }}>error: {r.error}</Text> : null}
          <Text style={small}>audio session: {r.sessionRestored}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
