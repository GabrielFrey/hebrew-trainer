/**
 * Push notifications on the phone. Permission is asked only when the learner turns notifications on
 * (Account → Notifications). On later launches the token is refreshed quietly if permission was given.
 */
import { router } from "expo-router";
import { Platform } from "react-native";
import type { CloudConfig, CloudSession } from "./cloud-api.ts";
import { cloudCall, cloudRegistered, socialCloud } from "./progress-cloud";
import { cleanApnsToken, parsePushSettings, pushRegisterRequest, pushRoute, pushSettingsRequest, pushSettingsSaveRequest, pushUnregisterRequest, type PushKindSetting, type PushSettings } from "./push-api";
import type { UiLang } from "./i18n";
import { whenFirstScreen } from "./launch";
import { loadSession } from "./session";

type NotificationsModule = typeof import("expo-notifications");

async function notifications(): Promise<NotificationsModule | null> {
  if (Platform.OS !== "ios") return null;
  try {
    return await import("expo-notifications");
  } catch {
    return null;
  }
}

export type PushPermission = "granted" | "undetermined" | "denied" | "unavailable";

export async function pushPermission(): Promise<PushPermission> {
  const N = await notifications();
  if (!N) return "unavailable";
  const p = await N.getPermissionsAsync();
  if (p.granted) return "granted";
  return p.canAskAgain === false ? "denied" : "undetermined";
}

async function register(N: NotificationsModule, lang: UiLang): Promise<boolean> {
  const ctx = await socialCloud();
  if (!ctx || ctx.cloud.anonymous) return false;
  const token = cleanApnsToken((await N.getDevicePushTokenAsync()).data);
  if (!token) return false;
  const res = await cloudCall(pushRegisterRequest(ctx.config, ctx.cloud, token, lang, __DEV__));
  return res.status >= 200 && res.status < 300;
}

/** Sign-out: notifications for the account being left stop coming to this phone. */
export async function unregisterPush(config: CloudConfig, cloud: CloudSession): Promise<void> {
  if (cloud.anonymous) return;
  const N = await notifications();
  if (!N || (await pushPermission()) !== "granted") return;
  const token = cleanApnsToken((await N.getDevicePushTokenAsync()).data);
  if (token) await cloudCall(pushUnregisterRequest(config, cloud, token));
}

/** Ask for permission (once, from a button) and save this phone's token. */
export async function enablePush(lang: UiLang): Promise<PushPermission> {
  const N = await notifications();
  if (!N) return "unavailable";
  let state = await pushPermission();
  if (state === "undetermined") {
    const asked = await N.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
    state = asked.granted ? "granted" : "denied";
  }
  if (state === "granted") await register(N, lang).catch(() => false);
  return state;
}

export async function loadPushSettings(): Promise<PushSettings | null> {
  const ctx = await socialCloud();
  if (!ctx || ctx.cloud.anonymous) return null;
  const res = await cloudCall(pushSettingsRequest(ctx.config, ctx.cloud));
  return res.status >= 200 && res.status < 300 ? parsePushSettings(res.body) : null;
}

export async function savePushSettings(settings: Record<PushKindSetting, boolean>): Promise<boolean> {
  const ctx = await socialCloud();
  if (!ctx || ctx.cloud.anonymous) return false;
  const res = await cloudCall(pushSettingsSaveRequest(ctx.config, ctx.cloud, settings));
  return res.status >= 200 && res.status < 300;
}

let started = false;

/** Once per launch, off the first frame: open the right screen on a tap, refresh the token if allowed. */
export function startPush(): void {
  if (started || Platform.OS !== "ios") return;
  started = true;
  whenFirstScreen(() => setTimeout(() => {
    void (async () => {
      const N = await notifications();
      if (!N) return;
      N.addNotificationResponseReceivedListener((response) => {
        const route = pushRoute(response.notification.request.content.data);
        if (route) router.push(route);
      });
      const last = await N.getLastNotificationResponseAsync().catch(() => null);
      const first = last ? pushRoute(last.notification.request.content.data) : null;
      if (first) router.push(first);
      if (!(await cloudRegistered()) || (await pushPermission()) !== "granted") return;
      const lang = ((await loadSession())?.user?.ui_language || "en") as UiLang;
      await register(N, lang).catch(() => false);
    })();
  }, 1500), 10000);
}
