/**
 * Device glue for the social profile: reads the stored cloud session, talks to Supabase,
 * and runs Sign in with Apple. Every call returns a plain result; the screens map it to text.
 */
import { Platform } from "react-native";
import { parseCloudSession } from "./cloud-api";
import { adoptCloudSession, cloudCall, cloudPaused, cloudRegistered, cloudSyncAvailable, forgetCloud, setCloudPaused, socialCloud, syncProgressNow } from "./progress-cloud";
import { loadSession } from "./session";
import { kvGet, kvSet } from "./storage";
import {
  appleAlreadyLinked,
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

export async function deleteAccount(): Promise<boolean> {
  const ctx = await socialCloud();
  if (!ctx) return false;
  const res = await cloudCall(deleteAccountRequest(ctx.config, ctx.cloud));
  if (!ok(res.status)) return false;
  await forgetCloud();
  known = null;
  return true;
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
  try {
    const credential = await Apple.signInAsync({
      requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
    token = credential.identityToken;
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
      return (await adoptCloudSession({ ...session, anonymous: false })) ? "linked" : "failed";
    }
    if (!appleAlreadyLinked(linked.status, linked.body)) return "failed";
  }
  const signed = await cloudCall(appleTokenRequest(ctx.config, token, raw, null));
  const session = ok(signed.status) ? parseCloudSession(signed.body, now) : null;
  if (!session) return "failed";
  return (await adoptCloudSession({ ...session, anonymous: false })) ? "restored" : "failed";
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
