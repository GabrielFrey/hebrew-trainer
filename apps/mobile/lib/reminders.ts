/**
 * Daily study reminder (feature flag `reminders`, OFF in 1.0).
 *
 * 1.0 ships without a notifications module on purpose: expo-notifications adds a push entitlement
 * to the iOS build. Ask for permission only after the third finished lesson (`shouldAskReminderPermission`
 * in `reminders-core.ts`), never at launch, and use `streakAtRisk` for the evening nudge.
 * To turn reminders on, install it (`npx expo install expo-notifications`) and
 * register an adapter at startup:
 *
 *   import * as Notifications from "expo-notifications";
 *   setReminderScheduler({
 *     requestPermission: async () => (await Notifications.requestPermissionsAsync()).granted,
 *     cancelAll: () => Notifications.cancelAllScheduledNotificationsAsync(),
 *     scheduleDaily: (hour, minute, title, body) =>
 *       Notifications.scheduleNotificationAsync({
 *         content: { title, body },
 *         trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute },
 *       }).then(() => undefined),
 *   });
 *
 * Everything is local to the device; nothing is sent to a server.
 */
import { flag } from "./flags";
import { t, type UiLang } from "./i18n";

export type ReminderScheduler = {
  requestPermission(): Promise<boolean>;
  cancelAll(): Promise<void>;
  scheduleDaily(hour: number, minute: number, title: string, body: string): Promise<void>;
};

let scheduler: ReminderScheduler | null = null;

export function setReminderScheduler(next: ReminderScheduler | null) {
  scheduler = next;
}

/** True when the flag is on and a notifications adapter is registered. */
export function remindersAvailable(): boolean {
  return flag("reminders") && scheduler !== null;
}

/** Schedule (hour 0–23) or cancel (null) the daily reminder. Returns false if not allowed or unavailable. */
export async function applyReminder(hour: number | null, lang: UiLang): Promise<boolean> {
  if (!remindersAvailable() || !scheduler) return false;
  await scheduler.cancelAll();
  if (hour === null) return true;
  if (!(await scheduler.requestPermission())) return false;
  await scheduler.scheduleDaily(hour, 0, t(lang, "reminders.title"), t(lang, "reminders.body"));
  return true;
}
