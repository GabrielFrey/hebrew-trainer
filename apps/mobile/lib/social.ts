/**
 * Device glue for the social profile: reads the stored cloud session, talks to Supabase,
 * and runs Sign in with Apple. Every call returns a plain result; the screens map it to text.
 */
import { Platform } from "react-native";
import { parseCloudSession } from "./cloud-api";
import { adoptCloudSession, cloudCall, cloudConfig, cloudPaused, cloudRegistered, cloudSyncAvailable, forgetCloud, setCloudPaused, socialCloud, syncProgressNow } from "./progress-cloud";
import { loadSession } from "./session";
import { kvGet, kvSet } from "./storage";
import {
  appleAlreadyLinked,
  appleCodeSaveRequest,
  appleRevokeRequest,
  appleRevokeResult,
  appleTokenRequest,
  deleteAccountRequest,
  handleAvailableRequest,
  myProfileRequest,
  parseProfile,
  saveProblem,
  saveProfileRequest,
  type ProfileDraft,
  type SaveProblem,
  type SocialProfile,
} from "./social-api";

let known: { handle: string } | null = null;

/** The nickname seen last on this run, for the Profile card. No network on the tab itself. */
export function knownHandle(): string | null {
  return known?.handle ?? null;
}

export function forgetKnownHandle(): void {
  known = null;
}

export type AccountState =
  | { kind: "off" }
  /** A guest deleted the cloud copy; nothing is copied until they turn it back on. */
  | { kind: "paused" }
  | { kind: "offline" }
  | { kind: "guest" }
  | { kind: "member"; email: string | null; profile: SocialProfile | null };

const ok = (status: number) => status >= 200 && status < 300;

/** Who this phone is in the cloud, and the profile if one was made. */
export async function loadAccount(): Promise<AccountState> {
  if (await cloudPaused()) return { kind: "paused" };
  const ctx = await socialCloud();
  if (!ctx) return { kind: "off" };
  if (ctx.cloud.anonymous) return { kind: "guest" };
  const res = await cloudCall(myProfileRequest(ctx.config, ctx.cloud));
  if (res.status === 0) return { kind: "offline" };
  const profile = ok(res.status) ? parseProfile(res.body) : null;
  known = profile ? { handle: profile.handle } : null;
  return { kind: "member", email: ctx.cloud.email, profile };
}

export async function isHandleFree(handle: string): Promise<boolean | null> {
  const ctx = await socialCloud();
  if (!ctx) return null;
  const res = await cloudCall(handleAvailableRequest(ctx.config, ctx.cloud, handle));
  if (!ok(res.status)) return null;
  return res.body === true;
}

export async function saveProfile(draft: ProfileDraft, exists: boolean): Promise<{ profile: SocialProfile } | { problem: SaveProblem }> {
  const ctx = await socialCloud();
  if (!ctx) return { problem: "failed" };
  if (ctx.cloud.anonymous) return { problem: "anonymous" };
  const res = await cloudCall(saveProfileRequest(ctx.config, ctx.cloud, { ...draft, time_zone: draft.time_zone || deviceTimeZone() }, exists));
  if (ok(res.status)) {
    const profile = parseProfile(res.body);
    if (profile) {
      known = { handle: profile.handle };
      return { profile };
    }
  }
  return { problem: saveProblem(res.status, res.body) };
}

export type DeleteResult = "deleted" | "apple_cancelled" | "failed";

/**
 * Deletes the registered account. An Apple account first has its Sign in with Apple token revoked; when
 * the server has no token for it yet, Apple is asked once more. A guest deletes the cloud copy instead
 * (deleteCloudCopy).
 */
export async function deleteAccount(): Promise<DeleteResult> {
  const ctx = await socialCloud();
  if (!ctx) return "failed";
  const first = await cloudCall(appleRevokeRequest(ctx.config, ctx.cloud));
  if (first.status === 0) return "failed";
  if (appleRevokeResult(first.status, first.body) === "needs_apple") {
    const code = await appleCode();
    if (!code) return "apple_cancelled";
    await cloudCall(appleRevokeRequest(ctx.config, ctx.cloud, code));
  }
  const res = await cloudCall(deleteAccountRequest(ctx.config, ctx.cloud));
  if (!ok(res.status)) return "failed";
  await forgetCloud();
  known = null;
  return "deleted";
}

/** A guest's progress copy on the server goes, and the phone stops copying. Lessons on the phone stay. */
export async function deleteCloudCopy(): Promise<boolean> {
  const ctx = await socialCloud();
  if (!ctx || !ctx.cloud.anonymous) return false;
  const res = await cloudCall(deleteAccountRequest(ctx.config, ctx.cloud));
  if (!ok(res.status)) return false;
  await setCloudPaused(true);
  await forgetCloud();
  return true;
}

/** Copying starts again: a new guest copy is made from this phone's progress. */
export async function resumeCloud(): Promise<void> {
  await setCloudPaused(false);
  await syncProgressNow();
}

/** A fresh one-time code from Apple, for an account that signed in before codes were kept. Null when cancelled. */
async function appleCode(): Promise<string | null> {
  try {
    const Apple = await import("expo-apple-authentication");
    const credential = await Apple.signInAsync({ requestedScopes: [] });
    return credential.authorizationCode ?? null;
  } catch {
    return null;
  }
}

export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

export async function appleAvailable(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  try {
    const Apple = await import("expo-apple-authentication");
    return await Apple.isAvailableAsync();
  } catch {
    return false;
  }
}

export type AppleResult = "linked" | "restored" | "cancelled" | "failed";

/**
 * Apple returns an identity token for a SHA-256 of our nonce; Supabase checks the raw nonce against it.
 * An anonymous phone gets Apple linked to its own user, so nothing moves. If that Apple ID already
 * belongs to another Biti account, this phone signs in to that account and merges progress into it.
 */
export async function signInWithApple(): Promise<AppleResult> {
  const ctx = await socialCloud();
  if (!ctx) return "failed";
  let Apple: typeof import("expo-apple-authentication");
  let Crypto: typeof import("expo-crypto");
  try {
    Apple = await import("expo-apple-authentication");
    Crypto = await import("expo-crypto");
  } catch {
    return "failed";
  }
  const raw = Crypto.randomUUID() + Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  let token: string | null = null;
  let code: string | null = null;
  try {
    const credential = await Apple.signInAsync({
      requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
    token = credential.identityToken;
    code = credential.authorizationCode;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    return code === "ERR_REQUEST_CANCELED" ? "cancelled" : "failed";
  }
  if (!token) return "failed";
  const now = Date.now();
  if (ctx.cloud.anonymous) {
    const linked = await cloudCall(appleTokenRequest(ctx.config, token, raw, ctx.cloud));
    const session = ok(linked.status) ? parseCloudSession(linked.body, now) : null;
    if (session) {
      keepAppleCode(session, code);
      return (await adoptCloudSession({ ...session, anonymous: false })) ? "linked" : "failed";
    }
    if (!appleAlreadyLinked(linked.status, linked.body)) return "failed";
  }
  const signed = await cloudCall(appleTokenRequest(ctx.config, token, raw, null));
  const session = ok(signed.status) ? parseCloudSession(signed.body, now) : null;
  if (!session) return "failed";
  keepAppleCode(session, code);
  return (await adoptCloudSession({ ...session, anonymous: false })) ? "restored" : "failed";
}

/** In the background: the code is single-use and short-lived, and a failure only means Apple is asked again at deletion. */
function keepAppleCode(session: ReturnType<typeof parseCloudSession>, code: string | null): void {
  const config = cloudConfig();
  if (!session || !code || !config) return;
  void cloudCall(appleCodeSaveRequest(config, session, code));
}

const OFFERED_KEY = "biti_signup_offered_v1";

/**
 * Sign-up is offered once: first in onboarding, or at the first launch after the update for learners
 * who started before accounts existed. "Later" is final; the Profile tab keeps the way in.
 */
export async function shouldOfferSignUp(): Promise<boolean> {
  if (!cloudSyncAvailable()) return false;
  if (await kvGet(OFFERED_KEY)) return false;
  // Only for a learner already on this phone: a fresh install meets sign-up inside onboarding.
  if (!(await loadSession())?.user) return false;
  return !(await cloudRegistered());
}

export async function markSignUpOffered(): Promise<void> {
  await kvSet(OFFERED_KEY, "1");
}
