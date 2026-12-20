/**
 * apple-token: keeps the Sign in with Apple refresh token and revokes it before an account is deleted
 * (App Store guideline 5.1.1(v)). Called by the app with the user's own session (JWT verified).
 *   { action: "save", code }   after Sign in with Apple: swap the one-time code for a refresh token, store it.
 *   { action: "revoke", code? } before delete_my_account: revoke at Apple and forget the token.
 *     Replies { needs_apple: true } for an Apple account with no stored token and no code.
 * Secrets: APPLE_SIWA_KEY (the Sign in with Apple .p8 contents), APPLE_SIWA_KEY_ID, APPLE_TEAM_ID,
 * APPLE_CLIENT_ID (the bundle id). Without them it answers 503 and the app deletes the account anyway.
 */
import { APPLE_REVOKE_URL, APPLE_TOKEN_URL, base64url, clientSecretParts, formBody, readRequest, revokePlan, signedInWithApple } from "./core.ts";

const env = (name: string) => Deno.env.get(name) ?? "";
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function clientSecret(): Promise<string> {
  const pem = env("APPLE_SIWA_KEY").replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const unsigned = clientSecretParts(env("APPLE_SIWA_KEY_ID"), env("APPLE_TEAM_ID"), env("APPLE_CLIENT_ID"), Math.floor(Date.now() / 1000));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned)));
  return `${unsigned}.${base64url(sig)}`;
}

async function apple(url: string, fields: Record<string, string>): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formBody({ client_id: env("APPLE_CLIENT_ID"), client_secret: await clientSecret(), ...fields }),
  });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = {};
  }
  return { ok: res.ok, body };
}

/** The refresh token for a fresh one-time code, or null. */
async function exchange(code: string): Promise<string | null> {
  const res = await apple(APPLE_TOKEN_URL, { grant_type: "authorization_code", code });
  return res.ok && typeof res.body.refresh_token === "string" ? res.body.refresh_token : null;
}

async function table(method: "GET" | "POST" | "DELETE", query: string, body?: unknown): Promise<unknown> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/apple_tokens${query}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`apple_tokens ${method}: ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method" });
  if (!env("APPLE_SIWA_KEY") || !env("APPLE_SIWA_KEY_ID") || !env("APPLE_TEAM_ID") || !env("APPLE_CLIENT_ID")) return json(503, { error: "not_configured" });
  const who = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, {
    headers: { apikey: env("SUPABASE_ANON_KEY"), Authorization: req.headers.get("Authorization") ?? "" },
  });
  if (!who.ok) return json(401, { error: "session" });
  const user = await who.json();
  const uid = typeof user?.id === "string" ? user.id : "";
  if (!uid) return json(401, { error: "session" });
  const ask = readRequest(await req.json().catch(() => null));
  if (!ask) return json(400, { error: "request" });
  const row = `?user_id=eq.${encodeURIComponent(uid)}`;

  if (ask.action === "save") {
    const token = await exchange(ask.code!);
    if (!token) return json(400, { error: "code" });
    await table("POST", "?on_conflict=user_id", { user_id: uid, refresh_token: token, updated_at: new Date().toISOString() });
    return json(200, { saved: true });
  }

  const stored = ((await table("GET", `${row}&select=refresh_token`)) as { refresh_token: string }[] | null)?.[0]?.refresh_token ?? null;
  const plan = revokePlan(Boolean(stored), Boolean(ask.code), signedInWithApple(user));
  if (plan === "ask") return json(200, { needs_apple: true });
  if (plan === "none") return json(200, { revoked: false });
  const token = plan === "token" ? stored : await exchange(ask.code!);
  if (!token) return json(200, { revoked: false });
  const res = await apple(APPLE_REVOKE_URL, { token, token_type_hint: "refresh_token" });
  if (res.ok) await table("DELETE", row);
  return json(200, { revoked: res.ok });
});
