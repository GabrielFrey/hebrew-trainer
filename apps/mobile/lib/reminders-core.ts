/**
 * When a daily reminder may be offered. Pure: the native scheduler stays behind `setReminderScheduler`.
 * The store build links expo-notifications with remote push off. Permission is still not requested here.
 */

/** Finished lessons required before the permission prompt. Never ask at launch. */
export const REMINDER_PROMPT_AFTER_LESSONS = 3;

export function shouldAskReminderPermission(opts: {
  flagOn: boolean;
  adapterReady: boolean;
  lessonsDone: number;
  alreadyAsked: boolean;
}): boolean {
  return opts.flagOn && opts.adapterReady && !opts.alreadyAsked && opts.lessonsDone >= REMINDER_PROMPT_AFTER_LESSONS;
}

/** Minutes from local midnight, or null when the clock time is not a real hour and minute. */
export function reminderMinute(hour: number, minute: number): number | null {
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

/**
 * Evening nudge: the flag is on, nothing was studied today, and local time is at or past the chosen minute.
 * The caller schedules one local notification; nothing is sent to a server.
 */
export function streakAtRisk(opts: {
  flagOn: boolean;
  studiedToday: boolean;
  minutesNow: number;
  nudgeAtMinutes: number;
}): boolean {
  if (!opts.flagOn || opts.studiedToday) return false;
  if (!Number.isFinite(opts.minutesNow) || !Number.isFinite(opts.nudgeAtMinutes)) return false;
  const now = ((Math.trunc(opts.minutesNow) % 1440) + 1440) % 1440;
  const at = Math.min(1439, Math.max(0, Math.trunc(opts.nudgeAtMinutes)));
  return now >= at;
}

/** Lessons needed before the reminder follows the learner's own habit. */
export const USUAL_HOUR_MIN_SAMPLES = 5;
export const DEFAULT_REMINDER_HOUR = 19;

/** Count one finished lesson in the hour-of-day histogram (24 slots). */
export function recordStudyHour(hist: number[] | undefined, hour: number): number[] {
  const out = Array.from({ length: 24 }, (_, i) => (hist && Number.isFinite(hist[i]) ? Math.max(0, Math.trunc(hist[i])) : 0));
  if (Number.isInteger(hour) && hour >= 0 && hour <= 23) out[hour] += 1;
  return out;
}

/**
 * The hour the learner most often finishes lessons, or `fallback` until there are enough samples.
 * Ties go to the later hour, so an evening habit wins over a one-off morning lesson.
 */
export function usualStudyHour(hist: number[] | undefined, fallback = DEFAULT_REMINDER_HOUR): number {
  if (!hist) return fallback;
  const total = hist.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  if (total < USUAL_HOUR_MIN_SAMPLES) return fallback;
  let best = fallback;
  let top = -1;
  for (let h = 0; h < 24; h++) {
    const n = hist[h] || 0;
    if (n >= top && n > 0) {
      top = n;
      best = h;
    }
  }
  return best;
}
