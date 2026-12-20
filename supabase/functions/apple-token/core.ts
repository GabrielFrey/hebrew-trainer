/** Pure parts of the apple-token function, shared with the unit tests (no Deno APIs). */

export type AppleAction = "save" | "revoke";

export type AppleRequest = { action: AppleAction; code: string | null };

/** The body the app sends; null for anything else. */
export function readRequest(body: unknown): AppleRequest | null {
  if (!body || typeof body !== "object") return null;
  const row = body as Record<string, unknown>;
  if (row.action !== "save" && row.action !== "revoke") return null;
  const code = typeof row.code === "string" && /^[A-Za-z0-9._-]{8,512}$/.test(row.code) ? row.code : null;
  if (row.action === "save" && !code) return null;
  return { action: row.action, code };
}

/** True when the Supabase user signed in with Apple (`/auth/v1/user`). */
export function signedInWithApple(user: unknown): boolean {
  if (!user || typeof user !== "object") return false;
  const row = user as { app_metadata?: { providers?: unknown }; identities?: unknown };
  const providers = Array.isArray(row.app_metadata?.providers) ? row.app_metadata.providers : [];
  if (providers.includes("apple")) return true;
  return Array.isArray(row.identities) && row.identities.some((id) => (id as { provider?: unknown })?.provider === "apple");
}

/**
 * What revoke does. "token": revoke the stored refresh token. "code": swap the fresh code for a token and
 * revoke that. "ask": an Apple account with nothing to revoke, the app asks Apple once more. "none": not
 * an Apple account.
 */
export function revokePlan(storedToken: boolean, code: boolean, apple: boolean): "token" | "code" | "ask" | "none" {
  if (storedToken) return "token";
  if (code) return "code";
  return apple ? "ask" : "none";
}

export function base64url(bytes: Uint8Array | string): string {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let bin = "";
  for (const b of raw) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Header and claims of the client secret Apple asks for; the caller signs `${header}.${claims}` with ES256. */
export function clientSecretParts(keyId: string, teamId: string, clientId: string, nowSeconds: number): string {
  const header = { alg: "ES256", kid: keyId };
  // Apple accepts up to six months; five minutes is enough for one request.
  const claims = { iss: teamId, iat: nowSeconds, exp: nowSeconds + 300, aud: "https://appleid.apple.com", sub: clientId };
  return `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
}

export function formBody(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

export const APPLE_TOKEN_URL = "https://appleid.apple.com/auth/token";
export const APPLE_REVOKE_URL = "https://appleid.apple.com/auth/revoke";
