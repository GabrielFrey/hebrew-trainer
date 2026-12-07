/**
 * Pure progress merge. SQLite stays the source of truth.
 * XP, lesson scores, exam scores and error counts take the max.
 * SRS cards and settings follow the later updated_at.
 * An empty remote never erases local lessons.
 */
import { courseLevelId, type CourseLevel } from "./level-choice.ts";
import { currentStreak, type DailyLessons, type StreakState } from "./progress-core.ts";
import type { DailyXp, SrsCard } from "./offline-content.ts";
import type { LocalSession } from "./session.ts";

export type UiCode = "en" | "ru" | "he" | "uk" | "es" | "fr";

export type LessonSync = { score: number; credited: boolean; updated_at: string };
export type ExamSync = { best: number; passed: boolean; attempts: number; retry_at: string | null; updated_at: string };
export type SrsSync = { card: SrsCard; updated_at: string };

export type ProgressSettings = {
  ui_language: UiCode;
  motivation: string;
  /** Null when an older profile was saved before the level was synced. That is not Pre-Alef. */
  level: CourseLevel | null;
  daily_goal_xp: number;
  daily_goal_lessons: number | null;
  niqqud_default: boolean;
  translit_default: boolean;
  course_id: string | null;
  display_name: string;
  answer_mode: "he" | "latin" | null;
};

export type ProgressSnapshot = {
  xp_total: number;
  hearts: number;
  heart_clock: number | null;
  streak: StreakState | null;
  daily: DailyXp | null;
  daily_lessons: DailyLessons | null;
  history: number[];
  errors: Record<string, number>;
  badges: string[];
  settings: ProgressSettings;
  profile_updated_at: string;
  lessons: Record<string, LessonSync>;
  exams: Record<string, ExamSync>;
  srs: Record<string, SrsSync>;
};

export type PrefsSlice = { answerMode: "he" | "latin" | null; translit: boolean; niqqud: boolean };

const LANGS = new Set<string>(["en", "ru", "he", "uk", "es", "fr"]);

export function timeOf(iso: string | null | undefined): number {
  if (!iso) return 0;
  const n = Date.parse(iso);
  return Number.isFinite(n) ? n : 0;
}

/** One string shape so a Postgres timestamp does not look like a new edit. */
export function canonTime(iso: string): string {
  const n = timeOf(iso);
  return n ? new Date(n).toISOString() : iso;
}

function langOf(value: unknown, fallback: UiCode): UiCode {
  return typeof value === "string" && LANGS.has(value) ? (value as UiCode) : fallback;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stable(item)).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function sameProgress(a: ProgressSnapshot, b: ProgressSnapshot): boolean {
  return stable(a) === stable(b);
}

export function snapshotFromSession(session: LocalSession, prefs: PrefsSlice): ProgressSnapshot {
  const lessons: Record<string, LessonSync> = {};
  for (const [slug, score] of Object.entries(session.done || {})) {
    if (typeof score !== "number" || !Number.isFinite(score)) continue;
    lessons[slug] = { score, credited: session.credited?.[slug] === true, updated_at: "" };
  }
  for (const [slug, credited] of Object.entries(session.credited || {})) {
    if (!credited || lessons[slug]) continue;
    lessons[slug] = { score: 0, credited: true, updated_at: "" };
  }
  const exams: Record<string, ExamSync> = {};
  for (const [id, exam] of Object.entries(session.exams || {})) {
    exams[id] = {
      best: num(exam.best),
      passed: exam.passed === true,
      attempts: num(exam.attempts),
      retry_at: exam.retry_at ?? null,
      updated_at: "",
    };
  }
  const srs: Record<string, SrsSync> = {};
  for (const [id, card] of Object.entries(session.srs || {})) {
    srs[id] = { card, updated_at: "" };
  }
  const user = session.user;
  return {
    xp_total: num(user.xp_total),
    hearts: num(user.hearts, 5),
    heart_clock: typeof session.heart_clock === "number" ? session.heart_clock : null,
    streak: session.streak ?? null,
    daily: session.daily ?? null,
    daily_lessons: session.daily_lessons ?? null,
    history: Array.isArray(session.history) ? session.history.filter((n) => typeof n === "number") : [],
    errors: { ...(session.errors || {}) },
    badges: [...(session.badges || [])].sort(),
    settings: {
      ui_language: langOf(user.ui_language, "en"),
      motivation: user.motivation || "",
      level: courseLevelId(user.level),
      daily_goal_xp: num(user.daily_goal_xp, 20),
      daily_goal_lessons: typeof user.daily_goal_lessons === "number" ? user.daily_goal_lessons : null,
      niqqud_default: user.niqqud_default !== false,
      translit_default: user.translit_default !== false,
      course_id: user.course_id ?? null,
      display_name: user.display_name || "",
      answer_mode: prefs.answerMode === "he" || prefs.answerMode === "latin" ? prefs.answerMode : null,
    },
    profile_updated_at: "",
    lessons,
    exams,
    srs,
  };
}

function profileGroup(snap: ProgressSnapshot): unknown {
  return {
    xp_total: snap.xp_total,
    hearts: snap.hearts,
    heart_clock: snap.heart_clock,
    streak: snap.streak,
    daily: snap.daily,
    daily_lessons: snap.daily_lessons,
    history: snap.history,
    errors: snap.errors,
    badges: snap.badges,
    settings: snap.settings,
  };
}

/** Keep clocks for unchanged items so a later sync does not look newer than it is. */
export function stampSnapshot(baseline: ProgressSnapshot | null, draft: ProgressSnapshot, now: string): ProgressSnapshot {
  const lessons: Record<string, LessonSync> = {};
  for (const [slug, row] of Object.entries(draft.lessons)) {
    const prev = baseline?.lessons[slug];
    const same = prev && prev.score === row.score && prev.credited === row.credited;
    lessons[slug] = { ...row, updated_at: canonTime(same ? prev.updated_at : now) };
  }
  const exams: Record<string, ExamSync> = {};
  for (const [id, row] of Object.entries(draft.exams)) {
    const prev = baseline?.exams[id];
    const same = prev && prev.best === row.best && prev.passed === row.passed && prev.attempts === row.attempts && prev.retry_at === row.retry_at;
    exams[id] = { ...row, updated_at: canonTime(same ? prev.updated_at : now) };
  }
  const srs: Record<string, SrsSync> = {};
  for (const [id, row] of Object.entries(draft.srs)) {
    const prev = baseline?.srs[id];
    const same = prev && stable(prev.card) === stable(row.card);
    srs[id] = { ...row, updated_at: canonTime(same ? prev.updated_at : now) };
  }
  const profileSame = baseline ? stable(profileGroup(baseline)) === stable(profileGroup({ ...draft, lessons, exams, srs })) : false;
  return {
    ...draft,
    lessons,
    exams,
    srs,
    profile_updated_at: canonTime(profileSame && baseline ? baseline.profile_updated_at : now),
  };
}

function mergeStreak(a: StreakState | null, b: StreakState | null): StreakState | null {
  if (!a) return b;
  if (!b) return a;
  const ad = a.last_day || "";
  const bd = b.last_day || "";
  if (ad === bd) return a.count >= b.count ? a : b;
  return ad > bd ? a : b;
}

function mergeDaily(a: DailyXp | null, b: DailyXp | null): DailyXp | null {
  if (!a) return b;
  if (!b) return a;
  if (a.day === b.day) return { day: a.day, xp: Math.max(a.xp, b.xp) };
  return a.day > b.day ? a : b;
}

function mergeLessonsDaily(a: DailyLessons | null, b: DailyLessons | null): DailyLessons | null {
  if (!a) return b;
  if (!b) return a;
  if (a.day === b.day) return { day: a.day, lessons: Math.max(a.lessons, b.lessons) };
  return a.day > b.day ? a : b;
}

function mergeCounts(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) out[key] = Math.max(num(a[key]), num(b[key]));
  return out;
}

function mergeLesson(a?: LessonSync, b?: LessonSync): LessonSync | undefined {
  if (!a) return b;
  if (!b) return a;
  const score = Math.max(a.score, b.score);
  const credited = a.credited || b.credited;
  const winner = a.score === b.score ? (timeOf(a.updated_at) >= timeOf(b.updated_at) ? a : b) : a.score > b.score ? a : b;
  return { score, credited, updated_at: canonTime(winner.updated_at || a.updated_at || b.updated_at) };
}

function mergeExam(a?: ExamSync, b?: ExamSync): ExamSync | undefined {
  if (!a) return b;
  if (!b) return a;
  const best = Math.max(a.best, b.best);
  const winner = a.best === b.best ? (timeOf(a.updated_at) >= timeOf(b.updated_at) ? a : b) : a.best > b.best ? a : b;
  return {
    best,
    passed: a.passed || b.passed,
    attempts: Math.max(a.attempts, b.attempts),
    retry_at: winner.retry_at,
    updated_at: canonTime(winner.updated_at),
  };
}

function mergeSettings(newer: ProgressSettings, older: ProgressSettings): ProgressSettings {
  return { ...newer, level: newer.level ?? older.level };
}

function mergeSrs(a?: SrsSync, b?: SrsSync): SrsSync | undefined {
  if (!a) return b;
  if (!b) return a;
  const winner = timeOf(a.updated_at) >= timeOf(b.updated_at) ? a : b;
  return { ...winner, updated_at: canonTime(winner.updated_at) };
}

export function mergeProgress(local: ProgressSnapshot, remote: ProgressSnapshot | null): ProgressSnapshot {
  if (!remote) return local;
  const newer = timeOf(local.profile_updated_at) >= timeOf(remote.profile_updated_at) ? local : remote;
  const older = newer === local ? remote : local;
  const lessons: Record<string, LessonSync> = {};
  for (const slug of new Set([...Object.keys(local.lessons), ...Object.keys(remote.lessons)])) {
    const row = mergeLesson(local.lessons[slug], remote.lessons[slug]);
    if (row) lessons[slug] = row;
  }
  const exams: Record<string, ExamSync> = {};
  for (const id of new Set([...Object.keys(local.exams), ...Object.keys(remote.exams)])) {
    const row = mergeExam(local.exams[id], remote.exams[id]);
    if (row) exams[id] = row;
  }
  const srs: Record<string, SrsSync> = {};
  for (const id of new Set([...Object.keys(local.srs), ...Object.keys(remote.srs)])) {
    const row = mergeSrs(local.srs[id], remote.srs[id]);
    if (row) srs[id] = row;
  }
  return {
    xp_total: Math.max(local.xp_total, remote.xp_total),
    hearts: newer.hearts,
    heart_clock: newer.heart_clock,
    streak: mergeStreak(local.streak, remote.streak),
    daily: mergeDaily(local.daily, remote.daily),
    daily_lessons: mergeLessonsDaily(local.daily_lessons, remote.daily_lessons),
    history: newer.history,
    errors: mergeCounts(local.errors, remote.errors),
    badges: [...new Set([...local.badges, ...remote.badges])].sort(),
    settings: mergeSettings(newer.settings, older.settings),
    profile_updated_at: canonTime(newer.profile_updated_at),
    lessons,
    exams,
    srs,
  };
}

export function planSync(local: ProgressSnapshot, remote: ProgressSnapshot | null): { merged: ProgressSnapshot; writeLocal: boolean; push: boolean } {
  const merged = mergeProgress(local, remote);
  return {
    merged,
    writeLocal: !sameProgress(local, merged),
    push: remote == null || !sameProgress(remote, merged),
  };
}

export function applySnapshot(session: LocalSession, snap: ProgressSnapshot): LocalSession {
  const done: Record<string, number> = {};
  const credited: Record<string, boolean> = {};
  for (const [slug, row] of Object.entries(snap.lessons)) {
    done[slug] = row.score;
    if (row.credited) credited[slug] = true;
  }
  const exams: NonNullable<LocalSession["exams"]> = {};
  for (const [id, row] of Object.entries(snap.exams)) {
    exams[id] = { best: row.best, passed: row.passed, attempts: row.attempts, retry_at: row.retry_at };
  }
  const srs: NonNullable<LocalSession["srs"]> = {};
  for (const [id, row] of Object.entries(snap.srs)) srs[id] = row.card;
  const settings = snap.settings;
  return {
    ...session,
    token: session.token,
    attempts: session.attempts,
    source: session.source,
    done,
    credited,
    exams,
    srs,
    badges: [...snap.badges],
    streak: snap.streak ?? undefined,
    daily: snap.daily ?? undefined,
    daily_lessons: snap.daily_lessons ?? undefined,
    heart_clock: snap.heart_clock ?? undefined,
    history: snap.history,
    errors: snap.errors,
    user: {
      ...session.user,
      xp_total: snap.xp_total,
      hearts: snap.hearts,
      streak: currentStreak(snap.streak ?? undefined),
      ui_language: langOf(settings.ui_language, session.user.ui_language),
      motivation: settings.motivation,
      level: settings.level ?? session.user.level,
      daily_goal_xp: settings.daily_goal_xp,
      daily_goal_lessons: settings.daily_goal_lessons ?? undefined,
      niqqud_default: settings.niqqud_default,
      translit_default: settings.translit_default,
      course_id: settings.course_id ?? session.user.course_id,
      display_name: settings.display_name || session.user.display_name,
    },
  };
}

/** Device preferences that follow progress. Reminder times stay on the phone. */
export function prefsPatch(snap: ProgressSnapshot): PrefsSlice {
  return {
    answerMode: snap.settings.answer_mode,
    translit: snap.settings.translit_default,
    niqqud: snap.settings.niqqud_default,
  };
}

type Row = Record<string, unknown>;

function rows(body: unknown): Row[] {
  if (!Array.isArray(body)) return [];
  return body.filter((row) => row && typeof row === "object") as Row[];
}

function iso(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Build a snapshot from PostgREST rows. Null when the account has no progress yet. */
export function snapshotFromRemote(profileBody: unknown, lessonBody: unknown, examBody: unknown, srsBody: unknown): ProgressSnapshot | null {
  const profile = rows(profileBody)[0];
  const lessonRows = rows(lessonBody);
  const examRows = rows(examBody);
  const srsRows = rows(srsBody);
  if (!profile && !lessonRows.length && !examRows.length && !srsRows.length) return null;
  const settings = (profile?.settings && typeof profile.settings === "object" ? profile.settings : {}) as Record<string, unknown>;
  const lessons: Record<string, LessonSync> = {};
  for (const row of lessonRows) {
    const slug = typeof row.slug === "string" ? row.slug : "";
    if (!slug) continue;
    lessons[slug] = { score: num(row.score), credited: row.credited === true, updated_at: canonTime(iso(row.updated_at)) };
  }
  const exams: Record<string, ExamSync> = {};
  for (const row of examRows) {
    const id = typeof row.exam_id === "string" ? row.exam_id : "";
    if (!id) continue;
    exams[id] = {
      best: num(row.best),
      passed: row.passed === true,
      attempts: num(row.attempts),
      retry_at: typeof row.retry_at === "string" ? row.retry_at : null,
      updated_at: canonTime(iso(row.updated_at)),
    };
  }
  const srs: Record<string, SrsSync> = {};
  for (const row of srsRows) {
    const id = typeof row.card_id === "string" ? row.card_id : "";
    const card = row.card && typeof row.card === "object" ? (row.card as SrsCard) : null;
    if (!id || !card) continue;
    srs[id] = { card, updated_at: canonTime(iso(row.updated_at)) };
  }
  const streak = profile?.streak && typeof profile.streak === "object" ? (profile.streak as StreakState) : null;
  const daily = profile?.daily && typeof profile.daily === "object" ? (profile.daily as DailyXp) : null;
  const dailyLessons = profile?.daily_lessons && typeof profile.daily_lessons === "object" ? (profile.daily_lessons as DailyLessons) : null;
  const history = Array.isArray(profile?.history) ? (profile.history as unknown[]).filter((n) => typeof n === "number") as number[] : [];
  const errors: Record<string, number> = {};
  if (profile?.errors && typeof profile.errors === "object" && !Array.isArray(profile.errors)) {
    for (const [key, value] of Object.entries(profile.errors as Record<string, unknown>)) errors[key] = num(value);
  }
  const badges = Array.isArray(profile?.badges) ? (profile.badges as unknown[]).filter((item) => typeof item === "string") as string[] : [];
  return {
    xp_total: num(profile?.xp_total),
    hearts: num(profile?.hearts, 5),
    heart_clock: typeof profile?.heart_clock === "number" ? profile.heart_clock : null,
    streak,
    daily,
    daily_lessons: dailyLessons,
    history,
    errors,
    badges: badges.sort(),
    settings: {
      ui_language: langOf(settings.ui_language, "en"),
      motivation: typeof settings.motivation === "string" ? settings.motivation : "",
      level: courseLevelId(typeof settings.level === "string" ? settings.level : null),
      daily_goal_xp: num(settings.daily_goal_xp, 20),
      daily_goal_lessons: typeof settings.daily_goal_lessons === "number" ? settings.daily_goal_lessons : null,
      niqqud_default: settings.niqqud_default !== false,
      translit_default: settings.translit_default !== false,
      course_id: typeof settings.course_id === "string" ? settings.course_id : null,
      display_name: typeof settings.display_name === "string" ? settings.display_name : "",
      answer_mode: settings.answer_mode === "he" || settings.answer_mode === "latin" ? settings.answer_mode : null,
    },
    profile_updated_at: canonTime(iso(profile?.updated_at)),
    lessons,
    exams,
    srs,
  };
}

export function rowsFromSnapshot(userId: string, snap: ProgressSnapshot): {
  profile: Record<string, unknown>;
  lessons: Record<string, unknown>[];
  exams: Record<string, unknown>[];
  srs: Record<string, unknown>[];
} {
  return {
    profile: {
      user_id: userId,
      xp_total: snap.xp_total,
      hearts: snap.hearts,
      heart_clock: snap.heart_clock,
      streak: snap.streak,
      daily: snap.daily,
      daily_lessons: snap.daily_lessons,
      history: snap.history,
      errors: snap.errors,
      badges: snap.badges,
      settings: snap.settings,
      updated_at: snap.profile_updated_at,
    },
    lessons: Object.entries(snap.lessons).map(([slug, row]) => ({
      user_id: userId,
      slug,
      score: row.score,
      credited: row.credited,
      updated_at: row.updated_at,
    })),
    exams: Object.entries(snap.exams).map(([exam_id, row]) => ({
      user_id: userId,
      exam_id,
      best: row.best,
      passed: row.passed,
      attempts: row.attempts,
      retry_at: row.retry_at,
      updated_at: row.updated_at,
    })),
    srs: Object.entries(snap.srs).map(([card_id, row]) => ({
      user_id: userId,
      card_id,
      card: row.card,
      updated_at: row.updated_at,
    })),
  };
}
