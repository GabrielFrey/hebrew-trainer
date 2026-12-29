/**
 * Local reminders only. This module never asks for permission.
 * `requestPermission` runs only after the learner turns a reminder on.
 * Remote push for social events lives in lib/push.ts (asked only from Account → Notifications).
 */
import { Platform } from "react-native";
import { flag } from "./flags";
import { setReminderScheduler } from "./reminders";
import { streakAtRisk } from "./reminders-core";

const DAILY_ID = "biti-daily";
const NUDGE_ID = "biti-streak-nudge";

type NotificationsModule = typeof import("expo-notifications");

async function notifications(): Promise<NotificationsModule | null> {
  if (Platform.OS === "web") return null;
  try {
    return await import("expo-notifications");
  } catch {
    return null;
  }
}

export function registerLocalReminders(): void {
  if (Platform.OS === "web") return;
  void notifications().then((Notifications) => {
    if (!Notifications) return;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    setReminderScheduler({
      async requestPermission() {
        const current = await Notifications.getPermissionsAsync();
        if (current.granted) return true;
        if (current.canAskAgain === false) return false;
        const asked = await Notifications.requestPermissionsAsync();
        return asked.granted === true;
      },
      async cancelAll() {
        await Notifications.cancelScheduledNotificationAsync(DAILY_ID).catch(() => undefined);
        await Notifications.cancelScheduledNotificationAsync(NUDGE_ID).catch(() => undefined);
      },
      async scheduleDaily(hour, minute, title, body) {
        await Notifications.scheduleNotificationAsync({
          identifier: DAILY_ID,
          content: { title, body },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute },
        });
      },
    });
  });
}

let nudgeChecked = "";

/**
 * Evening nudge when the streak is still open. Reads the existing permission and does not ask.
 * Skipped when the daily reminder is already set for that same minute.
 */
export async function considerStreakNudge(opts: {
  studiedToday: boolean;
  minutesNow: number;
  nudgeAtMinutes: number;
  dailyMinute: number | null;
  title: string;
  body: string;
}): Promise<void> {
  if (!streakAtRisk({ flagOn: flag("reminders"), studiedToday: opts.studiedToday, minutesNow: opts.minutesNow, nudgeAtMinutes: opts.nudgeAtMinutes })) return;
  if (opts.dailyMinute != null && opts.dailyMinute === opts.nudgeAtMinutes) return;
  // Learn calls this on every visit. The permission read waits for an answer from iOS in the queue that also saves
  // progress, so it runs once a day, and again when the reminder or the language changes.
  const key = `${new Date().toDateString()}|${opts.dailyMinute}|${opts.title}`;
  if (nudgeChecked === key) return;
  const Notifications = await notifications();
  if (!Notifications) return;
  const current = await Notifications.getPermissionsAsync();
  nudgeChecked = key;
  if (!current.granted) return;
  const hour = Math.floor(opts.nudgeAtMinutes / 60);
  const minute = opts.nudgeAtMinutes % 60;
  await Notifications.scheduleNotificationAsync({
    identifier: NUDGE_ID,
    content: { title: opts.title, body: opts.body },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute },
  }).catch(() => undefined);
}
