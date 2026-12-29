/**
 * Compares a target phrase with what the recognizer heard, word by word. Pure text: no audio, no network.
 *
 * It says whether the phrase was understood, never how a sound was made: no percentages and no phoneme verdicts.
 */
import { levenshtein } from "@biti/grading";
import { normalizeHebrew, SOFIT_TO_REG } from "@biti/hebrew-text";
import { NUMBER_WORDS, SOUND_CLASSES } from "./tables.ts";

export type PronunciationVerdict = "understood" | "almost" | "retry" | "unavailable";
export type WordStatus = "match" | "close" | "missing" | "extra";

export type WordDiff = {
  /** The word of the phrase as written in the content; null for an extra word. */
  target: string | null;
  /** The word heard in its place; null when nothing was. A "missing" word with `heard` was said as another word. */
  heard: string | null;
  status: WordStatus;
};

export type PronunciationResult = {
  verdict: PronunciationVerdict;
  wordDiff: WordDiff[];
  /** The recognizer's own number, passed through. It never changes the verdict: wrong words come with 0.97 too. */
  confidence?: number;
  engine: "apple_on_device";
};

export type CompareOptions = {
  confidence?: number;
  /** Letter classes to treat as one sound; by default only the approved ones in tables.ts. */
  soundClasses?: readonly string[];
};

// First guesses. All of them are to be calibrated on the learner recordings of phase 1.
/** Letters a word needs before one or two wrong letters still count as "close"; shorter words must match. */
export const ONE_LETTER_FROM = 5;
export const TWO_LETTERS_FROM = 8;
/** Letters a word needs before a vav or yod inside it may be added or left out. */
export const MATRES_FROM = 3;
/** Share of the phrase that may be only "close" and still be understood: none of 3–4 words, one of 5–9. */
export const CLOSE_SHARE = 0.2;
/** Share of the phrase that must be heard for "almost": one lost word of 4 passes, one of 3 does not. */
export const ALMOST_MIN_SHARE = 0.7;

type Token = { shown: string; key: string };

function tokens(text: string): Token[] {
  return normalizeHebrew(text)
    .split(" ")
    .map((word) => word.replace(/[׳״]/g, ""))
    .filter((word) => /[\u05D0-\u05EA0-9]/.test(word))
    .map((word) => ({ shown: word, key: [...word].map((ch) => SOFIT_TO_REG[ch] ?? ch).join("") }));
}

/** Words of the phrase as the content writes them, niqqud included, in step with `tokens`. */
function writtenWords(text: string): string[] {
  return text
    .replace(/[\u05BE\u2010-\u2014-]/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[^\u05D0-\u05EA0-9]+|[^\u0591-\u05C7\u05D0-\u05EA0-9׳']+$/g, ""))
    .filter((word) => /[\u05D0-\u05EA0-9]/.test(word));
}

/**
 * True when the longer spelling is the shorter one plus vavs or yods inside the word (שלחן / שולחן).
 * The first and last letter stay strict: there vav and yod are "and", a future form or "my", not spelling.
 */
function sameButMatres(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < MATRES_FROM || short.length === long.length) return false;
  if (short[0] !== long[0] || short.at(-1) !== long.at(-1)) return false;
  let i = 0;
  for (const ch of long) {
    if (ch === short[i]) i += 1;
    else if (ch !== "ו" && ch !== "י") return false;
  }
  return i === short.length;
}

const numberKeys = new Map(
  Object.entries(NUMBER_WORDS).map(([digits, words]) => [digits, words.map((word) => tokens(word)[0].key)]),
);

function wordStatus(target: string, heard: string, fold: (key: string) => string): "match" | "close" | null {
  if (target === heard) return "match";
  if (numberKeys.get(heard)?.includes(target) || numberKeys.get(target)?.includes(heard)) return "match";
  if (/\d/.test(target + heard)) return null;
  const a = fold(target);
  const b = fold(heard);
  if (a === b || sameButMatres(a, b)) return "match";
  const allowed = target.length >= TWO_LETTERS_FROM ? 2 : target.length >= ONE_LETTER_FROM ? 1 : 0;
  return allowed > 0 && levenshtein(a, b) <= allowed ? "close" : null;
}

const COST = { match: 0, close: 1, other: 3, gap: 2 };

export function comparePronunciation(
  target: string,
  /** What was heard: null when there was no recognition at all, "" when it ran and heard nothing. */
  transcript: string | null,
  opts: CompareOptions = {},
): PronunciationResult {
  const base = {
    ...(opts.confidence === undefined ? {} : { confidence: opts.confidence }),
    engine: "apple_on_device" as const,
  };
  const want = tokens(target);
  if (transcript === null || want.length === 0) return { verdict: "unavailable", wordDiff: [], ...base };
  const got = tokens(transcript);
  const written = writtenWords(target);
  const shown = (i: number) => (written.length === want.length ? written[i] : want[i].shown);

  const classes = opts.soundClasses ?? SOUND_CLASSES.filter((c) => c.approved).map((c) => c.letters);
  const fold = (key: string) => [...key].map((ch) => classes.find((c) => c.includes(ch))?.[0] ?? ch).join("");
  const status = want.map((w) => got.map((g) => wordStatus(w.key, g.key, fold)));

  // Cheapest alignment of the rest of both phrases, from the end, so the walk below reads left to right.
  const cost = Array.from({ length: want.length + 1 }, () => new Array<number>(got.length + 1).fill(0));
  const pair = (i: number, j: number) => cost[i + 1][j + 1] + COST[status[i][j] ?? "other"];
  for (let i = want.length; i >= 0; i--) {
    for (let j = got.length; j >= 0; j--) {
      if (i === want.length) cost[i][j] = (got.length - j) * COST.gap;
      else if (j === got.length) cost[i][j] = (want.length - i) * COST.gap;
      else cost[i][j] = Math.min(pair(i, j), cost[i + 1][j] + COST.gap, cost[i][j + 1] + COST.gap);
    }
  }

  const wordDiff: WordDiff[] = [];
  let close = 0;
  let missing = 0;
  let extra = 0;
  for (let i = 0, j = 0; i < want.length || j < got.length; ) {
    if (i < want.length && j < got.length && cost[i][j] === pair(i, j)) {
      const s = status[i][j] ?? "missing";
      if (s === "close") close += 1;
      if (s === "missing") missing += 1;
      wordDiff.push({ target: shown(i), heard: got[j].shown, status: s });
      i += 1;
      j += 1;
    } else if (i < want.length && cost[i][j] === cost[i + 1][j] + COST.gap) {
      missing += 1;
      wordDiff.push({ target: shown(i), heard: null, status: "missing" });
      i += 1;
    } else {
      // Saying a word of the phrase again is a hesitation, not a mistake.
      const repeated = status.some((row) => row[j] === "match");
      if (!repeated) extra += 1;
      wordDiff.push({ target: null, heard: got[j].shown, status: "extra" });
      j += 1;
    }
  }

  const closeTooMany = Math.max(0, close - Math.floor(want.length * CLOSE_SHARE));
  const faults = missing + extra + closeTooMany;
  const heardShare = (want.length - missing) / want.length;
  const verdict = faults === 0 ? "understood" : faults === 1 && heardShare >= ALMOST_MIN_SHARE ? "almost" : "retry";
  return { verdict, wordDiff, ...base };
}
