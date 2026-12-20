/**
 * Supabase calls for the social profile. Pure request builders and parsers, no React Native imports,
 * so they run in the Node tests the same way as progress sync.
 */
import type { CloudConfig, CloudSession, HttpCall } from "./cloud-api.ts";
import type { UiLang } from "./i18n.ts";

export type SocialProfile = {
  user_id: string;
  handle: string;
  display_name: string;
  avatar: string;
  ui_lang: UiLang;
  course_id: string;
  league_tier: number;
  time_zone: string;
};

export type ProfileDraft = Pick<SocialProfile, "handle" | "display_name" | "avatar" | "ui_lang" | "course_id"> & { time_zone?: string };

export const HANDLE_RULE = /^[A-Za-z0-9_]{3,20}$/;
export const NAME_MAX = 40;

/** The avatar ids the server accepts: Biti in one of its outfits, or plain Biti. */
export const AVATARS = ["biti", "cap", "scarf", "glasses", "crown", "medal", "bowtie", "headphones", "beret", "shades", "gradcap", "wizard", "halo", "laurel", "stars", "jewelcrown"] as const;
export type AvatarId = (typeof AVATARS)[number];

export function isAvatarId(value: unknown): value is AvatarId {
  return typeof value === "string" && (AVATARS as readonly string[]).includes(value);
}

export type HandleProblem = "short" | "long" | "chars" | null;

/** Same rule as the database check, so the form explains the problem before the server refuses. */
export function handleProblem(value: string): HandleProblem {
  const v = value.trim();
  if (v.length < 3) return "short";
  if (v.length > 20) return "long";
  if (!HANDLE_RULE.test(v)) return "chars";
  return null;
}

function headers(config: CloudConfig, access: string, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: config.key,
    Authorization: `Bearer ${access}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    ...extra,
  };
}

export function myProfileRequest(config: CloudConfig, cloud: CloudSession): HttpCall {
  return {
    url: `${config.url}/rest/v1/profiles?select=user_id,handle,display_name,avatar,ui_lang,course_id,league_tier,time_zone&user_id=eq.${cloud.user_id}`,
    method: "GET",
    headers: headers(config, cloud.access_token),
  };
}

/** The client may not write user_id on update, so a new profile is an insert and a change is a patch. */
export function saveProfileRequest(config: CloudConfig, cloud: CloudSession, draft: ProfileDraft, exists: boolean): HttpCall {
  const body: Record<string, unknown> = {
    handle: draft.handle.trim(),
    display_name: draft.display_name.trim().slice(0, NAME_MAX),
    avatar: draft.avatar,
    ui_lang: draft.ui_lang,
    course_id: draft.course_id,
    ...(draft.time_zone ? { time_zone: draft.time_zone } : {}),
  };
  if (exists) {
    return {
      url: `${config.url}/rest/v1/profiles?user_id=eq.${cloud.user_id}`,
      method: "PATCH",
      headers: headers(config, cloud.access_token, { Prefer: "return=representation" }),
      body,
    };
  }
  return {
    url: `${config.url}/rest/v1/profiles`,
    method: "POST",
    headers: headers(config, cloud.access_token, { Prefer: "return=representation" }),
    body: { ...body, user_id: cloud.user_id },
  };
}

export function handleAvailableRequest(config: CloudConfig, cloud: CloudSession, handle: string): HttpCall {
  return {
    url: `${config.url}/rest/v1/rpc/handle_available`,
    method: "POST",
    headers: headers(config, cloud.access_token),
    body: { p_handle: handle.trim() },
  };
}

export function deleteAccountRequest(config: CloudConfig, cloud: CloudSession): HttpCall {
  return {
    url: `${config.url}/rest/v1/rpc/delete_my_account`,
    method: "POST",
    headers: headers(config, cloud.access_token),
    body: {},
  };
}

/**
 * Sign in with an Apple identity token. With an anonymous session it links Apple to that same user,
 * so the id and all synced progress stay. Without one it signs in (a returning user on a new phone).
 */
export function appleTokenRequest(config: CloudConfig, idToken: string, rawNonce: string, linkTo?: CloudSession | null): HttpCall {
  const link = Boolean(linkTo && linkTo.anonymous);
  return {
    url: `${config.url}/auth/v1/token?grant_type=id_token`,
    method: "POST",
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${link && linkTo ? linkTo.access_token : config.key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: { provider: "apple", id_token: idToken, nonce: rawNonce, ...(link ? { link_identity: true } : {}) },
  };
}

/**
 * Linking Apple to this phone's guest user cannot work, but a plain Apple sign-in can: the Apple ID is
 * already another Biti user's identity, or its email belongs to a Biti account made with an email code
 * (Supabase then joins Apple to that account, since both emails are verified).
 */
export function appleAlreadyLinked(status: number, body: unknown): boolean {
  if (status < 400) return false;
  const text = JSON.stringify(body || "").toLowerCase();
  return (
    text.includes("identity_already_exists") ||
    text.includes("already linked") ||
    text.includes("identity is already") ||
    text.includes("email_exists") ||
    text.includes("already been registered")
  );
}

export type SaveProblem = "taken" | "reserved" | "offensive" | "invalid" | "anonymous" | "failed";

export function saveProblem(status: number, body: unknown): SaveProblem {
  const text = JSON.stringify(body || "").toLowerCase();
  if (text.includes("handle_reserved")) return "reserved";
  if (text.includes("name_not_allowed")) return "offensive";
  if (status === 409 || text.includes("23505") || text.includes("duplicate")) return "taken";
  if (text.includes("23514") || text.includes("check constraint")) return "invalid";
  if (status === 401 || status === 403 || text.includes("42501") || text.includes("row-level security")) return "anonymous";
  return "failed";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function parseProfile(body: unknown): SocialProfile | null {
  const row = asRecord(Array.isArray(body) ? body[0] : body);
  if (!row || typeof row.user_id !== "string" || typeof row.handle !== "string") return null;
  return {
    user_id: row.user_id,
    handle: row.handle,
    display_name: typeof row.display_name === "string" ? row.display_name : "",
    avatar: isAvatarId(row.avatar) ? row.avatar : "biti",
    ui_lang: (typeof row.ui_lang === "string" ? row.ui_lang : "en") as UiLang,
    course_id: typeof row.course_id === "string" ? row.course_id : "he-en",
    league_tier: typeof row.league_tier === "number" ? row.league_tier : 1,
    time_zone: typeof row.time_zone === "string" ? row.time_zone : "Asia/Jerusalem",
  };
}

/** The server function that keeps and revokes the Sign in with Apple token (App Store guideline 5.1.1(v)). */
function appleFunction(config: CloudConfig, cloud: CloudSession, body: Record<string, unknown>): HttpCall {
  return { url: `${config.url}/functions/v1/apple-token`, method: "POST", headers: headers(config, cloud.access_token), body };
}

/** Right after a Sign in with Apple: the one-time code becomes a refresh token kept on the server only. */
export const appleCodeSaveRequest = (config: CloudConfig, cloud: CloudSession, code: string) => appleFunction(config, cloud, { action: "save", code });

/** Before deleting the account. `code` is sent only when the server has no token for an Apple account yet. */
export const appleRevokeRequest = (config: CloudConfig, cloud: CloudSession, code?: string) => appleFunction(config, cloud, code ? { action: "revoke", code } : { action: "revoke" });

/**
 * "done": revoked, or there was nothing to revoke. "needs_apple": an Apple account whose token the server
 * does not have (it signed in before the token was kept): ask Apple once more. "unavailable": the function
 * did not answer; the account is still deleted, as the learner asked.
 */
export type AppleRevoke = "done" | "needs_apple" | "unavailable";

export function appleRevokeResult(status: number, body: unknown): AppleRevoke {
  const row = asRecord(body);
  if (status >= 200 && status < 300) return row?.needs_apple === true ? "needs_apple" : "done";
  return "unavailable";
}
