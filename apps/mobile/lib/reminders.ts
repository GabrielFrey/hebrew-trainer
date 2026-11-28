/**
 * Daily study reminder (feature flag `reminders`, on in the first store build).
 *
 * Permission is requested only when the learner turns the reminder on: from the card after the
 * third finished lesson, or from the Profile switch. Nothing in app startup calls requestPermission.
 * The native adapter is registered from `lib/notifications.ts`. Everything stays on the device.
 */
import { flag } from "./flags";
import { t, type UiLang } from "./i18n";
import { reminderMinute } from "./reminders-core";

export type ReminderScheduler = {
  requestPermission(): Promise<boolean>;
  cancelAll(): Promise<void>;
  scheduleDaily(hour: number, minute: number, title: string, body: string): Promise<void>;
};

let scheduler: ReminderScheduler | null = null;
const readyListeners = new Set<() => void>();

export function setReminderScheduler(next: ReminderScheduler | null) {
  scheduler = next;
  readyListeners.forEach((listener) => listener());
}

export function onRemindersReady(listener: () => void): () => void {
  readyListeners.add(listener);
  return () => readyListeners.delete(listener);
}

/** True when the flag is on and a notifications adapter is registered. */
export function remindersAvailable(): boolean {
  return flag("reminders") && scheduler !== null;
}

/** Schedule a local daily reminder, or cancel it when hour is null. Permission is requested only when scheduling. */
export async function applyReminder(hour: number | null, lang: UiLang, minute = 0): Promise<boolean> {
  if (!remindersAvailable() || !scheduler) return false;
  await scheduler.cancelAll();
  if (hour === null) return true;
  const when = reminderMinute(hour, minute);
  if (when === null) return false;
  if (!(await scheduler.requestPermission())) return false;
  await scheduler.scheduleDaily(Math.floor(when / 60), when % 60, t(lang, "reminders.title"), t(lang, "reminders.body"));
  return true;
}
