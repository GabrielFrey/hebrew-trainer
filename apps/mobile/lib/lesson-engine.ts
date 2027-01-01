/**
 * Lesson engine v2. Pure: no React Native imports, so node:test can run it.
 *
 * Challenges are assembled only from the lesson's own vocabulary and exercises,
 * plus an optional pool of other verified items the caller already trusts.
 * Nothing here invents a Hebrew word, ending, or sentence. Listening is emitted
 * only when the caller confirms a real recording. There is no TTS fallback.
 */
import { gradeExercise, type GradeResult } from "@biti/grading";
import { examBudget } from "./section-exam.ts";
import { SERVICE_WORDS, hebrewTokens } from "./lesson-words.ts";
import { sceneForTheme, type DescribeStep } from "../content/describe-scenes.ts";

export const ENGINE_MIN = 14;
export const ENGINE_MAX = 20;

export type ChallengeKind =
  | "newWord"
  | "multipleChoice"
  | "wordBank"
  | "listening"
  | "matchPairs"
  | "clozeDialogue"
  | "freeInput"
  | "pronounce"
  | "describe_picture";

export type EnginePhase = "answering" | "checking" | "feedbackShown" | "completed";

export type ChallengeChoice = {
  id: string;
  he?: string;
  label?: Record<string, string>;
  /** Pos marker already on the lexeme (`noun`, `verb`, …). The UI maps it to a glyph. */
  icon?: string;
};

export type LessonChallenge = {
  id: string;
  kind: ChallengeKind;
  graded: boolean;
  /** A word from an earlier lesson, asked again. */
  review?: boolean;
  /** freeInput at the first two levels: the letters offered instead of the whole keyboard. */
  tiles?: string[];
  prompt: Record<string, string>;
  lexemeId?: string;
  hebrewClean?: string;
  hebrewNikud?: string;
  transliteration?: string | null;
  translation?: Record<string, string>;
  example?: { he: string; tr: Record<string, string>; translit?: string | null } | null;
  /** Set only when a verified recording exists. Never a synthesised voice. */
  audioUrl?: string | null;
  choices?: ChallengeChoice[];
  accepted?: string[];
  bank?: string[];
  solution?: string[];
  left?: string[];
  right?: string[];
  /** Stable id → id. The device keeps this for match pairs so a tap can lock or flash immediately. */
  pairs?: Record<string, string>;
  /** Gloss for each match id, in the UI languages. The right column renders this, not the id. */
  labels?: Record<string, Record<string, string>>;
  cloze?: { before: string; after: string; line: string };
  lines?: Array<{ speaker?: string; he: string }>;
  /** gloss: Hebrew stimulus, answers in the UI language. hebrew: Hebrew options, the prompt names the task. */
  direction?: "gloss" | "hebrew";
  gender?: "m" | "f" | null;
  shoresh?: string | null;
  shoreshFamily?: RelatedWord[];
  /** Words with the same meaning (shared gloss), shown as chips under the card. */
  related?: RelatedWord[];
  /** The finished sentence of a word bank, shown with its reading and translation after checking. */
  reveal?: { he: string; translit?: string | null; tr?: Record<string, string> };
  registerNote?: Record<string, string> | null;
  /** describe_picture only: scene, keywords and reference answer. Graded on the device. */
  describe?: DescribeStep;
  slang?: { he: string; nikud?: string | null; translit?: string | null; label: Record<string, string>; note?: Record<string, string> } | null;
};

export type Vocab = Record<string, string | null>;

export type RelatedWord = { he: string; translit?: string | null; label: Record<string, string> };

export type SlangEntry = {
  he: string;
  pointed?: string | null;
  translit?: string | null;
  en: string;
  ru: string;
  uk?: string | null;
  note?: Record<string, string>;
};

export type EngineContext = {
  /** Other verified words used only as wrong answers when the lesson itself has fewer than four. */
  pool?: Vocab[];
  /** Verified slang items. A street form is attached only on an exact en+ru gloss match. */
  slang?: SlangEntry[];
  /** Root → other verified words that share it. Built by the caller from published vocabulary. */
  family?: Record<string, RelatedWord[]>;
  related?: (row: Vocab) => RelatedWord[];
  /** True only for a bundled human recording. */
  audioOk?: (ref: string) => boolean;
  /** Words from earlier lessons of the same level, to be asked again. */
  review?: Vocab[];
  /** When set, tasks show only Hebrew words this accepts: the lesson's own, earlier ones, and function words. */
  allowed?: (token: string) => boolean;
  /** One phrase to say aloud (lib/spoken-plan.ts). It is extra: never graded, never in place of a question. */
  pronounce?: LessonChallenge | null;
};

export type EngineState = {
  phase: EnginePhase;
  queue: string[];
  cursor: number;
  first: Record<string, "correct" | "incorrect">;
  solved: Record<string, true>;
  combo: number;
  xp: number;
  lastBonus: number;
  /** Result waiting on the feedback sheet. Continue uses this, not the first-try mark. */
  lastCorrect: boolean;
  requeued: boolean;
};

const LANGS = ["en", "ru", "uk", "es", "fr"] as const;
const EDGE = /^[\s.,!?;:"'״׳()[\]«»“”„—–-]+|[\s.,!?;:"'״׳()[\]«»“”„—–-]+$/g;

const PROMPT: Record<string, Record<string, string>> = {
  newWord: {
    en: "New word",
    ru: "Новое слово",
    uk: "Нове слово",
    es: "Palabra nueva",
    fr: "Mot nouveau",
    he: "מילה חדשה",
  },
  newLetter: {
    en: "New letter",
    ru: "Новая буква",
    uk: "Нова літера",
    es: "Letra nueva",
    fr: "Nouvelle lettre",
    he: "אות חדשה",
  },
  letterName: {
    en: "What is this letter called?",
    ru: "Как называется эта буква?",
    uk: "Як називається ця літера?",
    es: "¿Cómo se llama esta letra?",
    fr: "Comment s'appelle cette lettre ?",
    he: "איך קוראים לאות הזאת?",
  },
  mean: {
    en: "What does this mean?",
    ru: "Что это значит?",
    uk: "Що це означає?",
    es: "¿Qué significa?",
    fr: "Que signifie ceci ?",
    he: "מה זה אומר?",
  },
  bank: {
    en: "Build the sentence",
    ru: "Соберите фразу",
    uk: "Складіть речення",
    es: "Forma la frase",
    fr: "Construisez la phrase",
    he: "בנו את המשפט",
  },
  match: {
    en: "Match the pairs",
    ru: "Сопоставьте пары",
    uk: "Зіставте пари",
    es: "Une las parejas",
    fr: "Associez les paires",
    he: "התאימו זוגות",
  },
  cloze: {
    en: "Choose the missing word",
    ru: "Выберите пропущенное слово",
    uk: "Оберіть пропущене слово",
    es: "Elige la palabra que falta",
    fr: "Choisissez le mot manquant",
    he: "בחרו את המילה החסרה",
  },
  type: {
    en: "Write in Hebrew: «{g}»",
    ru: "Напишите на иврите: «{g}»",
    uk: "Напишіть івритом: «{g}»",
    es: "Escribe en hebreo: «{g}»",
    fr: "Écrivez en hébreu : «{g}»",
    he: "כתבו בעברית: «{g}»",
  },
  listen: {
    en: "What did you hear?",
    ru: "Что вы услышали?",
    uk: "Що ви почули?",
    es: "¿Qué has oído?",
    fr: "Qu’avez-vous entendu ?",
    he: "מה שמעתם?",
  },
  feminine: {
    en: "Choose the feminine form",
    ru: "Выберите форму женского рода",
    uk: "Оберіть форму жіночого роду",
    es: "Elige la forma femenina",
    fr: "Choisissez la forme féminine",
    he: "בחרו את צורת הנקבה",
  },
  pronounce: {
    en: "Say it aloud",
    ru: "Скажите вслух",
    uk: "Скажіть уголос",
    es: "Dilo en voz alta",
    fr: "Dites-le à voix haute",
    he: "אמרו בקול",
  },
};

function rng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function gloss(row: Vocab): Record<string, string> {
  const out: Record<string, string> = {};
  for (const lang of LANGS) if (row[lang]) out[lang] = String(row[lang]);
  return out;
}

/** The example sentence's translation in every language the row has. */
function exampleGloss(row: Vocab): Record<string, string> {
  const out: Record<string, string> = {};
  for (const lang of LANGS) if (row[`example_${lang}`]) out[lang] = String(row[`example_${lang}`]);
  return out;
}

/** "Write in Hebrew: «house»" in every language that has a gloss. Russian is omitted when ru is missing. */
function typePrompt(row: Vocab): Record<string, string> {
  const words = gloss(row);
  const out: Record<string, string> = {};
  for (const lang of Object.keys(PROMPT.type)) {
    const word = words[lang];
    if (!word) continue;
    out[lang] = PROMPT.type[lang].replace("{g}", word);
  }
  return out;
}

function tokensOf(pointed: string): string[] | null {
  const tokens = pointed
    .trim()
    .split(/\s+/)
    .map((tok) => tok.replace(EDGE, ""))
    .filter(Boolean);
  if (tokens.length < 3 || tokens.length > 8 || new Set(tokens).size !== tokens.length) return null;
  return tokens;
}

function plain(value: string): string {
  return value.replace(/[\u0591-\u05C7]/g, "");
}

function sameHe(a: string, b: string): boolean {
  return plain(a) === plain(b);
}

function rowHe(row: Vocab): string {
  return String(row.unpointed || row.lemma || "");
}

function rowPointed(row: Vocab): string {
  return String(row.pointed || row.lemma || "");
}

function isContentWord(row: Vocab): boolean {
  const he = rowHe(row);
  if (!he || he.length > 24) return false;
  if (row.kind === "line" || row.kind === "verse") return false;
  return Boolean(row.en || row.ru);
}

function glossChoice(row: Vocab, id: string): ChallengeChoice {
  return {
    id,
    label: gloss(row),
    ...(row.pos ? { icon: String(row.pos) } : {}),
  };
}

function familyFor(row: Vocab, ctx: EngineContext): LessonChallenge["shoreshFamily"] {
  const root = row.root ? String(row.root) : "";
  if (!root || !ctx.family?.[root]) return undefined;
  const own = rowHe(row);
  const others = ctx.family[root].filter((item) => item.he && !sameHe(item.he, own)).slice(0, 6);
  return others.length ? others : undefined;
}

function slangFor(row: Vocab, ctx: EngineContext): LessonChallenge["slang"] {
  if (!ctx.slang?.length || row.kind === "slang") return null;
  const en = (row.en || "").trim();
  const ru = (row.ru || "").trim();
  if (!en || !ru) return null;
  const hits = ctx.slang.filter((item) => item.en.trim() === en && item.ru.trim() === ru && !sameHe(item.he, rowHe(row)));
  if (hits.length !== 1) return null;
  const hit = hits[0];
  return {
    he: hit.he,
    nikud: hit.pointed || null,
    translit: hit.translit || null,
    label: { en: hit.en, ru: hit.ru, ...(hit.uk ? { uk: hit.uk } : {}) },
    ...(hit.note ? { note: hit.note } : {}),
  };
}

function registerNote(row: Vocab): Record<string, string> | null {
  const note: Record<string, string> = {};
  for (const lang of LANGS) {
    const value = row[`usage_${lang}`];
    if (value) note[lang] = String(value);
  }
  return Object.keys(note).length ? note : null;
}

function newWord(slug: string, n: number, row: Vocab, ctx: EngineContext): LessonChallenge {
  const example = row.example_he
    ? {
        he: String(row.example_he),
        tr: exampleGloss(row),
        translit: row.example_translit || null,
      }
    : null;
  const audio = row.audio && ctx.audioOk?.(String(row.audio)) ? String(row.audio) : null;
  return {
    id: `v2:${slug}:new:${n}`,
    kind: "newWord",
    graded: false,
    prompt: PROMPT.newWord,
    lexemeId: rowHe(row),
    hebrewClean: rowHe(row),
    hebrewNikud: rowPointed(row),
    transliteration: row.translit || null,
    translation: gloss(row),
    example,
    audioUrl: audio,
    shoresh: row.root ? String(row.root) : null,
    shoreshFamily: familyFor(row, ctx),
    related: ctx.related?.(row) || undefined,
    registerNote: row.kind === "slang" ? registerNote(row) : null,
    slang: slangFor(row, ctx),
    gender: row.gender === "m" || row.gender === "f" ? row.gender : null,
  };
}

function meaningChoices(row: Vocab, words: Vocab[], pool: Vocab[], rand: () => number): ChallengeChoice[] | null {
  const own = rowHe(row);
  const others = [...words, ...pool].filter((item) => rowHe(item) && !sameHe(rowHe(item), own) && (item.en || "") !== (row.en || ""));
  const picked: Vocab[] = [];
  for (const item of shuffle(others, rand)) {
    if (picked.some((have) => sameHe(rowHe(have), rowHe(item)) || have.en === item.en)) continue;
    picked.push(item);
    if (picked.length === 3) break;
  }
  if (picked.length < 3) return null;
  return shuffle([glossChoice(row, "right"), ...picked.map((item, i) => glossChoice(item, `d${i}`))], rand);
}

function hebrewChoices(row: Vocab, words: Vocab[], pool: Vocab[], rand: () => number): ChallengeChoice[] | null {
  const own = rowPointed(row);
  const picked: Vocab[] = [];
  for (const item of shuffle([...words, ...pool], rand)) {
    const he = rowPointed(item);
    if (!he || sameHe(rowHe(item), rowHe(row)) || (item.en || "") === (row.en || "")) continue;
    if (picked.some((have) => sameHe(rowHe(have), rowHe(item)))) continue;
    picked.push(item);
    if (picked.length === 3) break;
  }
  if (picked.length < 3) return null;
  return shuffle([{ id: "right", he: own }, ...picked.map((item, i) => ({ id: `d${i}`, he: rowPointed(item) }))], rand);
}

/** "How is “bread” said in Hebrew?" in every content language. */
function sayPrompt(row: Vocab): Record<string, string> {
  const meaning = gloss(row) as Record<string, string | undefined>;
  return Object.fromEntries(LANGS.map((lang) => [lang, `«${meaning[lang] || meaning.en || ""}»`]));
}

function feminineChoice(slug: string, row: Vocab, words: Vocab[], rand: () => number): LessonChallenge | null {
  const feminine = String(row.feminine || "");
  if (!feminine || sameHe(feminine, rowPointed(row))) return null;
  const distractors = words
    .map(rowPointed)
    .filter((he) => he && !sameHe(he, feminine) && !sameHe(he, rowPointed(row)));
  const unique = [...new Set(distractors)];
  if (unique.length < 3) return null;
  const options = shuffle(
    [{ id: "right", he: feminine }, ...unique.slice(0, 3).map((he, i) => ({ id: `f${i}`, he }))],
    rand,
  );
  return {
    id: `v2:${slug}:fem:${rowHe(row)}`,
    kind: "multipleChoice",
    graded: true,
    direction: "hebrew",
    prompt: PROMPT.feminine,
    hebrewClean: rowHe(row),
    hebrewNikud: rowPointed(row),
    choices: options,
    accepted: ["right"],
  };
}

function fromExercise(slug: string, ex: Record<string, unknown>, rand: () => number): LessonChallenge | null {
  const type = String(ex.type || "");
  const id = `v2:${slug}:${type}:${String(ex.id || "x")}`;
  const prompt = (ex.prompt as Record<string, string>) || PROMPT.mean;
  if (type === "mc" || type === "identify_root" || type === "identify_binyan") {
    const choices = Array.isArray(ex.choices) ? (ex.choices as Array<Record<string, string>>) : [];
    if (choices.length < 2 || !Array.isArray(ex.accepted)) return null;
    const mapped = choices.map((choice) => ({
      id: String(choice.id),
      ...(choice.he ? { he: String(choice.he) } : {}),
      label: Object.fromEntries(LANGS.filter((lang) => choice[lang]).map((lang) => [lang, String(choice[lang])])),
    }));
    const hebrewOptions = mapped.some((choice) => choice.he);
    const generic = !prompt.en || prompt.en === PROMPT.mean.en;
    if (hebrewOptions && generic) return null;
    return {
      id,
      kind: "multipleChoice",
      graded: true,
      direction: hebrewOptions ? "hebrew" : "gloss",
      prompt,
      // A syllable shown large. Passed as both forms, so its vowel stays when niqqud is switched off.
      ...(typeof ex.show === "string" ? { hebrewClean: ex.show, hebrewNikud: ex.show } : {}),
      choices: mapped,
      accepted: (ex.accepted as string[]).map(String),
    };
  }
  if (type === "type_he") {
    const accepted = Array.isArray(ex.accepted) ? (ex.accepted as string[]).map(String) : [];
    if (!accepted.length) return null;
    return {
      id,
      kind: "freeInput",
      graded: true,
      prompt,
      hebrewClean: plain(accepted[0]),
      hebrewNikud: accepted.find((form) => form !== plain(form)) || accepted[0],
      transliteration: Array.isArray(ex.accepted_translit) ? String((ex.accepted_translit as string[])[0] || "") : null,
      accepted,
    };
  }
  if (type === "order_rtl" || type === "tiles") {
    const solution = Array.isArray(ex.accepted) ? (ex.accepted as string[]).map(String) : [];
    const bank = Array.isArray(ex.tokens) ? (ex.tokens as string[]).map(String) : [];
    if (solution.length < 3 || bank.length < 3) return null;
    const tr = ex.translation && typeof ex.translation === "object" ? (ex.translation as Record<string, string>) : undefined;
    return { id, kind: "wordBank", graded: true, prompt, bank: shuffle(bank, rand), solution, accepted: solution, reveal: { he: solution.join(" "), ...(tr ? { tr } : {}) } };
  }
  if (type === "match" || type === "match_tap") {
    const raw = (ex.pairs as Record<string, string>) || {};
    const byLang = (ex.pairs_by_lang as Record<string, Record<string, string>>) || {};
    const keys = Object.keys(raw);
    if (keys.length < 3) return null;
    const labels: Record<string, Record<string, string>> = {};
    const pairs: Record<string, string> = {};
    for (const key of keys) {
      pairs[key] = key;
      const label: Record<string, string> = {};
      for (const lang of LANGS) {
        const value = byLang[lang]?.[key] || (lang === "en" ? raw[key] : "");
        if (value) label[lang] = String(value);
      }
      if (!label.en && raw[key]) label.en = String(raw[key]);
      labels[key] = label;
    }
    return {
      id,
      kind: "matchPairs",
      graded: true,
      prompt: prompt.en ? prompt : PROMPT.match,
      left: shuffle(keys, rand),
      right: shuffle(keys, rand),
      labels,
      pairs,
    };
  }
  return null;
}

/** Pronouns and particles fit almost any sentence, so as a distractor they can make a second valid answer. */
const BANK_FILLER = new Set(["את", "אתה", "אתם", "אתן", "אני", "הוא", "היא", "אנחנו", "הם", "הן", "זה", "זו", "זאת", "לא", "גם", "כן", "של", "עם", "על", "אל", "מה", "מי", "כי", "אם"]);

function wordBankFromExample(slug: string, row: Vocab, words: Vocab[], rand: () => number): LessonChallenge | null {
  if (!row.example_he) return null;
  const solution = tokensOf(String(row.example_he));
  if (!solution) return null;
  const extras = words
    .map(rowHe)
    .filter((he) => he && !he.includes(" ") && !solution.some((tok) => sameHe(tok, he)) && !BANK_FILLER.has(plain(he)))
    .slice(0, 2);
  return {
    id: `v2:${slug}:bank:ex`,
    kind: "wordBank",
    graded: true,
    prompt: {
      ...PROMPT.bank,
      ...(row.example_en ? { en: `${PROMPT.bank.en}: ${row.example_en}` } : {}),
      ...Object.fromEntries(LANGS.filter((lang) => lang !== "en" && row[`example_${lang}`] && PROMPT.bank[lang]).map((lang) => [lang, `${PROMPT.bank[lang]}: ${row[`example_${lang}`]}`])),
    },
    bank: shuffle([...solution, ...extras], rand),
    solution,
    accepted: solution,
    reveal: {
      he: String(row.example_he),
      translit: row.example_translit || null,
      tr: exampleGloss(row),
    },
  };
}

function clozeFromLines(slug: string, lines: Array<{ speaker?: string; he: string }>, words: Vocab[], rand: () => number): LessonChallenge | null {
  if (lines.length < 2) return null;
  const host = lines[lines.length - 1];
  const parts = host.he.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const blankAt = parts.findIndex((tok) => words.some((row) => sameHe(rowHe(row), tok)));
  const index = blankAt >= 0 ? blankAt : parts.length - 1;
  const missing = parts[index];
  const optionRows = words.filter((row) => rowHe(row) && !sameHe(rowHe(row), missing));
  const options = [missing, ...shuffle(optionRows, rand).map(rowPointed).filter((he, i, all) => all.indexOf(he) === i)].slice(0, 4);
  if (options.length < 2) return null;
  const owner = words.find((row) => sameHe(rowHe(row), missing));
  return {
    id: `v2:${slug}:cloze:1`,
    kind: "clozeDialogue",
    graded: true,
    prompt: PROMPT.cloze,
    lines: lines.slice(0, 3).map((line) => ({ speaker: line.speaker, he: line.he })),
    cloze: { before: parts.slice(0, index).join(" "), after: parts.slice(index + 1).join(" "), line: host.he },
    choices: shuffle(
      options.map((he, i) => ({ id: i === 0 ? "right" : `c${i}`, he })),
      rand,
    ).map((choice) => (sameHe(choice.he || "", missing) ? { ...choice, id: "right" } : choice)),
    accepted: ["right"],
    gender: owner?.gender === "m" || owner?.gender === "f" ? owner.gender : null,
  };
}

function listeningFor(slug: string, row: Vocab, words: Vocab[], pool: Vocab[], rand: () => number, audio: string): LessonChallenge | null {
  const choices = meaningChoices(row, words, pool, rand);
  if (!choices) return null;
  return {
    id: `v2:${slug}:listen:1`,
    kind: "listening",
    graded: true,
    prompt: PROMPT.listen,
    direction: "gloss",
    audioUrl: audio,
    hebrewClean: rowHe(row),
    hebrewNikud: rowPointed(row),
    choices,
    accepted: ["right"],
  };
}

const RANK: Record<ChallengeKind, number> = {
  newWord: 0,
  multipleChoice: 1,
  wordBank: 2,
  listening: 3,
  matchPairs: 4,
  clozeDialogue: 5,
  freeInput: 6,
  pronounce: 7,
  describe_picture: 8,
};

function fit(slug: string, list: LessonChallenge[]): LessonChallenge[] {
  const seen = new Set<string>();
  const unique = list.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  unique.sort((a, b) => RANK[a.kind] - RANK[b.kind]);
  const capped = unique.slice(0, ENGINE_MAX);
  const donors = capped.filter((item) => item.graded && (item.kind === "multipleChoice" || item.kind === "freeInput" || item.kind === "wordBank"));
  let n = 0;
  while (capped.length < ENGINE_MIN && donors.length && n < 24) {
    const src = donors[n % donors.length];
    n += 1;
    const id = `${src.id}:again:${n}`;
    if (seen.has(id)) continue;
    seen.add(id);
    capped.push({ ...src, id });
  }
  return capped.slice(0, ENGINE_MAX);
}

/** One word may be the subject of at most this many challenges in a lesson. */
export const WORD_REPEAT_MAX = 4;

/** The words a challenge is about: its prompt word, answer or sentence. Wrong options do not count. */
export function challengeWords(c: LessonChallenge): string[] {
  const raw: unknown[] = [c.hebrewClean, c.lexemeId, ...(c.accepted || []), ...(c.solution || []), c.example?.he, ...(c.left || []), ...(c.lines || []).map((x) => x.he), c.cloze?.before, c.cloze?.after];
  const out = new Set<string>();
  for (const value of raw) {
    if (typeof value !== "string") continue;
    for (const piece of value.replace(/\u05BE/g, " ").split(/\s+/)) {
      const bare = plain(piece.replace(EDGE, ""));
      if (bare.length > 1 && /[\u05D0-\u05EA]/.test(bare) && !SERVICE_WORDS.has(bare)) out.add(bare);
    }
  }
  return [...out];
}

/** Lower number is dropped first when a word is over the limit. Introductions and review are never dropped. */
function dropOrder(c: LessonChallenge): number {
  if (c.kind === "newWord" || c.review || c.kind === "describe_picture") return -1;
  if (c.id.includes(":again:")) return 0;
  if (c.kind === "freeInput") return 1;
  if (c.kind === "matchPairs") return 2;
  if (c.kind === "wordBank") return 3;
  if (c.kind === "clozeDialogue") return 4;
  return 5;
}

/**
 * Keep every word to WORD_REPEAT_MAX challenges and never ask about the same word in two challenges in a row.
 * A lesson is never cut below ENGINE_MIN. Introductions stay before the questions that use them.
 */
export function limitRepeats(list: LessonChallenge[], cap = WORD_REPEAT_MAX): LessonChallenge[] {
  let out = [...list];
  const count = () => {
    const map = new Map<string, number[]>();
    out.forEach((c, i) => challengeWords(c).forEach((w) => (map.get(w) || map.set(w, []).get(w)!).push(i)));
    return map;
  };
  for (let guard = 0; guard < 40 && out.length > ENGINE_MIN; guard++) {
    const over = [...count()].filter(([, at]) => at.length > cap);
    if (!over.length) break;
    let pick = -1;
    let best = 99;
    for (const [, at] of over) {
      for (const i of at) {
        const rank = dropOrder(out[i]);
        if (rank >= 0 && (rank < best || (rank === best && i > pick))) { best = rank; pick = i; }
      }
    }
    if (pick < 0) break;
    out = out.filter((_, i) => i !== pick);
  }
  // Pull a later challenge forward when two neighbours share a word, unless it asks about a word not yet introduced.
  for (let i = 1; i < out.length; i++) {
    const prev = new Set(challengeWords(out[i - 1]));
    if (!challengeWords(out[i]).some((w) => prev.has(w))) continue;
    const pending = new Set(out.slice(i).filter((c) => c.kind === "newWord").flatMap(challengeWords));
    for (let j = i + 1; j < out.length; j++) {
      const words = challengeWords(out[j]);
      if (words.some((w) => prev.has(w))) continue;
      if (out[j].kind !== "newWord" && words.some((w) => pending.has(w))) continue;
      const [moved] = out.splice(j, 1);
      out.splice(i, 0, moved);
      break;
    }
  }
  return out;
}

/** Longer phrases lost their end in the device test of phase 0; single words were heard as other words. */
export const PRONOUNCE_WORDS = { min: 3, max: 4 };

/** The first example sentence of the lesson short enough to say in one go, or null. */
function pronounceStep(slug: string, vocab: Vocab[]): LessonChallenge | null {
  for (const row of vocab) {
    const pointed = String(row.example_he || "").trim();
    // A digit or a Latin word has no single spelling to compare what was heard with.
    if (!pointed || /[0-9A-Za-z]/.test(pointed) || !row.example_en || !row.example_ru) continue;
    const count = hebrewTokens(pointed).length;
    if (count < PRONOUNCE_WORDS.min || count > PRONOUNCE_WORDS.max) continue;
    return {
      id: `v2:${slug}:pronounce:1`,
      kind: "pronounce",
      graded: false,
      prompt: PROMPT.pronounce,
      hebrewClean: plain(pointed.replace(/\u05BE/g, " ")),
      hebrewNikud: pointed,
      transliteration: row.example_translit || null,
      translation: exampleGloss(row),
    };
  }
  return null;
}

/** Phrases in one sitting of Practice → Pronunciation. */
export const PHRASES_MAX = 5;

const VOWEL = /[\u05B0-\u05BC\u05C7]/;

/** Can a learner see how the phrase is read: a transliteration, or vowel points on every word. */
export function isReadable(phrase: LessonChallenge): boolean {
  return Boolean(phrase.transliteration) || (phrase.hebrewNikud || "").split(/[\s\u05BE]+/).every((word) => !/[א-ת]/.test(word) || VOWEL.test(word));
}

/**
 * Phrases for Practice → Pronunciation: at most one from each lesson, chosen by the same rule as the step in the
 * lesson itself. Phrases that show how they are read come first; bare letters only fill the places left over.
 * Lessons are looked at one by one in the given order, and the search stops once there are enough readable phrases.
 */
export function phrasesFrom(lessons: Iterable<EngineLesson>, allowed: (slug: string) => ((token: string) => boolean) | undefined, max = PHRASES_MAX): LessonChallenge[] {
  const readable: LessonChallenge[] = [];
  const bare: LessonChallenge[] = [];
  const seen = new Set<string>();
  for (const lesson of lessons) {
    if (readable.length >= max) break;
    if (lesson.kind === "exam") continue;
    const step = pronounceStep(lesson.slug, knownExamples(lesson.vocabulary || [], allowed(lesson.slug)));
    if (!step) continue;
    const list = isReadable(step) ? readable : bare;
    const text = `${list === readable}:${step.hebrewClean}`;
    if (seen.has(text)) continue;
    seen.add(text);
    list.push(step);
  }
  return [...readable, ...bare.filter((item) => !seen.has(`true:${item.hebrewClean}`))].slice(0, max);
}

export type EngineLesson = {
  slug: string;
  level?: string;
  kind?: string;
  /** Curriculum theme (`th`). A lesson with a matching scene ends with a picture description. */
  theme?: string;
  vocabulary?: Vocab[];
  exercises?: Array<Record<string, unknown>>;
};

const LATE_LEVELS = new Set(["intermediate", "upper", "advanced", "fluent"]);
/** Pre-Alef and Alef: answers are built from a few letter tiles, and there is no picture to describe. */
export const SOFT_LEVELS = new Set(["starter", "beginner"]);
const LETTERS = "אבגדהוזחטיכלמנסעפצקרשת";
/** Words from earlier lessons asked again at the start of a lesson. */
export const REVIEW_MAX = 3;

/** The letters of the answer plus three that are not in it. A tile can be used more than once. */
export function letterTiles(id: string, answer: string, pointed: string): string[] {
  const rand = rng(`tiles:${id}`);
  const own = [...new Set([...plain(answer)].filter((ch) => ch.trim()))];
  const extra = shuffle([...LETTERS].filter((ch) => !own.includes(ch)), rand).slice(0, 3);
  const tiles = shuffle([...own, ...extra], rand);
  if (pointed.includes("\u05BC") && plain(pointed).length === 1) tiles.push("\u05BC");
  return tiles;
}

/**
 * Introduce two words, then ask them in the other order, so the position on screen does not give the
 * answer away. A single word left over joins the last group.
 */
function interleave(list: LessonChallenge[]): LessonChallenge[] {
  const intros = list.filter((item) => item.kind === "newWord");
  const askFor = new Map<string, LessonChallenge>();
  for (const item of list) {
    if (item.kind === "multipleChoice" && /:mc:\d+$/.test(item.id) && item.lexemeId) askFor.set(item.lexemeId, item);
  }
  const moved = new Set<string>(intros.map((item) => item.id));
  const head: LessonChallenge[] = [];
  let at = 0;
  while (at < intros.length) {
    const left = intros.length - at;
    const size = left === 3 ? 3 : Math.min(2, left);
    const group = intros.slice(at, at + size);
    head.push(...group);
    const asks = group.map((item) => askFor.get(item.lexemeId || "")).filter((item): item is LessonChallenge => Boolean(item));
    const turned = [...asks.slice(1), ...asks.slice(0, 1)];
    for (const ask of turned) moved.add(ask.id);
    head.push(...turned);
    at += size;
  }
  return [...head, ...list.filter((item) => !moved.has(item.id))];
}

/** Old words first. They take the place of repeated filler, so a lesson keeps its length. */
function withReview(slug: string, script: LessonChallenge[], words: Vocab[], old: Vocab[], pool: Vocab[]): LessonChallenge[] {
  const rand = rng(`review:${slug}`);
  const asked: LessonChallenge[] = [];
  for (const row of old.filter(isContentWord)) {
    if (asked.length === REVIEW_MAX) break;
    const he = rowHe(row);
    // A single letter is not a word to recall, and the wrong answers must not be words this lesson has not shown yet.
    if (plain(he).length < 2 || words.some((word) => sameHe(rowHe(word), he)) || asked.some((item) => sameHe(item.lexemeId || "", he))) continue;
    // Single letters are never offered as a word's meaning.
    const isWord = (other: Vocab) => plain(rowHe(other)).length > 1;
    const seen = old.filter((other) => isContentWord(other) && isWord(other));
    const others = pool.filter((other) => isWord(other) && !words.some((word) => sameHe(rowHe(word), rowHe(other))));
    // A word already recalled a few times is asked the harder way round: from the meaning to the Hebrew.
    const build = row.produce ? hebrewChoices : meaningChoices;
    // At the start of a level there may be too few met words; this lesson's words then fill in.
    const choices = build(row, seen, others, rand) || build(row, seen, [...others, ...words.filter(isWord)], rand);
    if (!choices) continue;
    asked.push({
      id: `v2:${slug}:review:${asked.length + 1}`,
      kind: "multipleChoice",
      graded: true,
      review: true,
      ...(row.produce
        ? { direction: "hebrew" as const, prompt: sayPrompt(row) }
        : { direction: "gloss" as const, prompt: PROMPT.mean, hebrewClean: he, hebrewNikud: rowPointed(row) }),
      lexemeId: he,
      choices,
      accepted: ["right"],
    });
  }
  const out = [...asked, ...script];
  for (let i = out.length - 1, spare = asked.length; i >= 0 && spare > 0 && out.length > ENGINE_MIN; i--) {
    if (!out[i].id.includes(":again:")) continue;
    out.splice(i, 1);
    spare -= 1;
  }
  return out.slice(0, ENGINE_MAX);
}

/** Every Hebrew string a learner can see in a challenge. */
function shownHebrew(c: LessonChallenge): string[] {
  const out: unknown[] = [c.hebrewClean, c.hebrewNikud, c.example?.he, c.shoresh, c.slang?.he, c.cloze?.before, c.cloze?.after, c.reveal?.he, ...(c.bank || []), ...(c.solution || []), ...(c.left || []), ...(c.right || []), ...(c.choices || []).map((x) => x.he), ...(c.lines || []).map((x) => x.he)];
  return out.filter((v): v is string => typeof v === "string");
}

function textAllowed(text: unknown, ok: (token: string) => boolean): boolean {
  return hebrewTokens(text).every(ok);
}

function sceneStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(sceneStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(sceneStrings);
  return [];
}

function exerciseAllowed(ex: Record<string, unknown>, ok: (token: string) => boolean): boolean {
  const strings: unknown[] = [];
  for (const key of ["accepted", "tokens"]) if (Array.isArray(ex[key])) strings.push(...(ex[key] as unknown[]));
  for (const choice of (Array.isArray(ex.choices) ? ex.choices : []) as Array<Record<string, unknown>>) strings.push(choice?.he);
  for (const line of (Array.isArray(ex.context) ? ex.context : []) as Array<Record<string, unknown>>) strings.push(line?.he);
  if (ex.pairs && typeof ex.pairs === "object") strings.push(...Object.keys(ex.pairs as object));
  return strings.every((text) => textAllowed(text, ok));
}

/** Take foreign words out of the optional parts of a challenge, and report whether the rest is clean. */
function cleanChallenge(c: LessonChallenge, ok: (token: string) => boolean): LessonChallenge | null {
  if (c.review) return c;
  const copy: LessonChallenge = { ...c };
  if (copy.example && !textAllowed(copy.example.he, ok)) copy.example = null;
  if (copy.shoreshFamily) copy.shoreshFamily = copy.shoreshFamily.filter((item) => textAllowed(item.he, ok));
  if (copy.related) copy.related = copy.related.filter((item) => textAllowed(item.he, ok));
  if (copy.slang && !textAllowed(copy.slang.he, ok)) copy.slang = null;
  return shownHebrew(copy).every((text) => textAllowed(text, ok)) ? copy : null;
}

/** The lesson's words, without the example sentences that use a word the learner has not met. */
function knownExamples(vocab: Vocab[], ok?: (token: string) => boolean): Vocab[] {
  if (!ok) return vocab;
  return vocab.map((row) => (row.example_he && !textAllowed(row.example_he, ok) ? { ...row, example_he: null, example_translit: null } : row));
}

/**
 * 14–20 challenges, or null when the lesson does not contain enough verified material.
 * Callers then keep the existing player.
 */
export function buildLessonScript(lesson: EngineLesson, ctx: EngineContext = {}): LessonChallenge[] | null {
  const rand = rng(lesson.slug);
  const ok = ctx.allowed;
  // Only words the learner may see: other words' examples, wrong answers, chips and exercises are left out.
  const vocab = knownExamples(lesson.vocabulary || [], ok);
  if (ok) {
    // Kept apart: `ctx` is replaced below, so a call through it would reach the new function, that is, itself.
    const related = ctx.related;
    ctx = {
      ...ctx,
      family: ctx.family && Object.fromEntries(Object.entries(ctx.family).map(([root, list]) => [root, list.filter((item) => textAllowed(item.he, ok))])),
      related: related && ((row: Vocab) => related(row).filter((item) => textAllowed(item.he, ok))),
      slang: ctx.slang?.filter((item) => textAllowed(item.he, ok)),
    };
  }
  const words = vocab.filter(isContentWord);
  const pool = (ctx.pool || []).filter(isContentWord).filter((row) => !ok || textAllowed(rowHe(row), ok));
  const out: LessonChallenge[] = [];
  const late = LATE_LEVELS.has(lesson.level || "");
  // A lesson of single letters is about their shapes and names: the name is never typed back.
  const letters = words.length > 0 && words.every((row) => plain(rowHe(row)).length === 1);
  words.slice(0, late ? 4 : 5).forEach((row, i) => {
    const intro = newWord(lesson.slug, i + 1, row, ctx);
    out.push(letters ? { ...intro, prompt: PROMPT.newLetter } : intro);
  });
  words.slice(0, late ? 3 : 5).forEach((row, i) => {
    const choices = meaningChoices(row, words, pool, rand);
    if (!choices) return;
    out.push({
      id: `v2:${lesson.slug}:mc:${i + 1}`,
      kind: "multipleChoice",
      graded: true,
      direction: "gloss",
      prompt: letters ? PROMPT.letterName : PROMPT.mean,
      lexemeId: rowHe(row),
      hebrewClean: rowHe(row),
      hebrewNikud: rowPointed(row),
      choices,
      accepted: ["right"],
      shoresh: row.root ? String(row.root) : null,
      shoreshFamily: familyFor(row, ctx),
    });
  });
  if (late) {
    for (const row of words) {
      const formed = feminineChoice(lesson.slug, row, words, rand);
      if (formed) out.push(formed);
    }
  }
  const withAudio = words.find((row) => row.audio && ctx.audioOk?.(String(row.audio)));
  if (withAudio) {
    const heard = listeningFor(lesson.slug, withAudio, words, pool, rand, String(withAudio.audio));
    if (heard) out.push(heard);
  }
  if (words.length >= 4) {
    const pair = words.slice(0, 4);
    const ids = pair.map(rowPointed);
    const pairs = Object.fromEntries(ids.map((id) => [id, id]));
    const labels = Object.fromEntries(pair.map((row) => [rowPointed(row), gloss(row)]));
    out.push({
      id: `v2:${lesson.slug}:match:1`,
      kind: "matchPairs",
      graded: true,
      prompt: PROMPT.match,
      left: shuffle(ids, rand),
      right: shuffle([...ids], rand),
      labels,
      pairs,
    });
  }
  const example = words.find((row) => row.example_he && tokensOf(String(row.example_he)));
  if (example) {
    const bank = wordBankFromExample(lesson.slug, example, words, rand);
    if (bank) out.push(bank);
  }
  const dialogueLines = vocab
    .filter((row) => row.kind === "line" && row.lemma)
    .slice(0, 3)
    .map((row) => ({ he: String(row.pointed || row.lemma) }));
  const fromContext = (lesson.exercises || []).find((ex) => Array.isArray(ex.context) && (ex.context as unknown[]).length >= 2);
  const lines = dialogueLines.length >= 2
    ? dialogueLines
    : ((fromContext?.context as Array<{ speaker?: string; he: string }> | undefined) || []).slice(0, 3);
  const cloze = clozeFromLines(lesson.slug, lines, words, rand);
  if (cloze) out.push(cloze);
  words.slice(0, letters ? 0 : 3).forEach((row, i) => {
    const accepted = [rowHe(row), rowPointed(row)].filter((value, index, all) => value && all.indexOf(value) === index);
    out.push({
      id: `v2:${lesson.slug}:type:${i + 1}`,
      kind: "freeInput",
      graded: true,
      prompt: typePrompt(row),
      hebrewClean: rowHe(row),
      hebrewNikud: rowPointed(row),
      transliteration: row.translit || null,
      translation: gloss(row),
      accepted,
    });
  });
  for (const ex of lesson.exercises || []) {
    if (ok && !exerciseAllowed(ex, ok)) continue;
    if (ex.type === "speak" || ex.type === "listen_mc" || ex.type === "listen_type" || ex.requires_audio || ex.type === "trace") continue;
    if (letters && ex.type === "type_he") continue;
    const built = fromExercise(lesson.slug, ex, rand);
    if (built) out.push(built);
  }
  const clean = ok ? out.flatMap((item) => cleanChallenge(item, ok) || []) : out;
  const sized = fit(lesson.slug, clean);
  if (sized.length < ENGINE_MIN) return null;
  const fitted = limitRepeats(withReview(lesson.slug, interleave(sized), words, ctx.review || [], pool));
  const soft = SOFT_LEVELS.has(lesson.level || "");
  if (soft) {
    for (let i = 0; i < fitted.length; i++) {
      const item = fitted[i];
      if (item.kind !== "freeInput") continue;
      fitted[i] = { ...item, tiles: letterTiles(item.id, item.accepted?.[0] || item.hebrewClean || "", item.hebrewNikud || "") };
    }
  }
  // A picture only where it shows the lesson's own theme, and not before the learner can write sentences.
  const themed = lesson.kind === "exam" || soft ? null : sceneForTheme(lesson.theme);
  // A picture whose sample answer or keywords use words the learner has not met is left out.
  const scene = themed && ok && !sceneStrings(themed).every((text) => textAllowed(text, ok)) ? null : themed;
  if (scene) {
    if (fitted.length >= ENGINE_MAX) fitted.pop(); // stay inside 14–20
    fitted.push({
      id: `${lesson.slug}:describe`,
      kind: "describe_picture",
      graded: false,
      prompt: { he: scene.promptHe, ...scene.prompts },
      describe: scene,
    });
  }
  // The picture stays the last step. A full lesson gets the phrase too: it is one step longer, no question is dropped.
  if (ctx.pronounce && lesson.kind !== "exam") fitted.splice(scene ? fitted.length - 1 : fitted.length, 0, ctx.pronounce);
  return fitted;
}

/** Strip answer keys before a challenge is sent to the device. */
export function publicChallenge(challenge: LessonChallenge): LessonChallenge {
  const copy: LessonChallenge = { ...challenge };
  delete copy.accepted;
  delete copy.solution;
  if (copy.kind !== "matchPairs") delete copy.pairs;
  return copy;
}

/** Gloss shown on the right-hand tile. Russian never falls back to English. */
export function matchLabel(labels: Record<string, string> | undefined, lang: string): string {
  if (!labels) return "";
  if (lang === "ru") return labels.ru || "";
  return labels[lang] || labels.en || "";
}

/**
 * Tap one tile from each column, in either order.
 * A correct pair locks. A wrong pair leaves the board unchanged so the UI can flash it.
 */
export function applyMatchTap(
  answer: Record<string, string>,
  locked: Record<string, string>,
  a: string,
  b: string,
): { locked: Record<string, string>; correct: boolean; done: boolean } {
  const key = answer[a] === b ? a : answer[b] === a ? b : "";
  const doneNow = () => Object.keys(answer).length > 0 && Object.keys(answer).every((id) => locked[id] === answer[id]);
  if (!key || locked[key]) return { locked, correct: false, done: doneNow() };
  const next = { ...locked, [key]: answer[key] };
  const done = Object.keys(answer).every((id) => next[id] === answer[id]);
  return { locked: next, correct: true, done };
}

export type MatchSide = "left" | "right";

/** What the learner has selected on a match board. A solved board ignores every later tap. */
export type MatchBoard = {
  locked: Record<string, string>;
  pick: { side: MatchSide; id: string } | null;
  flash: string[];
  solved: boolean;
};

export function freshMatchBoard(): MatchBoard {
  return { locked: {}, pick: null, flash: [], solved: false };
}

function tileTaken(locked: Record<string, string>, id: string): boolean {
  return locked[id] != null || Object.values(locked).includes(id);
}

/**
 * One tile press, the same rules the match grid uses.
 * The first tile on a side only selects. The second tile, from the other side, locks a pair or flashes a miss.
 * Returns the same board when the press cannot change anything, so a finished exercise cannot swallow the next one by accident: the player has to start from freshMatchBoard.
 */
export function tapMatchTile(board: MatchBoard, answer: Record<string, string>, side: MatchSide, id: string): MatchBoard {
  if (board.solved || tileTaken(board.locked, id)) return board;
  if (!board.pick || board.pick.side === side) return { ...board, pick: { side, id }, flash: [] };
  const result = applyMatchTap(answer, board.locked, board.pick.id, id);
  if (!result.correct) return { ...board, pick: null, flash: [board.pick.id, id] };
  return { locked: result.locked, pick: null, flash: [], solved: result.done };
}

export function expectedText(challenge: LessonChallenge, lang: string): string | null {
  if (challenge.kind === "wordBank") return (challenge.solution || []).join(" ");
  if (challenge.kind === "freeInput") return challenge.hebrewNikud || challenge.hebrewClean || null;
  if (challenge.kind === "matchPairs") return null;
  const right = challenge.choices?.find((choice) => (challenge.accepted || []).includes(choice.id));
  if (lang === "ru") return right?.he || right?.label?.ru || null;
  return right?.he || right?.label?.[lang] || right?.label?.en || null;
}

export function gradeChallenge(
  challenge: LessonChallenge,
  payload: { value?: unknown; pairs?: Record<string, string>; answer_mode?: "he" | "latin" },
): GradeResult {
  if (challenge.kind === "newWord" || challenge.kind === "pronounce") {
    return { result: "correct", score: 1, rule_ids: ["seen"], diff: [], normalized_answer: "", hint_level_applied: 0 };
  }
  if (challenge.kind === "wordBank") {
    return gradeExercise(
      { type: "order_rtl", accepted: challenge.solution || [], mode: "relaxed" },
      { value: payload.value },
      "en",
    );
  }
  if (challenge.kind === "matchPairs") {
    return gradeExercise({ type: "match_tap", pairs: challenge.pairs || {}, mode: "relaxed" }, { pairs: payload.pairs }, "en");
  }
  if (challenge.kind === "freeInput") {
    return gradeExercise(
      {
        type: "type_he",
        accepted: challenge.accepted || [],
        accepted_translit: challenge.transliteration ? [challenge.transliteration] : [],
        mode: "relaxed",
      },
      payload,
      "en",
    );
  }
  return gradeExercise(
    { type: "mc", accepted: challenge.accepted || [], mode: "relaxed" },
    { value: payload.value },
    "en",
  );
}

/** Enough words for a full exam: choices, typing, a match board and sentences. */
const EXAM_WORDS = 24;

/**
 * 15–25 graded questions drawn only from `lesson.vocabulary`.
 * Choice, typing, one match board, and sentence banks when the lesson already has an example.
 * No listening and no Hebrew that is not on those rows.
 */
export function buildExamScript(lesson: EngineLesson): LessonChallenge[] | null {
  const rand = rng(lesson.slug || "exam");
  const seen = new Set<string>();
  const words: Vocab[] = [];
  for (const row of lesson.vocabulary || []) {
    if (!isContentWord(row) || !row.en || !row.ru) continue;
    const key = plain(rowHe(row));
    if (!key || seen.has(key)) continue;
    seen.add(key);
    words.push(row);
  }
  if (words.length < 12) return null;
  // Ask dictionary forms; a past or future form is used only when there are too few of those.
  const isForm = (row: Vocab) => row.tense === "past" || row.tense === "future";
  const basic = words.filter((row) => !isForm(row));
  const asked = [...basic, ...words.filter(isForm).slice(0, Math.max(0, EXAM_WORDS - basic.length))];
  const pool = shuffle(asked, rand);
  const out: LessonChallenge[] = [];
  const used = new Set<string>();
  const take = (row: Vocab) => {
    const key = plain(rowHe(row));
    if (used.has(key)) return false;
    used.add(key);
    return true;
  };
  let choiceN = 0;
  for (const row of pool) {
    if (choiceN >= 8) break;
    if (!take(row)) continue;
    const choices = meaningChoices(row, asked, [], rand);
    if (!choices) {
      used.delete(plain(rowHe(row)));
      continue;
    }
    choiceN += 1;
    out.push({
      id: `v2:${lesson.slug}:mc:${choiceN}`,
      kind: "multipleChoice",
      graded: true,
      direction: "gloss",
      prompt: PROMPT.mean,
      lexemeId: rowHe(row),
      hebrewClean: rowHe(row),
      hebrewNikud: rowPointed(row),
      choices,
      accepted: ["right"],
    });
  }
  let typeN = 0;
  for (const row of pool) {
    if (typeN >= 7) break;
    if (!take(row)) continue;
    const accepted = [rowHe(row), rowPointed(row)].filter((value, index, all) => value && all.indexOf(value) === index);
    typeN += 1;
    out.push({
      id: `v2:${lesson.slug}:type:${typeN}`,
      kind: "freeInput",
      graded: true,
      prompt: typePrompt(row),
      lexemeId: rowHe(row),
      hebrewClean: rowHe(row),
      hebrewNikud: rowPointed(row),
      transliteration: row.translit || null,
      translation: gloss(row),
      accepted,
    });
  }
  const matchRows: Vocab[] = [];
  const glosses = new Set<string>();
  for (const row of pool) {
    if (matchRows.length >= 4) break;
    const en = String(row.en || "");
    if (!en || glosses.has(en) || used.has(plain(rowHe(row)))) continue;
    glosses.add(en);
    used.add(plain(rowHe(row)));
    matchRows.push(row);
  }
  if (matchRows.length === 4) {
    const ids = matchRows.map(rowPointed);
    out.push({
      id: `v2:${lesson.slug}:match:1`,
      kind: "matchPairs",
      graded: true,
      prompt: PROMPT.match,
      left: shuffle(ids, rand),
      right: shuffle([...ids], rand),
      labels: Object.fromEntries(matchRows.map((row) => [rowPointed(row), gloss(row)])),
      pairs: Object.fromEntries(ids.map((id) => [id, id])),
    });
  }
  let bankN = 0;
  for (const row of pool) {
    if (bankN >= 4) break;
    if (!row.example_he || !row.example_en || !row.example_ru) continue;
    const bank = wordBankFromExample(lesson.slug || "exam", row, words, rand);
    if (!bank) continue;
    bankN += 1;
    bank.id = `v2:${lesson.slug}:bank:${bankN}`;
    out.push(bank);
  }
  let extra = 0;
  for (const row of pool) {
    if (out.length >= 20) break;
    if (!take(row)) continue;
    const choices = meaningChoices(row, asked, [], rand);
    if (!choices) {
      used.delete(plain(rowHe(row)));
      continue;
    }
    extra += 1;
    out.push({
      id: `v2:${lesson.slug}:mc:x${extra}`,
      kind: "multipleChoice",
      graded: true,
      direction: "gloss",
      prompt: PROMPT.mean,
      lexemeId: rowHe(row),
      hebrewClean: rowHe(row),
      hebrewNikud: rowPointed(row),
      choices,
      accepted: ["right"],
    });
  }
  if (out.length < 15) return null;
  return shuffle(out, rand).slice(0, 25);
}

export function startEngine(ids: string[]): EngineState {
  return {
    phase: "answering",
    queue: [...ids],
    cursor: 0,
    first: {},
    solved: {},
    combo: 0,
    xp: 0,
    lastBonus: 0,
    lastCorrect: false,
    requeued: false,
  };
}

/** Consecutive-correct bonus. First-try correct is worth 10 XP; a cleared retry is worth 0. */
export function scoreAnswer(prev: { combo: number; xp: number }, correct: boolean, firstTry: boolean): { combo: number; xp: number; bonus: number } {
  if (!correct) return { combo: 0, xp: prev.xp, bonus: 0 };
  const combo = prev.combo + 1;
  const bonus = combo === 3 ? 5 : combo === 5 ? 10 : combo === 10 ? 15 : 0;
  return { combo, xp: prev.xp + (firstTry ? 10 : 0) + bonus, bonus };
}

export function stepEngine(
  state: EngineState,
  event: { type: "check"; correct: boolean } | { type: "show" } | { type: "continue" },
  challenges: LessonChallenge[],
  options?: { exam?: boolean },
): EngineState {
  const current = state.queue[state.cursor];
  if (!current || state.phase === "completed") return state;
  if (event.type === "check") {
    if (state.phase !== "answering") return state;
    const spec = challenges.find((item) => item.id === current);
    const graded = Boolean(spec?.graded);
    const correct = graded ? event.correct : true;
    const firstTry = state.first[current] == null;
    const first = graded && firstTry ? { ...state.first, [current]: correct ? "correct" : "incorrect" } : state.first;
    const scored = graded ? scoreAnswer(state, correct, firstTry && correct) : { combo: state.combo, xp: state.xp, bonus: 0 };
    return {
      ...state,
      phase: "checking",
      first: first as EngineState["first"],
      combo: scored.combo,
      xp: scored.xp,
      lastBonus: scored.bonus,
      lastCorrect: correct,
      requeued: false,
    };
  }
  if (event.type === "show") {
    if (state.phase !== "checking") return state;
    return { ...state, phase: "feedbackShown" };
  }
  if (state.phase !== "feedbackShown") return state;
  if (options?.exam) {
    const misses = Object.values(state.first).filter((value) => value === "incorrect").length;
    const total = challenges.filter((item) => item.graded).length;
    const cursor = state.cursor + 1;
    const solved = state.lastCorrect ? { ...state.solved, [current]: true as const } : state.solved;
    if (examBudget(total) < misses || cursor >= state.queue.length) {
      return { ...state, phase: "completed", solved, cursor, requeued: false, lastBonus: 0 };
    }
    return { ...state, phase: "answering", solved, cursor, requeued: false, lastBonus: 0 };
  }
  if (!state.lastCorrect) {
    const queue = [...state.queue.slice(0, state.cursor), ...state.queue.slice(state.cursor + 1), current];
    const cursor = Math.min(state.cursor, Math.max(0, queue.length - 1));
    return { ...state, phase: "answering", queue, cursor, requeued: true, lastBonus: 0 };
  }
  const solved = { ...state.solved, [current]: true as const };
  const cursor = state.cursor + 1;
  const graded = challenges.filter((item) => item.graded);
  const allSolved = graded.every((item) => solved[item.id]);
  if (cursor >= state.queue.length && allSolved) {
    return { ...state, phase: "completed", solved, cursor, requeued: false, lastBonus: 0 };
  }
  return { ...state, phase: "answering", solved, cursor, requeued: false, lastBonus: 0 };
}

export function engineAccuracy(state: EngineState, challenges: LessonChallenge[]): number {
  const graded = challenges.filter((item) => item.graded);
  if (!graded.length) return 1;
  const right = graded.filter((item) => state.first[item.id] === "correct").length;
  return right / graded.length;
}

export function engineProgress(state: EngineState, challenges: LessonChallenge[]): number {
  const graded = challenges.filter((item) => item.graded);
  if (!graded.length) return 1;
  return graded.filter((item) => state.solved[item.id]).length / graded.length;
}

/** Hide niqqud once FSRS stability says the word is sticking. Long-press still reveals it. */
export function nikudFaded(stability: number | undefined): boolean {
  return (stability ?? 0) >= 4;
}

/** Every Hebrew string on a challenge must already exist on the lesson, its exercises, or the verified pool. */
export function hebrewOutsideSources(challenges: LessonChallenge[], lesson: EngineLesson, pool: Vocab[] = []): string[] {
  const allowed = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== "string" || !value.trim()) return;
    allowed.add(value);
    allowed.add(plain(value));
    for (const piece of value.split(/\s+/)) {
      const bare = piece.replace(EDGE, "");
      if (bare) {
        allowed.add(bare);
        allowed.add(plain(bare));
      }
    }
  };
  for (const row of [...(lesson.vocabulary || []), ...pool]) {
    add(row.lemma);
    add(row.pointed);
    add(row.unpointed);
    add(row.example_he);
    add(row.feminine);
    if (row.example_he) tokensOf(String(row.example_he))?.forEach(add);
    add(row.root);
  }
  for (const ex of lesson.exercises || []) {
    if (Array.isArray(ex.accepted)) ex.accepted.forEach(add);
    if (Array.isArray(ex.tokens)) ex.tokens.forEach(add);
    if (Array.isArray(ex.choices)) {
      for (const choice of ex.choices as Array<Record<string, string>>) add(choice.he);
    }
    if (Array.isArray(ex.context)) {
      for (const line of ex.context as Array<{ he?: string }>) {
        add(line.he);
        if (line.he) line.he.split(/\s+/).forEach(add);
      }
    }
    const pairs = ex.pairs as Record<string, string> | undefined;
    if (pairs) Object.keys(pairs).forEach(add);
  }
  const found: string[] = [];
  const check = (value: unknown) => {
    if (typeof value !== "string" || !/[\u0590-\u05FF]/.test(value)) return;
    const pieces = value.split(/\s+/).filter(Boolean);
    for (const piece of pieces) {
      const bare = piece.replace(EDGE, "");
      if (!bare || !/[\u0590-\u05FF]/.test(bare)) continue;
      if (!allowed.has(bare) && !allowed.has(plain(bare))) found.push(bare);
    }
  };
  for (const challenge of challenges) {
    check(challenge.hebrewClean);
    check(challenge.hebrewNikud);
    check(challenge.example?.he);
    check(challenge.shoresh);
    challenge.bank?.forEach(check);
    challenge.solution?.forEach(check);
    challenge.left?.forEach(check);
    challenge.right?.forEach(check);
    challenge.choices?.forEach((choice) => check(choice.he));
    challenge.lines?.forEach((line) => check(line.he));
    check(challenge.cloze?.before);
    check(challenge.cloze?.after);
    check(challenge.slang?.he);
    check(challenge.slang?.nikud);
    challenge.shoreshFamily?.forEach((item) => check(item.he));
  }
  return found;
}

const HEBREW_LETTER = /[\u0590-\u05FF]/;

function samePrompt(prompt: Record<string, string>, generic: Record<string, string>): boolean {
  return (prompt.en || "") === generic.en;
}

/** Text inside the first «...» pair, used to see that a typing prompt names its gloss. */
function quotedGloss(text: string): string {
  const match = text.match(/«([^»]+)»/);
  return match?.[1]?.trim() || "";
}

/**
 * A typing prompt names its target when it includes the gloss, a «...» quote,
 * or a word after the instruction. A bare "Наберите на иврите" does not.
 */
function namesTarget(prompt: string | undefined, translation: string | undefined): boolean {
  const text = (prompt || "").trim();
  if (!text) return false;
  const gloss = (translation || "").trim();
  if (gloss) return text.includes(gloss);
  if (quotedGloss(text)) return true;
  const rest = text
    .replace(/^(?:write in hebrew|type in hebrew|type|напишите на иврите|наберите на иврите|наберите|напишіть івритом|escribe en hebreo|écrivez en hébreu|כתבו בעברית|הקלידו)\s*[:：]?\s*/i, "")
    .trim();
  return rest.length > 0;
}

/** Problems that make a challenge unanswerable. Empty means the item can be shown. */
export function challengeIssues(challenge: LessonChallenge): string[] {
  const issues: string[] = [];
  const choices = challenge.choices || [];
  const ids = choices.map((choice) => choice.id);
  if (new Set(ids).size !== ids.length) issues.push("duplicate choice id");
  if (challenge.kind === "multipleChoice" || challenge.kind === "listening" || challenge.kind === "clozeDialogue") {
    const accepted = challenge.accepted || [];
    if (!accepted.length || accepted.some((id) => !ids.includes(id))) issues.push("correct choice missing");
    if (choices.length < 2) issues.push("too few choices");
  }
  if (!challenge.prompt?.en?.trim() && !challenge.prompt?.ru?.trim()) issues.push("missing prompt");
  if (challenge.kind === "multipleChoice" && samePrompt(challenge.prompt, PROMPT.mean)) {
    if (!challenge.hebrewClean || !HEBREW_LETTER.test(challenge.hebrewClean)) issues.push("missing Hebrew word");
    if (choices.some((choice) => choice.he)) issues.push("options are Hebrew");
    const labels = choices.map((choice) => choice.label?.en || "");
    if (labels.some((label) => !label.trim())) issues.push("option has no gloss");
    if (choices.some((choice) => !choice.label?.ru?.trim())) issues.push("option has no Russian gloss");
    if (new Set(labels).size !== labels.length) issues.push("duplicate gloss");
  }
  if (challenge.kind === "multipleChoice" && (challenge.direction === "hebrew" || choices.every((choice) => choice.he))) {
    const forms = choices.map((choice) => choice.he || "");
    if (forms.some((form) => !HEBREW_LETTER.test(form))) issues.push("option is not Hebrew");
    if (new Set(forms).size !== forms.length) issues.push("duplicate Hebrew option");
  }
  if (challenge.kind === "listening") {
    if (!challenge.audioUrl) issues.push("listening without a recording");
    if (choices.some((choice) => choice.he) || choices.some((choice) => !choice.label?.en)) issues.push("listening options are not glosses");
  }
  if (challenge.kind === "newWord") {
    if (!challenge.hebrewClean || !challenge.translation?.en) issues.push("new word is missing its gloss");
    if (!challenge.translation?.ru?.trim()) issues.push("new word is missing its Russian gloss");
  }
  if (challenge.kind === "pronounce") {
    if (!challenge.hebrewClean || !HEBREW_LETTER.test(challenge.hebrewClean)) issues.push("nothing to say");
    if (!challenge.translation?.en || !challenge.translation?.ru) issues.push("phrase has no translation");
  }
  if (challenge.kind === "wordBank") {
    const solution = challenge.solution || [];
    const bank = challenge.bank || [];
    if (solution.length < 3) issues.push("sentence is too short");
    const counts = new Map<string, number>();
    for (const token of bank) counts.set(token, (counts.get(token) || 0) + 1);
    for (const token of solution) {
      const left = counts.get(token) || 0;
      if (!left) issues.push("sentence token missing from the bank");
      else counts.set(token, left - 1);
    }
    if (samePrompt(challenge.prompt, PROMPT.bank)) issues.push("sentence has no translation");
  }
  if (challenge.kind === "matchPairs") {
    const left = challenge.left || [];
    const right = challenge.right || [];
    const labels = challenge.labels || {};
    if (left.length < 3 || left.length !== right.length) issues.push("pairs are uneven");
    if (left.some((item) => !HEBREW_LETTER.test(item))) issues.push("pair side is not Hebrew");
    if (right.some((id) => {
      const glossText = labels[id]?.en || "";
      return !glossText.trim() || HEBREW_LETTER.test(glossText);
    })) issues.push("pair gloss is Hebrew");
    if (right.some((id) => !labels[id]?.ru?.trim() || HEBREW_LETTER.test(labels[id]?.ru || ""))) issues.push("pair gloss is missing in Russian");
    if (!challenge.pairs || Object.keys(challenge.pairs).length !== left.length) issues.push("pairs are missing");
  }
  if (challenge.kind === "clozeDialogue") {
    const correct = choices.find((choice) => (challenge.accepted || []).includes(choice.id));
    if (!correct?.he) issues.push("cloze answer is missing");
    else if (challenge.cloze && !challenge.cloze.line.includes(correct.he) && !plain(challenge.cloze.line).includes(plain(correct.he))) issues.push("cloze line does not contain the answer");
  }
  if (challenge.kind === "freeInput") {
    if (!(challenge.accepted || []).some((form) => HEBREW_LETTER.test(form))) issues.push("nothing to type");
    if (!namesTarget(challenge.prompt?.ru, challenge.translation?.ru)) issues.push("typing prompt has no Russian gloss");
    if (!namesTarget(challenge.prompt?.en, challenge.translation?.en)) issues.push("typing prompt does not name the word");
  }
  return issues;
}
