import { acceptedFor, acceptedTranslitFor, gradeExercise, gradePlacement, type AnswerMode } from "@biti/grading";
import { translitOf, translitVariants } from "./translit";
import published from "@/content/published.json";
import curriculumData from "@/content/curriculum.json";
import sourcedLessons from "@/content/sourced-lessons.json";
import topicLessons from "@/content/topic-lessons.json";
import spellingVariants from "@/content/spelling-variants.json";
import verbsData from "@/content/verbs.json";
import alphabetData from "@/content/alphabet.json";
import { addDailyXp, addDays, dailyXp, dueCards, expectedAnswer, offlineAlphabet, type AlphabetData, offlinePractice, scheduleCard, today, type SrsCard } from "./offline-content";
import type { Exercise, Lesson, PathNode, PathStage, User } from "./api";
import { mergeCatalog, type Catalog, type CatalogLesson, type Curriculum } from "./curriculum";
import { applyLessonMigration } from "./lesson-migration";
import lessonMigration from "@/content/lesson-migration.json";
import { GATE_PASS, makePath, type PathCatalog } from "./path-core";
import { makeSpokenPlan } from "./spoken-plan";
import { t, type UiLang } from "./i18n";
import { courseLevelId } from "./level-choice";
import { keptSession } from "./session-keep";
import { newId, loadSession, peekSession, saveSession, type LocalAttempt, type LocalSession } from "./session";
import { applyUiLanguage } from "./ui-language";
import { ratingFor } from "./fsrs";
import { lessonOutcomes, pickReview, reviewMode } from "./review-plan";
import { assignTopics, buildGuide, familyIndex, type Guide, type GuideLesson, type Paradigm } from "./explain";
import { crossedWordMilestone } from "./word-milestones";
import { recordStudyHour, usualStudyHour } from "./reminders-core";
import { flag } from "./flags";
import { makeWordGate } from "./lesson-words";
import { REVIEW_MAX, letterTiles, phrasesFrom,
  buildExamScript,
  buildLessonScript,
  expectedText,
  gradeChallenge,
  publicChallenge,
  scoreAnswer,
  type LessonChallenge,
  type RelatedWord,
  type SlangEntry,
  type Vocab,
} from "./lesson-engine";
import { examBudget, examBySlug, examCooling, recordExam, seedExamWords, waivedSlugs } from "./section-exam";
import { addGain } from "./xp-queue";
import { replayXpShare, scaleXp } from "./replay-xp";
import indexData from "@/content/audio/index.json";
import { BUNDLED_AUDIO } from "./audio-bundle";
import { findAudio, isBundledRecording, sha256Matches, type AudioIndex } from "./audio-core";
import { lessonNeedsPlus } from "./entitlements";
import {
  adaptiveHint,
  addDailyLesson,
  addPatterns,
  cardableRows,
  cardMatchesPattern,
  classifyTyped,
  currentStreak,
  dailyLessons,
  gainHeart,
  loseHeart,
  MAX_HEARTS,
  nextHeartIn,
  patternFromRules,
  pushHistory,
  regenHearts,
  stageOverrides,
  storedStreak,
  touchStreak,
  weakPatterns,
  wordCardId,
  type ErrorPattern,
} from "./progress-core";

type Placement = { items: unknown[]; accepted: Record<string, string[]>; levels: Record<string, string>; passRatio: number; maxLevel: string };
const merged = mergeCatalog(published as unknown as Catalog & { placement: Placement }, curriculumData as unknown as Curriculum, { lessons: [...(sourcedLessons.lessons as unknown as Catalog["lessons"]), ...(topicLessons.lessons as unknown as Catalog["lessons"])] });
const catalog = merged.catalog;
const core = makePath(catalog as unknown as PathCatalog);
const { passMark, passed: isPassed, isGate, unlocked, stageOpen } = core;
export const buildPath = core.buildPath;
export const applyPlacement = core.applyPlacement;

function rememberPlacement(session: LocalSession, level: string) {
  const placed = applyPlacement(session, level);
  const migrated = applyLessonMigration(session.done, lessonMigration as Record<string, string[]>);
  if (migrated.changed) session.done = migrated.done;
  return placed;
}

function sourceLang(courseId?: string): string {
  const map: Record<string, string> = { "he-ru": "ru", "he-uk": "uk", "he-en": "en", "he-es": "es", "he-fr": "fr" };
  return map[courseId || "he-en"] || "en";
}

function lessonBySlug(slug: string): CatalogLesson | undefined {
  const found = merged.lesson(slug);
  if (found) return found;
  const exam = examBySlug(catalog.lessons, slug);
  if (!exam) return undefined;
  const level = catalog.levels.find((row) => row.id === exam.level);
  return {
    slug: exam.slug,
    track: "vocabulary",
    level: exam.level,
    cefr: level?.cefr || "A1",
    kind: "exam",
    prerequisites: [],
    title: exam.title,
    objective: exam.title,
    explanation: exam.title,
    vocabulary: exam.vocabulary as CatalogLesson["vocabulary"],
    exercises: [],
    threshold: GATE_PASS,
  };
}

const audioIndex = indexData as unknown as AudioIndex;

function recordingFor(he: string): string | null {
  const hit = findAudio(audioIndex, he);
  if (!hit || !isBundledRecording(hit.pack, hit.ref)) return null;
  const clip = BUNDLED_AUDIO[hit.ref.file];
  if (!clip || !sha256Matches(clip.sha256, hit.ref.sha256)) return null;
  return hit.ref.file;
}

/** Meaning keys of an English gloss: "to require, oblige (someone)" -> ["require", "oblige"]. */
function senseKeys(en: string | null | undefined): string[] {
  return String(en || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(/[,;/]| or /)
    .map((part) => part.trim().replace(/^(to|a|an|the) /, "").trim())
    .filter((part) => part.length >= 3);
}

function relatedLabel(row: { en?: string | null; ru?: string | null; uk?: string | null }): Record<string, string> {
  return { en: String(row.en || ""), ru: String(row.ru || ""), ...(row.uk ? { uk: String(row.uk) } : {}) };
}

function engineExtras(): { slang: SlangEntry[]; family: Record<string, RelatedWord[]>; related: (row: Vocab) => RelatedWord[] } {
  const data = curriculumData as unknown as Curriculum;
  const slang: SlangEntry[] = [];
  for (const item of Object.values(data.items)) {
    if (item.t !== "s") continue;
    slang.push({
      he: item.he,
      pointed: item.p,
      translit: item.tr || null,
      en: item.en,
      ru: item.ru,
      uk: item.uk || null,
      ...(item.usage ? { note: item.usage } : {}),
    });
  }
  const family: Record<string, RelatedWord[]> = {};
  for (const lesson of catalog.lessons) {
    for (const row of lesson.vocabulary || []) {
      if (!row.root || !row.lemma) continue;
      const root = String(row.root);
      const he = String(row.pointed || row.lemma);
      family[root] = family[root] || [];
      if (family[root].some((entry) => entry.he === he)) continue;
      family[root].push({ he, translit: row.translit ? String(row.translit) : translitOf(he) || null, label: relatedLabel(row) });
    }
  }
  // Synonyms: dictionary words that share a sense with the card's word. Keys shared by many words
  // ("good", "make") say little, so they are dropped.
  const bySense = new Map<string, RelatedWord[]>();
  for (const item of Object.values(data.items)) {
    if (item.t !== "w" && item.t !== "s") continue;
    for (const key of senseKeys(item.en)) {
      const list = bySense.get(key) || [];
      if (!list.some((entry) => entry.he === item.p)) list.push({ he: item.p, translit: item.tr || null, label: relatedLabel(item) });
      bySense.set(key, list);
    }
  }
  const strip = (he: string) => he.replace(/[\u0591-\u05C7]/g, "");
  const related = (row: Vocab): RelatedWord[] => {
    const own = strip(String(row.pointed || row.lemma || ""));
    const out: RelatedWord[] = [];
    for (const key of senseKeys(row.en)) {
      const list = bySense.get(key) || [];
      if (list.length > 8) continue;
      for (const entry of list) {
        const other = strip(entry.he);
        // Gender and number forms of the same word (ידוע / ידועה) are not synonyms.
        if (other.startsWith(own) || own.startsWith(other)) continue;
        if (!out.some((o) => strip(o.he) === other)) out.push(entry);
      }
    }
    return out.slice(0, 5);
  };
  return { slang, family, related };
}

let cachedExtras: ReturnType<typeof engineExtras> | null = null;
let cachedGate: ReturnType<typeof makeWordGate> | null = null;

/** Words a lesson's tasks may show: its own, those of earlier lessons on the path, and function words. */
function allowedWords(slug: string): ((token: string) => boolean) | undefined {
  if (!flag("lessonStrictWords")) return undefined;
  const gate =
    cachedGate ||
    (cachedGate = makeWordGate(
      catalog.lessons.map((item) => lessonBySlug(item.slug) || item) as never,
      catalog.levels.map((row) => row.id),
      isGate,
      spellingVariants as Record<string, string>,
    ));
  return gate(slug) || undefined;
}

/**
 * One word from the lesson before this one and one from three lessons back. Taken from the course order,
 * not from the learner's history, so an attempt grades the same after a restart.
 */
function reviewWords(spec: CatalogLesson): Vocab[] {
  const row = catalog.lessons.filter((item) => item.level === spec.level && item.kind !== "exam" && !isGate(item.kind));
  const at = row.findIndex((item) => item.slug === spec.slug);
  if (at < 1) return [];
  const [near, far] = [1, 3].map((back) => {
    const earlier = row[at - back];
    const words = (earlier ? lessonBySlug(earlier.slug)?.vocabulary || [] : []).filter((word) => word.kind !== "line" && word.kind !== "verse");
    const turn = words.length ? (at + back) % words.length : 0;
    return [...words.slice(turn), ...words.slice(0, turn)] as Vocab[];
  });
  // The two sources take turns, so both are asked when both have a word that fits.
  return Array.from({ length: Math.max(near.length, far.length) }, (_, i) => [near[i], far[i]])
    .flat()
    .filter(Boolean);
}

let cachedRows: Map<string, Vocab> | null = null;

/** Every catalog word by its card id. */
function rowsById(): Map<string, Vocab> {
  if (cachedRows) return cachedRows;
  cachedRows = new Map();
  for (const item of catalog.lessons) {
    for (const row of cardableRows((lessonBySlug(item.slug)?.vocabulary || []) as Array<Record<string, string | null>>)) {
      const id = wordCardId(String(row.lemma));
      if (!cachedRows.has(id)) cachedRows.set(id, row as Vocab);
    }
  }
  return cachedRows;
}

/** Words from the learner's own memory that are due or slipping, never this lesson's words. */
function dueWords(session: LocalSession, spec: CatalogLesson): string[] {
  if (spec.kind === "exam" || isGate(spec.kind)) return [];
  const own = new Set(((spec.vocabulary || []) as Array<Record<string, unknown>>).map((row) => wordCardId(String(row.lemma || ""))));
  return pickReview(Object.values(session.srs || {}), today(), own, REVIEW_MAX).map((card) => card.id);
}

/** The remembered words first; words of the lessons just before fill what is left. */
function reviewRows(spec: CatalogLesson, ids: string[], cards: Record<string, SrsCard>): Vocab[] {
  const known = ids.flatMap((id) => {
    const row = rowsById().get(id);
    return row ? [{ ...row, produce: (cards[id]?.step || 0) >= 2 ? "1" : null }] : [];
  });
  return [...known, ...reviewWords(spec)];
}

function scheduleFromLesson(session: LocalSession, script: LessonChallenge[], first: Record<string, string>) {
  const day = today();
  for (const [id, right] of lessonOutcomes(session.srs || {}, script, first, day)) {
    session.srs = { ...session.srs, [id]: scheduleCard(session.srs![id], right ? 3 : 1, day) };
  }
}

function scriptFor(spec: CatalogLesson, review: Vocab[] = isGate(spec.kind) ? [] : reviewWords(spec)): LessonChallenge[] | null {
  if (spec.kind === "exam") {
    return buildExamScript({ slug: spec.slug, level: spec.level, kind: spec.kind, vocabulary: spec.vocabulary });
  }
  if (!flag("lessonEngineV2")) return null;
  const extras = cachedExtras || (cachedExtras = engineExtras());
  const data = curriculumData as unknown as Curriculum;
  const pool: Vocab[] = [];
  const stage = data.stages.find((row) => row.id === spec.level);
  if (stage) {
    for (const lesson of stage.lessons) {
      if (lesson.slug === spec.slug) continue;
      for (const id of lesson.items) {
        const item = data.items[id];
        if (!item || item.t === "d" || item.t === "v") continue;
        pool.push({
          lemma: item.he,
          pointed: item.p,
          unpointed: item.he,
          en: item.en,
          ru: item.ru,
          uk: item.uk || null,
          translit: item.tr || null,
          pos: item.pos || null,
        });
      }
    }
  }
  const vocabulary = (spec.vocabulary || []).map((row) => {
    const he = String(row.unpointed || row.lemma || "");
    const audio = he ? recordingFor(he) : null;
    return audio ? { ...row, audio } : row;
  });
  return buildLessonScript(
    { slug: spec.slug, level: spec.level, kind: spec.kind, theme: spec.theme, vocabulary, exercises: spec.exercises },
    { pool, slang: extras.slang, family: extras.family, related: extras.related, audioOk: (ref) => Boolean(BUNDLED_AUDIO[ref]), review, allowed: allowedWords(spec.slug), pronounce: flag("pronunciation") ? spokenPhrase(spec.slug) : null },
  );
}

let cachedPlan: ReturnType<typeof makeSpokenPlan> | null = null;

/** The phrase this lesson asks to say aloud: its own, or one from an earlier lesson. */
function spokenPhrase(slug: string): LessonChallenge | null {
  cachedPlan =
    cachedPlan ||
    makeSpokenPlan(
      catalog.lessons.map((item) => lessonBySlug(item.slug) || item).filter((item) => !isGate(item.kind)) as never,
      catalog.levels,
      allowedWords,
    );
  return cachedPlan.get(slug) || null;
}

/** Phrases to say aloud from finished lessons, a different handful each time. */
function spokenPhrases(session: LocalSession): LessonChallenge[] {
  const slugs = Object.keys(session.done).filter((slug) => isPassed(slug, session.done));
  function* shuffled() {
    for (let left = slugs.length; left > 0; left--) {
      const at = Math.floor(Math.random() * left);
      [slugs[at], slugs[left - 1]] = [slugs[left - 1], slugs[at]];
      const spec = lessonBySlug(slugs[left - 1]);
      if (spec && !isGate(spec.kind)) yield { slug: spec.slug, level: spec.level, kind: spec.kind, vocabulary: spec.vocabulary as Vocab[] };
    }
  }
  return phrasesFrom(shuffled(), allowedWords);
}

const TEXT_TYPES = new Set(["type_he", "listen_type", "typing", "type"]);

/** Accepted Latin spellings for a typing exercise: its own list, else every known reading of the Hebrew answers. */
function translitsFor(exercise: Record<string, unknown>, accepted: string[]): string[] {
  const own = acceptedTranslitFor(exercise);
  if (own.length) return own;
  return [...new Set(accepted.flatMap((a) => translitVariants(a)))];
}

function publicExercise(ex: Record<string, unknown>): Exercise {
  const clone = { ...ex };
  // Tracing shows the model letter anyway; the handwriting pad needs it to recognise strokes.
  if (ex.type === "trace" && Array.isArray(ex.accepted)) clone.glyph = ex.accepted[0];
  delete clone.accepted;
  delete clone.pairs;
  delete clone.pairs_by_lang;
  delete clone.accepted_translit;
  return clone as Exercise;
}

function publicLesson(spec: CatalogLesson, courseId?: string): Lesson {
  const src = sourceLang(courseId);
  const exercises = (spec.exercises as Record<string, unknown>[]).map((ex) => {
    const pub = publicExercise(ex);
    const byLang = ex.pairs_by_lang as Record<string, Record<string, string>> | undefined;
    if (byLang) {
      const pairs = src === "ru" ? byLang.ru || {} : byLang[src] || byLang.en || {};
      pub.left = Object.keys(pairs);
      pub.right = Object.values(pairs);
    }
    return pub;
  });
  const mandatory = (spec.exercises as Array<{ optional?: boolean; type?: string; requires_audio?: boolean }>).filter(
    (e) => !e.optional && e.type !== "speak" && !e.requires_audio,
  );
  const gate = isGate(spec.kind);
  const levelMeta = catalog.levels.find((row) => row.id === spec.level);
  const titles = catalog.stageTitles;
  return {
    slug: spec.slug,
    title: spec.title as Record<string, string>,
    objective: spec.objective as Record<string, string>,
    explanation: spec.explanation as Record<string, string>,
    vocabulary: spec.vocabulary as Lesson["vocabulary"],
    exercises,
    threshold: passMark(spec.slug),
    level: spec.level,
    cefr: spec.cefr,
    track: spec.track,
    kind: spec.kind,
    test_out: gate,
    mistake_limit: gate ? Math.max(0, mandatory.length - Math.ceil(mandatory.length * GATE_PASS - 1e-9)) : null,
    stage: {
      id: spec.level,
      ulpan: levelMeta?.ulpan || spec.level,
      cefr: spec.cefr,
      title: titles[spec.level] || { en: spec.level },
      ...(levelMeta?.section ? { section: true } : {}),
    },
    ...(spec.l10n_fallback?.length ? { l10n_fallback: spec.l10n_fallback } : {}),
    audio: { capability: "unavailable" },
    speech: { capability: "unavailable" },
  };
}

export function localUser(body: {
  ui_language: string;
  display_name: string;
  motivation: string;
  course_id?: string;
  daily_goal_lessons?: number;
}): User {
  return {
    id: newId("user"),
    display_name: body.display_name,
    role: "learner",
    ui_language: (body.ui_language as User["ui_language"]) || "en",
    timezone: "UTC",
    motivation: body.motivation,
    xp_total: 0,
    streak: 0,
    hearts: 5,
    league: "bronze",
    level: "starter",
    daily_goal_xp: 20,
    daily_goal_lessons: 1,
    niqqud_default: true,
    translit_default: true,
    course_id: body.course_id || "he-en",
    ...(body.daily_goal_lessons ? { daily_goal_lessons: Math.min(3, Math.max(1, Math.round(body.daily_goal_lessons))) } : {}),
  };
}

export function createLocalSession(body: {
  ui_language: string;
  display_name: string;
  motivation: string;
  course_id?: string;
  daily_goal_lessons?: number;
}): LocalSession {
  return {
    source: "local",
    token: `local:${newId("tok")}`,
    user: localUser(body),
    done: {},
    attempts: {},
    badges: [],
    streak: { count: 0, last_day: null, freeze_week: null },
    heart_clock: Date.now(),
  };
}

/** Applies time-based rules (heart regen, streak expiry) to the stored user before it is shown. */
function refresh(session: LocalSession): LocalSession {
  const clock = regenHearts({ hearts: session.user.hearts, updated_at: session.heart_clock ?? Date.now() });
  session.heart_clock = clock.updated_at;
  session.user = { ...session.user, hearts: clock.hearts, streak: currentStreak(session.streak) };
  return session;
}

function sessionOrThrow(): LocalSession {
  const session = peekSession();
  if (!session) throw new Error("offline_session_missing");
  return refresh(session);
}

function heartState(session: LocalSession) {
  return { hearts: session.user.hearts, updated_at: session.heart_clock ?? Date.now() };
}

function setHearts(session: LocalSession, state: { hearts: number; updated_at: number }) {
  session.heart_clock = state.updated_at;
  session.user = { ...session.user, hearts: state.hearts };
}

/** Optional review questions mixed into a lesson: up to two due cards, never from this lesson's own words. */
function reviewExercises(session: LocalSession, spec: CatalogLesson, lang: string): Exercise[] {
  if (!flag("lessonReviews") || isGate(spec.kind)) return [];
  const own = new Set(((spec.vocabulary as Array<Record<string, unknown>>) || []).map((r) => wordCardId(String(r.lemma || ""))));
  return dueCards(session.srs || {})
    .filter((c) => c.kind === "word" && !own.has(c.id))
    .slice(0, 2)
    .map((c) => ({
      id: `srs:${c.id}`,
      type: "type_he",
      optional: true,
      review: true,
      keyboard: true,
      prompt: {
        [lang]: String(lang === "ru" ? c.prompt.ru || "" : c.prompt[lang] || c.prompt.en || ""),
        en: String(c.prompt.en || ""),
      },
    }) as unknown as Exercise);
}

function cardPrompt(row: Record<string, unknown>): Record<string, unknown> {
  const prompt: Record<string, unknown> = { he: row.pointed || row.lemma, translit: row.translit || null };
  for (const lang of ["en", "ru", "uk", "es", "fr", "he"]) if (row[lang]) prompt[lang] = row[lang];
  return prompt;
}

type GuideData = { topics: Map<string, string[]>; families: ReturnType<typeof familyIndex> };
// Built one level at a time: walking the whole catalog would delay opening the first lesson.
const cachedGuides = new Map<string, GuideData>();

/** The lesson's explanation. Exams and stage tests have none: it would hand out the answers. */
function guideFor(spec: CatalogLesson): Guide | null {
  if (spec.kind === "exam" || isGate(spec.kind)) return null;
  let data = cachedGuides.get(spec.level);
  if (!data) {
    const lessons = catalog.lessons.filter((item) => item.level === spec.level).map((item) => lessonBySlug(item.slug)).filter(Boolean) as unknown as GuideLesson[];
    data = { topics: assignTopics(lessons), families: familyIndex(lessons.flatMap((item) => item.vocabulary)) };
    cachedGuides.set(spec.level, data);
  }
  const paradigms = (verbsData as unknown as { paradigms: Paradigm[] }).paradigms;
  return buildGuide(spec as unknown as GuideLesson, data.topics.get(spec.slug) || [], data.families, paradigms);
}

/** A due card as the review screen shows it: without the schedule, with the way it is asked. */
function presentCard(card: SrsCard, all: SrsCard[]) {
  const { accepted, fsrs: _schedule, ...rest } = card;
  const plainHe = (value: string) => value.replace(/[\u0591-\u05C7]/g, "");
  const answer = String(accepted[0] || "");
  let mode = reviewMode(card);
  let choices: Array<{ value: string; he: string }> = [];
  // A letter is picked out among letters, never built or typed from its name.
  if (card.kind === "word" && plainHe(answer).length === 1) {
    const alphabet = [..."אבגדהוזחטיכלמנסעפצקרשת"].filter((ch) => ch !== plainHe(answer));
    const at = [...card.id].reduce((hash, ch) => (hash + ch.charCodeAt(0)) % alphabet.length, 0);
    const picked = [0, 7, 14].map((step) => alphabet[(at + step) % alphabet.length]);
    const letterChoices = [...picked.map((ch) => ({ value: ch, he: ch })), { value: answer, he: String(card.prompt.he || answer) }];
    return { ...rest, mode: "choose" as const, choices: letterChoices.sort((a, b) => a.value.localeCompare(b.value, "he")) };
  }
  if (mode === "choose") {
    // The wrong answers are other words the learner has met; the order is stable for the day.
    const order = (value: string) => [...`${card.id}:${today()}:${value}`].reduce((hash, ch) => (Math.imul(hash, 31) + ch.charCodeAt(0)) | 0, 7);
    const seen = new Set([plainHe(answer)]);
    const others = all
      .filter((other) => other.kind === "word" && other.id !== card.id && other.prompt.en !== card.prompt.en)
      .map((other) => ({ value: String(other.accepted[0] || ""), he: String(other.prompt.he || other.accepted[0] || "") }))
      .filter((other) => other.value && !seen.has(plainHe(other.value)) && Boolean(seen.add(plainHe(other.value))))
      .sort((a, b) => order(a.value) - order(b.value))
      .slice(0, 3);
    if (others.length < 3) mode = "tiles";
    else choices = [...others, { value: answer, he: String(card.prompt.he || answer) }].sort((a, b) => order(b.value) - order(a.value));
  }
  return { ...rest, mode, ...(choices.length ? { choices } : {}), ...(mode === "tiles" ? { tiles: letterTiles(card.id, plainHe(answer), String(card.prompt.he || "")) , space: answer.includes(" ") } : {}) };
}

export function canServeLocally(path: string, method: string): boolean {
  const m = method.toUpperCase();
  if (m === "POST" && path === "/auth/demo") return true;
  if ((m === "GET" || m === "PATCH") && path === "/auth/me") return true;
  if (path === "/placement") return true;
  if (m === "POST" && path === "/level") return true;
  if (m === "GET" && path === "/curriculum/path") return true;
  if (m === "GET" && path.startsWith("/lessons/") && !path.endsWith("/start")) return true;
  if (m === "POST" && /\/lessons\/[^/]+\/start$/.test(path)) return true;
  if (m === "POST" && /\/attempts\/[^/]+\/(submit|complete)$/.test(path)) return true;
  if (m === "POST" && path === "/tutor/explain") return true;
  if (m === "GET" && (path === "/alphabet" || path === "/verbs" || path === "/practice" || path === "/practice/phrases" || path === "/srs/due" || path.startsWith("/srs/due?"))) return true;
  if ((m === "GET" || m === "PATCH") && path === "/me/settings") return true;
  if (m === "GET" && path === "/me/stats") return true;
  if ((m === "GET" || m === "POST") && path === "/me/exams") return true;
  if (m === "POST" && /^\/srs\/[^/]+\/review$/.test(path)) return true;
  return false;
}

export async function localHandle<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

  if (method === "POST" && path === "/auth/demo") {
    const existing = peekSession() ?? (await loadSession());
    const created = createLocalSession({
      ui_language: String(body.ui_language || "en"),
      display_name: String(body.display_name || "Learner"),
      motivation: String(body.motivation || "aliyah"),
      course_id: body.course_id ? String(body.course_id) : undefined,
      daily_goal_lessons: typeof body.daily_goal_lessons === "number" ? body.daily_goal_lessons : undefined,
    });
    const session = keptSession(existing, created);
    if (session === created) await saveSession(session);
    return { access_token: session.token, user: session.user } as T;
  }

  if (path === "/auth/me") {
    const session = sessionOrThrow();
    if (method === "PATCH") {
      const next = applyUiLanguage(session, String(body.ui_language || ""));
      await saveSession(next);
      return next.user as T;
    }
    return session.user as T;
  }

  if (path === "/me/exams") {
    const session = sessionOrThrow();
    session.exams = session.exams || {};
    if (method === "POST") {
      const slug = String(body.slug || "");
      if (slug) {
        const prev = session.exams[slug];
        const passed = Boolean(prev?.passed || body.passed);
        session.exams[slug] = {
          best: Math.max(prev?.best || 0, Number(body.best) || 0),
          passed,
          attempts: (prev?.attempts || 0) + 1,
          retry_at: passed ? null : prev?.retry_at ?? null,
        };
        await saveSession(session);
      }
    }
    return session.exams as T;
  }

  if (method === "GET" && path === "/me/stats") {
    const session = sessionOrThrow();
    const cards = Object.values(session.srs || {});
    return {
      lessons_done: Object.keys(session.done).filter((slug) => isPassed(slug, session.done)).length,
      words: cards.filter((c) => c.kind === "word").length,
      xp: session.user.xp_total,
      streak: session.user.streak,
      badges: session.badges.length,
      freezes: session.streak?.freezes ?? 0,
      usual_hour: usualStudyHour(session.study_hours),
    } as T;
  }

  if (path === "/me/settings") {
    const session = sessionOrThrow();
    if (method === "PATCH") {
      const goal = Number(body.daily_goal_lessons);
      if (goal >= 1 && goal <= 3) session.user = { ...session.user, daily_goal_lessons: Math.round(goal) };
      if (typeof body.motivation === "string") session.user = { ...session.user, motivation: body.motivation };
      await saveSession(session);
    }
    return session.user as T;
  }

  if (method === "GET" && path === "/placement") {
    return { skippable: true, items: catalog.placement.items } as T;
  }

  if (method === "POST" && path === "/placement") {
    const session = sessionOrThrow();
    if (body.skip === true) {
      const placed = rememberPlacement(session, "starter");
      await saveSession(session);
      return { score: 0, level: "starter", skipped: true, passed: [], total: Object.keys(catalog.placement.accepted).length, stage: placed } as T;
    }
    const answers = (body.answers as Record<string, string>) || {};
    const answerMode: AnswerMode = body.answer_mode === "latin" ? "latin" : "he";
    const result = gradePlacement(answers, catalog.placement.accepted, {
      levels: catalog.placement.levels,
      passRatio: catalog.placement.passRatio,
      maxLevel: catalog.placement.maxLevel,
      answerMode,
      translits:
        answerMode === "latin"
          ? Object.fromEntries(Object.entries(catalog.placement.accepted).map(([id, forms]) => [id, translitsFor({}, forms)]))
          : undefined,
    });
    const placed = rememberPlacement(session, result.level);
    await saveSession(session);
    return { ...result, total: Object.keys(catalog.placement.accepted).length, stage: placed } as T;
  }

  if (method === "POST" && path === "/level") {
    const session = sessionOrThrow();
    const level = courseLevelId(String(body.level || ""));
    const allowed = ["starter", "beginner", "elementary", "intermediate", "upper"].filter((id) => catalog.levels.some((row) => row.id === id && !row.section));
    if (!level || !allowed.includes(level)) throw new Error("bad_level");
    const placed = rememberPlacement(session, level);
    await saveSession(session);
    return { level: placed.id, stage: placed, user: session.user } as T;
  }

  if (method === "GET" && path === "/curriculum/path") {
    const session = sessionOrThrow();
    if (core.repairSkippedLevels(session)) await saveSession(session);
    const built = buildPath(session);
    return {
      ...built,
      stages: built.stages.map((stage) => (lessonNeedsPlus(stage.id) ? { ...stage, plus: true } : stage)),
      daily: {
        xp: dailyXp(session.daily),
        goal: session.user.daily_goal_xp || 20,
        lessons: dailyLessons(session.daily_lessons),
        goal_lessons: session.user.daily_goal_lessons || 1,
      },
      streak: session.user.streak,
      hint: flag("adaptive") ? adaptiveHint(session.history) : null,
    } as T;
  }

  const lessonGet = path.match(/^\/lessons\/([^/]+)$/);
  if (method === "GET" && lessonGet) {
    const spec = lessonBySlug(decodeURIComponent(lessonGet[1]));
    if (!spec) throw new Error("not_found");
    const session = sessionOrThrow();
    const lesson = publicLesson(spec, session.user.course_id);
    const extra = reviewExercises(session, spec, sourceLang(session.user.course_id));
    const script = scriptFor(spec, reviewRows(spec, dueWords(session, spec), session.srs || {}));
    return {
      ...lesson,
      ...(extra.length ? { exercises: [...lesson.exercises, ...extra] } : {}),
      ...(script ? { engine: "v2" as const, challenges: script.map(publicChallenge), guide: guideFor(spec) || undefined } : {}),
      ...(spec.kind === "exam" && script ? { mistake_limit: examBudget(script.filter((item) => item.graded).length), test_out: true, threshold: GATE_PASS, exam_scope: examBySlug(catalog.lessons, spec.slug)?.scope } : {}),
    } as T;
  }

  const start = path.match(/^\/lessons\/([^/]+)\/start$/);
  if (method === "POST" && start) {
    const slug = decodeURIComponent(start[1]);
    const spec = lessonBySlug(slug);
    if (!spec) throw new Error("not_found");
    const session = sessionOrThrow();
    const waived = waivedSlugs(session.exams, catalog.lessons);
    if (spec.kind === "exam") {
      if (examCooling(session.exams?.[slug], Date.now())) throw new Error("exam_cooldown");
      if (!stageOpen(spec.level, session.done, stageOverrides(session.user.motivation))) throw new Error("locked");
    } else if (!unlocked(slug, session.done, stageOverrides(session.user.motivation), waived) && !(slug in session.done)) throw new Error("locked");
    if (lessonNeedsPlus(spec.level, slug in session.done)) throw new Error("plus_required");
    if (flag("heartsGate") && session.user.hearts <= 0 && !isGate(spec.kind) && spec.kind !== "exam" && !(slug in session.done)) throw new Error("no_hearts");
    const script = scriptFor(spec);
    const review = script && body.engine === "v2" ? dueWords(session, spec) : [];
    const attempt: LocalAttempt = {
      id: newId("att"),
      slug,
      results: {},
      combo: 0,
      hint_level: 0,
      ...(review.length ? { review } : {}),
      ...(script && body.engine === "v2" ? { engine: "v2" as const, first: {}, banked_xp: 0 } : {}),
    };
    session.attempts[attempt.id] = attempt;
    await saveSession(session);
    return { attempt_id: attempt.id, version_id: spec.slug } as T;
  }

  const submit = path.match(/^\/attempts\/([^/]+)\/submit$/);
  if (method === "POST" && submit) {
    const session = sessionOrThrow();
    const attempt = session.attempts[submit[1]];
    if (!attempt) throw new Error("attempt_missing");
    const spec = lessonBySlug(attempt.slug);
    if (!spec) throw new Error("version_missing");
    const reviewId = String(body.exercise_id || "");
    if (reviewId.startsWith("srs:")) {
      const existingReview = attempt.results[reviewId];
      if (existingReview) return { grade: existingReview, replayed: true, hearts: session.user.hearts } as T;
      const card = session.srs?.[reviewId.slice(4)];
      if (!card) throw new Error("exercise_missing");
      const mode: AnswerMode = body.answer_mode === "latin" ? "latin" : "he";
      const g = gradeExercise(
        { type: "type_he", accepted: card.accepted, accepted_translit: mode === "latin" ? translitsFor({}, card.accepted) : undefined, mode: "relaxed" },
        { value: body.value, answer_mode: mode },
        "en",
      );
      session.srs = { ...session.srs, [card.id]: scheduleCard(card, ratingFor(g.result, Number(body.ms) || undefined)) };
      attempt.results[reviewId] = g;
      await saveSession(session);
      return { grade: g, replayed: false, hearts: session.user.hearts, combo: attempt.combo, expected: g.result === "correct" ? null : card.accepted[0] } as T;
    }
    if (attempt.engine === "v2" && reviewId.startsWith("v2:")) {
      const challenge = (scriptFor(spec, reviewRows(spec, attempt.review || [], session.srs || {})) || []).find((item) => item.id === reviewId);
      if (!challenge) throw new Error("exercise_missing");
      const existing = attempt.results[reviewId];
      if (existing?.result === "correct") return { grade: existing, replayed: true, hearts: session.user.hearts, combo: attempt.combo } as T;
      if (!challenge.graded) {
        const seen = { result: "seen", score: 0, rule_ids: ["seen"], diff: [], normalized_answer: "", hint_level_applied: 0 };
        return { grade: seen, replayed: false, hearts: session.user.hearts, combo: attempt.combo, bonus: 0, expected: null } as T;
      }
      const answerMode: AnswerMode = body.answer_mode === "latin" ? "latin" : "he";
      const grade = gradeChallenge(challenge, { value: body.value, pairs: body.pairs as Record<string, string> | undefined, answer_mode: answerMode });
      const firstTry = attempt.first?.[reviewId] == null;
      attempt.first = { ...(attempt.first || {}), ...(firstTry ? { [reviewId]: grade.result === "correct" ? "correct" : "incorrect" } : {}) };
      const scored = challenge.graded ? scoreAnswer({ combo: attempt.combo, xp: attempt.banked_xp || 0 }, grade.result === "correct", firstTry && grade.result === "correct") : { combo: attempt.combo, xp: attempt.banked_xp || 0, bonus: 0 };
      attempt.combo = scored.combo;
      attempt.banked_xp = scored.xp;
      if (grade.result !== "correct" && challenge.graded && spec.kind !== "exam") setHearts(session, loseHeart(heartState(session)));
      attempt.results[reviewId] = grade;
      await saveSession(session);
      // The options are drawn in the interface language, so the expected answer must be in it too (the course language can differ).
      const uiRaw = session.user.ui_language;
      const lang = uiRaw === "ru" || uiRaw === "uk" || uiRaw === "en" || uiRaw === "es" || uiRaw === "fr" ? uiRaw : sourceLang(session.user.course_id);
      return { grade, replayed: false, hearts: session.user.hearts, combo: attempt.combo, bonus: scored.bonus, expected: grade.result === "correct" ? null : expectedText(challenge, lang) } as T;
    }
    const exercise = (spec.exercises as Record<string, unknown>[]).find((e) => e.id === body.exercise_id);
    if (!exercise) throw new Error("exercise_missing");
    const existing = attempt.results[String(body.exercise_id)];
    if (existing) return { grade: existing, replayed: true, hearts: session.user.hearts } as T;
    let grade;
    let expected: string | null = null;
    if (exercise.type === "speak" || exercise.requires_audio) {
      grade = { result: "skipped", score: 0, rule_ids: ["optional_unavailable"], diff: [] };
    } else {
      const answerMode: AnswerMode = body.answer_mode === "latin" ? "latin" : "he";
      const graded =
        answerMode === "latin" && TEXT_TYPES.has(String(exercise.type))
          ? { ...exercise, accepted_translit: translitsFor(exercise, acceptedFor(exercise, sourceLang(session.user.course_id))) }
          : exercise;
      grade = gradeExercise(graded, { value: body.value, pairs: body.pairs as Record<string, string>, answer_mode: answerMode }, sourceLang(session.user.course_id));
      if (grade.result !== "correct") {
        const acc = acceptedFor(exercise, sourceLang(session.user.course_id));
        expected = expectedAnswer(exercise, acc, sourceLang(session.user.course_id));
        if (acc.length && exercise.type === "type_he") {
          const id = `${attempt.slug}:${String(body.exercise_id)}`;
          session.srs = session.srs || {};
          session.srs[id] = { id, kind: "exercise", prompt: { id, he: acc[0], ...((exercise.prompt as object) || {}) }, accepted: acc, step: 0, due_day: today() };
        }
        const patterns: ErrorPattern[] = TEXT_TYPES.has(String(exercise.type)) && answerMode === "he" && acc[0]
          ? classifyTyped(String(body.value ?? ""), acc[0])
          : [patternFromRules(grade.rule_ids || [])].filter((p): p is ErrorPattern => Boolean(p));
        if (patterns.length) session.errors = addPatterns(session.errors, patterns);
        setHearts(session, loseHeart(heartState(session)));
        attempt.combo = 0;
      } else {
        attempt.combo += 1;
      }
    }
    attempt.results[String(body.exercise_id)] = grade;
    await saveSession(session);
    return { grade, replayed: false, hearts: session.user.hearts, combo: attempt.combo, expected } as T;
  }

  const complete = path.match(/^\/attempts\/([^/]+)\/complete$/);
  if (method === "POST" && complete) {
    const session = sessionOrThrow();
    const attempt = session.attempts[complete[1]];
    if (!attempt) throw new Error("attempt_missing");
    const spec = lessonBySlug(attempt.slug);
    if (!spec) throw new Error("version_missing");
    const v2 = attempt.engine === "v2" ? scriptFor(spec, reviewRows(spec, attempt.review || [], session.srs || {})) : null;
    const mandatory = v2
      ? v2.filter((item) => item.graded).map((item) => ({ id: item.id }))
      : (spec.exercises as Array<{ id: string; optional?: boolean; type?: string; requires_audio?: boolean; xp?: number }>).filter(
          (e) => !e.optional && e.type !== "speak" && !e.requires_audio,
        );
    const grades = mandatory.map((e) => attempt.results[e.id]);
    const exam = spec.kind === "exam";
    if (!exam && grades.some((g) => !g || (v2 && g.result !== "correct"))) throw new Error("incomplete");
    const firstCorrect = v2
      ? v2.filter((item) => item.graded && attempt.first?.[item.id] === "correct").length
      : grades.filter((g) => g.result === "correct").length;
    const correct = v2 ? firstCorrect : grades.filter((g) => g.result === "correct").length;
    const accuracy = correct / Math.max(1, grades.length);
    const alreadyPassed = isPassed(attempt.slug, session.done);
    if (v2) scheduleFromLesson(session, v2, attempt.first || {});
    session.done[attempt.slug] = Math.max(session.done[attempt.slug] || 0, accuracy);
    // Any finished lesson counts as practice for the streak and the daily goal; its words enter review.
    const before = currentStreak(session.streak);
    const streak = touchStreak(session.streak);
    session.streak = storedStreak(streak);
    session.user = { ...session.user, streak: streak.count };
    session.daily_lessons = addDailyLesson(session.daily_lessons);
    session.study_hours = recordStudyHour(session.study_hours, new Date().getHours());
    if (!isGate(spec.kind) && spec.kind !== "exam") session.history = pushHistory(session.history, accuracy);
    let newCards = 0;
    session.srs = session.srs || {};
    const wordsBefore = Object.values(session.srs).filter((c) => c.kind === "word").length;
    let passed = accuracy + 1e-9 >= passMark(spec.slug);
    if (spec.kind === "exam") {
      const graded = v2 ? v2.filter((item) => item.graded) : mandatory;
      const answered = graded.filter((item) => attempt.results[item.id]).length;
      passed = passed && answered === graded.length;
      session.exams = session.exams || {};
      session.exams[attempt.slug] = recordExam(session.exams[attempt.slug], accuracy, passed, Date.now());
      if (passed) {
        const descriptor = examBySlug(catalog.lessons, attempt.slug);
        const rows = descriptor
          ? catalog.lessons.filter((lesson) => descriptor.slugs.includes(lesson.slug)).flatMap((lesson) => lesson.vocabulary)
          : spec.vocabulary;
        newCards += seedExamWords(session, rows);
      }
    }
    for (const row of spec.kind === "exam" ? [] : cardableRows((spec.vocabulary as Array<Record<string, string | null>>) || [])) {
      const id = wordCardId(String(row.lemma));
      if (session.srs[id]) continue;
      session.srs[id] = { id, kind: "word", prompt: cardPrompt(row), accepted: [String(row.unpointed || row.lemma)], step: 0, due_day: addDaysSafe(1) };
      newCards += 1;
    }
    let xp = 0;
    let badge: { stage_id: string; title: Record<string, string> } | null = null;
    let nextStage: string | null = null;
    const review: Array<{ id: string; prompt?: Record<string, string>; he?: string }> = [];
    if (passed) {
      const share = replayXpShare(session.credited, attempt.slug, alreadyPassed);
      xp = scaleXp(v2 ? attempt.banked_xp || 0 : correct * 10, share);
      session.user = { ...session.user, xp_total: session.user.xp_total + xp };
      session.daily = addDailyXp(session.daily, xp);
      if (isGate(spec.kind)) {
        if (!session.badges.includes(spec.level)) session.badges.push(spec.level);
        badge = { stage_id: spec.level, title: catalog.stageTitles[spec.level] || { en: spec.level } };
        nextStage = core.opensNext(spec.level)[0] || null;
      }
    } else if (isGate(spec.kind)) {
      for (const e of mandatory) {
        if (attempt.results[e.id]?.result === "correct") continue;
        const acc = acceptedFor(e as unknown as Record<string, unknown>, sourceLang(session.user.course_id));
        review.push({ id: e.id, prompt: (e as { prompt?: Record<string, string> }).prompt, he: acc[0] });
      }
    }
    session.xp_gains = addGain(session.xp_gains, { id: newId("xp"), xp, at: new Date().toISOString() });
    const wordsAfter = Object.values(session.srs).filter((c) => c.kind === "word").length;
    // A finished attempt is never replayed; dropping it keeps the stored progress small.
    delete session.attempts[attempt.id];
    await saveSession(session);
    return {
      accuracy,
      xp_awarded: xp,
      passed,
      kind: spec.kind,
      review,
      badge,
      next_stage_unlocked: nextStage,
      streak: streak.count,
      streak_extended: streak.count > before,
      streak_froze: streak.froze,
      streak_restored: streak.restored,
      streak_earned_freeze: streak.earned_freeze,
      streak_comeback_need: streak.comeback_need,
      streak_comeback_to: streak.saved?.count ?? 0,
      streak_freezes: streak.freezes ?? 0,
      daily: { lessons: dailyLessons(session.daily_lessons), goal_lessons: session.user.daily_goal_lessons || 1 },
      new_cards: newCards,
      words_total: wordsAfter,
      word_milestone: passed ? crossedWordMilestone(wordsBefore, wordsAfter) : null,
      hint: flag("adaptive") && !isGate(spec.kind) ? adaptiveHint(session.history) : null,
    } as T;
  }

  if (method === "GET" && path === "/alphabet") return offlineAlphabet(alphabetData as AlphabetData) as T;
  if (method === "GET" && path === "/verbs") return verbsData as T;
  if (method === "GET" && path === "/practice") {
    const session = sessionOrThrow();
    return {
      ...offlinePractice(session.done, session.srs || {}, session.user.hearts, today(), (slug) => Boolean(lessonBySlug(slug))),
      max_hearts: MAX_HEARTS,
      next_heart_ms: nextHeartIn(heartState(session)),
      weak_patterns: weakPatterns(session.errors),
    } as T;
  }
  if (method === "GET" && path === "/practice/phrases") return { phrases: spokenPhrases(sessionOrThrow()) } as T;
  if (method === "GET" && (path === "/srs/due" || path.startsWith("/srs/due?"))) {
    const focus = new URLSearchParams(path.split("?")[1] || "").get("focus") as ErrorPattern | null;
    let cards: SrsCard[] = dueCards(sessionOrThrow().srs || {});
    if (focus) {
      // A focused drill may pull cards that are not due yet: the learner asked for this pattern.
      const all = Object.values(sessionOrThrow().srs || {});
      cards = all.filter((c) => cardMatchesPattern(c.accepted, focus)).slice(0, 20);
    }
    const all = Object.values(sessionOrThrow().srs || {});
    return { today: today(), total: cards.length, cards: cards.slice(0, 20).map((card) => presentCard(card, all)) } as T;
  }
  const srsReview = path.match(/^\/srs\/([^/]+)\/review$/);
  if (method === "POST" && srsReview) {
    const session = sessionOrThrow();
    const id = decodeURIComponent(srsReview[1]);
    const card = session.srs?.[id];
    if (!card) throw new Error("card_missing");
    const srsMode: AnswerMode = body.answer_mode === "latin" ? "latin" : "he";
    const grade = gradeExercise(
      { type: "type_he", accepted: card.accepted, accepted_translit: srsMode === "latin" ? translitsFor({}, card.accepted) : undefined, mode: "relaxed" },
      { value: body.value, answer_mode: srsMode },
      "en",
    );
    const correct = grade.result === "correct";
    // Saying a missed word again in the same sitting: graded, but it changes neither the schedule nor XP.
    if (body.practice === true) {
      return { grade, next_due: card.due_day, expected: correct ? null : card.accepted[0], hearts: session.user.hearts } as T;
    }
    // Picking from four is easier than recalling, so it never counts as "easy".
    const rating = ratingFor(grade.result, Number(body.ms) || undefined);
    const next = scheduleCard(card, body.mode === "choose" && rating === 4 ? 3 : rating);
    session.srs = { ...session.srs, [id]: next };
    if (correct) {
      session.user = { ...session.user, xp_total: session.user.xp_total + 5 };
      // Practice earns hearts back.
      setHearts(session, gainHeart(heartState(session)));
    }
    session.xp_gains = addGain(session.xp_gains, { id: newId("xp"), xp: correct ? 5 : 0, at: new Date().toISOString() });
    const before = currentStreak(session.streak);
    const streak = touchStreak(session.streak);
    session.streak = storedStreak(streak);
    session.user = { ...session.user, streak: streak.count };
    await saveSession(session);
    return {
      grade,
      next_due: next.due_day,
      step: next.step,
      expected: correct ? null : card.accepted[0],
      hearts: session.user.hearts,
      streak: streak.count,
      streak_extended: streak.count > before,
    } as T;
  }

  if (method === "POST" && path === "/tutor/explain") {
    const raw = sessionOrThrow().user.ui_language;
    const lang: UiLang = raw === "en" || raw === "ru" || raw === "he" || raw === "uk" || raw === "es" || raw === "fr" ? raw : "en";
    return { summary: t(lang, "states.unavailable") } as T;
  }

  throw new Error("offline_unsupported");
}

function addDaysSafe(n: number): string {
  return addDays(today(), n);
}

export function firstPublishedSlug(): string {
  return catalog.lessons[0]?.slug || "script-alef-he";
}

export { catalog };
