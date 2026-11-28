/**
 * When a daily reminder may be offered. Pure: the native scheduler stays behind `setReminderScheduler`.
 * 1.0 does not link expo-notifications, so the iOS build has no push entitlement until that module is added.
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
