/**
 * Supabase calls for push notifications (stage 7). Pure builders and parsers for the Node tests.
 * The phone only saves its APNs token and the kinds it wants; the server writes and sends the texts.
 */
import type { CloudConfig, CloudSession } from "./cloud-api.ts";
import { rpc } from "./friends-api.ts";
import type { UiLang } from "./i18n.ts";

export const PUSH_KINDS = ["friends", "challenges", "leagues", "events"] as const;
export type PushKindSetting = (typeof PUSH_KINDS)[number];
export type PushSettings = Record<PushKindSetting, boolean> & { devices: number };

/** APNs device tokens are hex; anything else is not sent. */
export function cleanApnsToken(token: unknown): string | null {
  if (typeof token !== "string") return null;
  const hex = token.replace(/[<>\s]/g, "").toLowerCase();
  return /^[0-9a-f]{64,200}$/.test(hex) ? hex : null;
}

export const pushRegisterRequest = (c: CloudConfig, s: CloudSession, token: string, lang: UiLang, sandbox: boolean) =>
  rpc(c, s, "push_register", { p_token: token, p_lang: lang, p_sandbox: sandbox });
export const pushUnregisterRequest = (c: CloudConfig, s: CloudSession, token: string) => rpc(c, s, "push_unregister", { p_token: token });
export const pushSettingsRequest = (c: CloudConfig, s: CloudSession) => rpc(c, s, "push_settings_get");
export const pushSettingsSaveRequest = (c: CloudConfig, s: CloudSession, settings: Record<PushKindSetting, boolean>) =>
  rpc(c, s, "push_settings_set", { p_friends: settings.friends, p_challenges: settings.challenges, p_leagues: settings.leagues, p_events: settings.events });

export function parsePushSettings(value: unknown): PushSettings {
  const row = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return {
    friends: row.friends !== false,
    challenges: row.challenges !== false,
    leagues: row.leagues !== false,
    events: row.events !== false,
    devices: typeof row.devices === "number" ? row.devices : 0,
  };
}

/** Where a tapped notification leads: only the app's own friends and league screens. */
export function pushRoute(data: unknown): "/friends" | "/league" | null {
  const url = data && typeof data === "object" ? (data as Record<string, unknown>).url : null;
  if (url === "biti://friends") return "/friends";
  if (url === "biti://league") return "/league";
  return null;
}
