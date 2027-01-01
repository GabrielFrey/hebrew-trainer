/**
 * How Biti looks while the learner says a phrase aloud. Chosen from the recording state and the verdict only.
 * Pure: no React Native imports.
 */
import { comparePronunciation, type PronunciationVerdict } from "@biti/speech";

export type SpeakingFace = {
  mood: "idle" | "happy" | "think" | "sad";
  state: "idle" | "listen" | "correct" | "tap" | "droop";
};

/** `verdict` is null until something was heard: silence or a broken recording is not the learner's mistake. */
export function speakingFace(phase: string, verdict: PronunciationVerdict | null): SpeakingFace {
  if (phase === "listening" || phase === "opening") return { mood: "idle", state: "listen" };
  if (phase === "thinking") return { mood: "think", state: "listen" };
  if (phase === "result") {
    if (verdict === "understood") return { mood: "happy", state: "correct" };
    if (verdict === "almost") return { mood: "idle", state: "tap" };
    if (verdict === "retry") return { mood: "sad", state: "droop" };
    return { mood: "think", state: "listen" };
  }
  return { mood: "idle", state: "idle" };
}

/** How many words of the phrase are already recognised in what was heard so far. */
export function wordsFollowed(target: string, heardSoFar: string): number {
  return comparePronunciation(target, heardSoFar).wordDiff.filter((word) => word.status === "match").length;
}

/** Big enough to read the face, small enough to keep the microphone on a short screen. */
export function speakingBitiSize(windowHeight: number): number {
  return Math.round(Math.min(176, Math.max(112, windowHeight * 0.2)));
}
