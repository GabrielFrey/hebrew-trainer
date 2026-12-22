/**
 * Supabase Auth and PostgREST calls for progress sync.
 * No React Native imports. Sync is off unless both public env vars are set.
 */

export type CloudConfig = { url: string; key: string };

export type CloudSession = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user_id: string;
  email: string | null;
  anonymous: boolean;
};

export type HttpCall = {
  url: string;
  method: "GET" | "POST" | "PUT" | "PATCH";
  headers: Record<string, string>;
  body?: unknown;
};

export type HttpResult = { status: number; body: unknown };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Plain http only for a Supabase stack on this machine (npx supabase start), e.g. a simulator build.
const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;

/** https, or http to this machine only. */
export function secureCloudUrl(url: string): boolean {
  return url.startsWith("https://") || LOOPBACK.test(url);
}

export function readCloudConfig(env: Record<string, string | undefined>): CloudConfig | null {
  const url = (env.EXPO_PUBLIC_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = (env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url || !key) return null;
  if (!secureCloudUrl(url)) return null;
  return { url, key };
}

export function validEmail(value: string): boolean {
  const email = value.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function authHeaders(config: CloudConfig, access?: string): Record<string, string> {
  return {
    apikey: config.key,
    Authorization: `Bearer ${access || config.key}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

export function anonymousSignupRequest(config: CloudConfig): HttpCall {
  return { url: `${config.url}/auth/v1/signup`, method: "POST", headers: authHeaders(config), body: {} };
}

/** Ends this session on the server. `scope=local` leaves the account's other phones signed in. */
export function logoutRequest(config: CloudConfig, access: string): HttpCall {
  return { url: `${config.url}/auth/v1/logout?scope=local`, method: "POST", headers: authHeaders(config, access), body: {} };
}

export function refreshRequest(config: CloudConfig, refreshToken: string): HttpCall {
  return {
    url: `${config.url}/auth/v1/token?grant_type=refresh_token`,
    method: "POST",
    headers: authHeaders(config),
    body: { refresh_token: refreshToken },
  };
}

/** Attach an email to the anonymous user so the same id can be restored later. */
export function linkEmailRequest(config: CloudConfig, access: string, email: string, uiLang?: string): HttpCall {
  return {
    url: `${config.url}/auth/v1/user`,
    method: "PUT",
    headers: authHeaders(config, access),
    // The interface language picks the language of the confirmation email (see supabase/templates).
    body: uiLang ? { email: email.trim(), data: { ui_language: uiLang } } : { email: email.trim() },
  };
}

/** Ask for a code when the email already belongs to a progress account. */
export function emailOtpRequest(config: CloudConfig, email: string): HttpCall {
  return {
    url: `${config.url}/auth/v1/otp`,
    method: "POST",
    headers: authHeaders(config),
    body: { email: email.trim(), create_user: false },
  };
}

export function verifyEmailRequest(config: CloudConfig, email: string, token: string, type: string): HttpCall {
  return {
    url: `${config.url}/auth/v1/verify`,
    method: "POST",
    headers: authHeaders(config),
    body: { type, email: email.trim(), token: token.trim() },
  };
}

/**
 * What a PUT /auth/v1/user with a new email led to:
 * linked  - the email is already the account's (projects without email confirmation);
 * pending - Supabase sent a code to the new address; it becomes the account's after /verify (type email_change);
 * otp     - the email belongs to another account: ask for a sign-in code instead.
 */
export function emailStepAfterUpdate(status: number, body?: unknown, email?: string): "linked" | "pending" | "otp" | "failed" {
  if (status >= 200 && status < 300) {
    const user = asRecord(body);
    const current = typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
    const wanted = (email || "").trim().toLowerCase();
    return !wanted || current === wanted ? "linked" : "pending";
  }
  const text = typeof body === "string" ? body : JSON.stringify(body ?? "");
  if (status === 422 || status === 409 || text.includes("email_exists") || text.includes("already")) return "otp";
  return "failed";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function parseCloudSession(body: unknown, nowMs: number): CloudSession | null {
  const root = asRecord(body);
  if (!root) return null;
  const session = asRecord(root.session) || root;
  const user = asRecord(root.user) || asRecord(session.user);
  const access = typeof session.access_token === "string" ? session.access_token : "";
  const refresh = typeof session.refresh_token === "string" ? session.refresh_token : "";
  const userId = typeof user?.id === "string" ? user.id : typeof session.user_id === "string" ? session.user_id : "";
  if (!access || !refresh || !UUID.test(userId)) return null;
  let expiresAt = 0;
  if (typeof session.expires_at === "number" && Number.isFinite(session.expires_at)) expiresAt = session.expires_at;
  else if (typeof session.expires_at === "string") expiresAt = Math.floor(Date.parse(session.expires_at) / 1000);
  else if (typeof session.expires_in === "number" && Number.isFinite(session.expires_in)) expiresAt = Math.floor(nowMs / 1000) + session.expires_in;
  if (!expiresAt) expiresAt = Math.floor(nowMs / 1000) + 3600;
  const email = typeof user?.email === "string" && user.email ? user.email : null;
  return {
    access_token: access,
    refresh_token: refresh,
    expires_at: expiresAt,
    user_id: userId,
    email,
    anonymous: user?.is_anonymous !== false && !email,
  };
}

function dataHeaders(config: CloudConfig, access: string, range: boolean): Record<string, string> {
  return {
    ...authHeaders(config, access),
    Prefer: "resolution=merge-duplicates,return=minimal",
    ...(range ? { Range: "0-9999" } : {}),
  };
}

export function pullRequests(config: CloudConfig, access: string, userId: string): HttpCall[] {
  const filter = `user_id=eq.${userId}`;
  const headers = dataHeaders(config, access, true);
  return [
    { url: `${config.url}/rest/v1/progress_profile?select=*&${filter}`, method: "GET", headers },
    { url: `${config.url}/rest/v1/progress_lessons?select=*&${filter}`, method: "GET", headers },
    { url: `${config.url}/rest/v1/progress_exams?select=*&${filter}`, method: "GET", headers },
    { url: `${config.url}/rest/v1/progress_srs?select=*&${filter}`, method: "GET", headers },
  ];
}

/** The list tables read page by page: the server returns at most 1000 rows per request, whatever Range asks. */
export const PULL_PAGED = [
  { table: "progress_lessons", key: "slug" },
  { table: "progress_exams", key: "exam_id" },
  { table: "progress_srs", key: "card_id" },
] as const;

export const PULL_PAGE = 1000;

/** One page of a list table, in a fixed order so pages never overlap or skip rows. */
export function pullPageRequest(config: CloudConfig, access: string, userId: string, table: (typeof PULL_PAGED)[number], offset: number): HttpCall {
  return {
    url: `${config.url}/rest/v1/${table.table}?select=*&user_id=eq.${userId}&order=${table.key}.asc&limit=${PULL_PAGE}&offset=${offset}`,
    method: "GET",
    headers: authHeaders(config, access),
  };
}

export function pushRequests(config: CloudConfig, access: string, userId: string, rows: {
  profile: Record<string, unknown>;
  lessons: Record<string, unknown>[];
  exams: Record<string, unknown>[];
  srs: Record<string, unknown>[];
}): HttpCall[] {
  const headers = dataHeaders(config, access, false);
  const calls: HttpCall[] = [
    { url: `${config.url}/rest/v1/progress_profile?on_conflict=user_id`, method: "POST", headers, body: rows.profile },
  ];
  if (rows.lessons.length) {
    calls.push({ url: `${config.url}/rest/v1/progress_lessons?on_conflict=user_id,slug`, method: "POST", headers, body: rows.lessons });
  }
  if (rows.exams.length) {
    calls.push({ url: `${config.url}/rest/v1/progress_exams?on_conflict=user_id,exam_id`, method: "POST", headers, body: rows.exams });
  }
  if (rows.srs.length) {
    calls.push({ url: `${config.url}/rest/v1/progress_srs?on_conflict=user_id,card_id`, method: "POST", headers, body: rows.srs });
  }
  return calls;
}

/** XP given by the app, for the league. A row already on the server is left as it is. */
export function xpRequest(config: CloudConfig, access: string, userId: string, gains: { id: string; xp: number; at: string }[]): HttpCall {
  return {
    url: `${config.url}/rest/v1/progress_xp?on_conflict=user_id,gain_id`,
    method: "POST",
    headers: { ...authHeaders(config, access), Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: gains.map((gain) => ({ user_id: userId, gain_id: gain.id, xp: gain.xp, earned_at: gain.at })),
  };
}

export async function sendCall(call: HttpCall, fetchImpl: (url: string, init: RequestInit) => Promise<HttpResult>): Promise<HttpResult> {
  return fetchImpl(call.url, {
    method: call.method,
    headers: call.headers,
    body: call.body === undefined ? undefined : JSON.stringify(call.body),
  });
}

/** The server no longer knows the user in this session's token (account deleted elsewhere). */
export function cloudUserGone(status: number, body: unknown): boolean {
  if (status !== 401 && status !== 403) return false;
  const text = JSON.stringify(body || "").toLowerCase();
  return text.includes("user_not_found") || text.includes("does not exist");
}
