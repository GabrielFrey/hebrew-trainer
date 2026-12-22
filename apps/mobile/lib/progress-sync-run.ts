/**
 * Pull, merge, and push. Callers pass storage and fetch so this runs under node:test
 * and stays silent when the Supabase env vars are missing.
 */
import {
  xpRequest,
  anonymousSignupRequest,
  emailOtpRequest,
  emailStepAfterUpdate,
  linkEmailRequest,
  parseCloudSession,
  PULL_PAGE,
  PULL_PAGED,
  pullPageRequest,
  pullRequests,
  pushRequests,
  readCloudConfig,
  refreshRequest,
  cloudUserGone,
  sendCall,
  validEmail,
  verifyEmailRequest,
  type CloudConfig,
  type CloudSession,
  type HttpResult,
} from "./cloud-api.ts";
import {
  applySnapshot,
  planSync,
  prefsPatch,
  rowsFromSnapshot,
  snapshotFromRemote,
  snapshotFromSession,
  stampSnapshot,
  timeOf,
  type PrefsSlice,
  type ProgressSnapshot,
} from "./progress-sync.ts";
import { dropGains } from "./xp-queue.ts";
import type { LocalSession } from "./session.ts";

export type SyncStatus = "disabled" | "offline" | "synced" | "idle";

export type SyncDeps = {
  env: Record<string, string | undefined>;
  fetch: (url: string, init: RequestInit) => Promise<HttpResult>;
  nowMs?: () => number;
  loadSession: () => Promise<LocalSession | null>;
  saveSession: (session: LocalSession) => Promise<void>;
  loadPrefs: () => PrefsSlice | Promise<PrefsSlice>;
  savePrefs: (patch: PrefsSlice) => Promise<void>;
  loadCloud: () => Promise<CloudSession | null>;
  saveCloud: (session: CloudSession | null) => Promise<void>;
  loadBaseline: () => Promise<ProgressSnapshot | null>;
  saveBaseline: (snap: ProgressSnapshot) => Promise<void>;
};

function nowOf(deps: SyncDeps): number {
  return deps.nowMs ? deps.nowMs() : Date.now();
}

async function ensureCloud(config: CloudConfig, deps: SyncDeps, current: CloudSession | null): Promise<CloudSession | null> {
  const now = nowOf(deps);
  if (current && current.expires_at * 1000 > now + 60_000) return current;
  if (current) {
    const refreshed = await sendCall(refreshRequest(config, current.refresh_token), deps.fetch);
    const session = refreshed.status >= 200 && refreshed.status < 300 ? parseCloudSession(refreshed.body, now) : null;
    if (session) {
      await deps.saveCloud(session);
      return session;
    }
    // A dead refresh token is not a network failure. Drop it and sign in again below.
    if (refreshed.status === 0 || refreshed.status >= 500) return null;
    await deps.saveCloud(null);
  }
  const created = await sendCall(anonymousSignupRequest(config), deps.fetch);
  const session = created.status >= 200 && created.status < 300 ? parseCloudSession(created.body, now) : null;
  if (!session) return null;
  await deps.saveCloud(session);
  return session;
}

/** The signed-in cloud session, refreshed if needed, for the social calls. Creates an anonymous one only when there is none. */
export async function currentCloud(deps: SyncDeps): Promise<{ config: CloudConfig; cloud: CloudSession } | null> {
  const config = readCloudConfig(deps.env);
  if (!config) return null;
  const cloud = await ensureCloud(config, deps, await deps.loadCloud());
  return cloud ? { config, cloud } : null;
}

async function pull(config: CloudConfig, cloud: CloudSession, deps: SyncDeps): Promise<ProgressSnapshot | null> {
  const [profileCall] = pullRequests(config, cloud.access_token, cloud.user_id);
  const profile = await sendCall(profileCall, deps.fetch);
  if (profile.status < 200 || profile.status >= 300) throw new Error("cloud_pull");
  const bodies: unknown[] = [profile.body];
  // Lessons, exams and review cards page by page: one request stops at 1000 rows, and a learner
  // with more review cards would get back a different part of them on every sync.
  for (const table of PULL_PAGED) {
    const rows: unknown[] = [];
    for (;;) {
      const res = await sendCall(pullPageRequest(config, cloud.access_token, cloud.user_id, table, rows.length), deps.fetch);
      if (res.status < 200 || res.status >= 300) throw new Error("cloud_pull");
      const page = Array.isArray(res.body) ? res.body : [];
      rows.push(...page);
      // A short page is the last one (the project serves 1000 rows per request).
      if (page.length < PULL_PAGE || rows.length > 200_000) break;
    }
    bodies.push(rows);
  }
  return snapshotFromRemote(bodies[0], bodies[1], bodies[2], bodies[3]);
}

async function push(config: CloudConfig, cloud: CloudSession, snap: ProgressSnapshot, deps: SyncDeps): Promise<void> {
  const rows = rowsFromSnapshot(cloud.user_id, snap);
  for (const call of pushRequests(config, cloud.access_token, cloud.user_id, rows)) {
    const res = await sendCall(call, deps.fetch);
    if (res.status < 200 || res.status >= 300) throw new Error("cloud_push");
  }
}

/**
 * Upload the XP given on this phone; returns the ids the server has. A failure keeps them for the next
 * sync and never fails the progress sync (the server may not have the table yet).
 */
async function sendXp(config: CloudConfig, cloud: CloudSession, session: LocalSession, deps: SyncDeps): Promise<string[]> {
  const gains = session.xp_gains || [];
  if (!gains.length) return [];
  try {
    const res = await sendCall(xpRequest(config, cloud.access_token, cloud.user_id, gains), deps.fetch);
    return res.status >= 200 && res.status < 300 ? gains.map((gain) => gain.id) : [];
  } catch {
    return [];
  }
}

/**
 * Merge the cloud copy into the local session, then upload anything the cloud is missing.
 * Never starts a demo login and never replaces a local session with an empty one.
 */
export async function runSync(deps: SyncDeps): Promise<SyncStatus> {
  const config = readCloudConfig(deps.env);
  if (!config) return "disabled";
  let cloud: CloudSession | null;
  try {
    cloud = await ensureCloud(config, deps, await deps.loadCloud());
  } catch {
    return "offline";
  }
  if (!cloud) return "offline";
  const local = await deps.loadSession();
  if (!local?.user) return "idle";
  const now = new Date(nowOf(deps)).toISOString();
  const prefs = await deps.loadPrefs();
  let remote: ProgressSnapshot | null;
  try {
    remote = await pull(config, cloud, deps);
  } catch {
    return "offline";
  }
  // Read again after the pull. A level chosen while the request was in flight must not be
  // overwritten by the default Pre-Alef snapshot taken at the start.
  const latest = (await deps.loadSession()) ?? local;
  if (!latest.user) return "idle";
  const stamped = stampSnapshot(await deps.loadBaseline(), snapshotFromSession(latest, prefs), now);
  const plan = planSync(stamped, remote);
  if (plan.writeLocal) {
    await deps.saveSession(applySnapshot(latest, plan.merged));
    await deps.savePrefs(prefsPatch(plan.merged));
  }
  // Before the progress rows: the server must know this phone reports its own XP.
  const sent = await sendXp(config, cloud, latest, deps);
  if (plan.push) {
    try {
      await push(config, cloud, plan.merged, deps);
    } catch {
      return "offline";
    }
  }
  await deps.saveBaseline(plan.merged);
  if (sent.length) {
    const now = await deps.loadSession();
    if (now?.user) await deps.saveSession({ ...now, xp_gains: dropGains(now.xp_gains, sent) });
  }
  return plan.writeLocal || plan.push ? "synced" : "idle";
}

export type RestoreResult = "restored" | "merged" | "new" | "offline";

/**
 * After signing in to an account on a phone with no learner (after "Sign out", or a fresh install):
 * an account that already has a profile on the server becomes this phone's learner exactly as stored
 * there (course, name, goal, reason, progress, streak), and onboarding is skipped. `create` makes the
 * local learner from those settings. A brand-new account returns "new" and onboarding goes on.
 * A phone that already has a learner (a guest signing in) keeps merging as before.
 */
export async function restoreFromCloud(deps: SyncDeps, create: (settings: ProgressSnapshot["settings"]) => Promise<void>): Promise<RestoreResult> {
  const config = readCloudConfig(deps.env);
  if (!config) return "offline";
  const local = await deps.loadSession();
  if (local?.user) return (await runSync(deps)) === "offline" ? "offline" : "merged";
  let cloud: CloudSession | null;
  let remote: ProgressSnapshot | null;
  try {
    cloud = await ensureCloud(config, deps, await deps.loadCloud());
    if (!cloud) return "offline";
    remote = await pull(config, cloud, deps);
  } catch {
    return "offline";
  }
  if (!remote || !timeOf(remote.profile_updated_at)) return "new";
  await create(remote.settings);
  const made = await deps.loadSession();
  if (!made?.user) return "offline";
  await deps.saveSession(applySnapshot(made, remote));
  await deps.savePrefs(prefsPatch(remote));
  // The server copy is the starting point: the next sync uploads only what changes on this phone.
  await deps.saveBaseline(remote);
  return "restored";
}

export type EmailResult = "linked" | "sent" | "invalid" | "failed";
export type ConfirmResult = "restored" | "failed";

/** Link this device's anonymous user, or send a sign-in code when the email is already used. */
export async function requestProgressEmail(deps: SyncDeps, email: string, uiLang?: string): Promise<EmailResult> {
  if (!validEmail(email)) return "invalid";
  const config = readCloudConfig(deps.env);
  if (!config) return "failed";
  let cloud: CloudSession | null;
  try {
    cloud = await ensureCloud(config, deps, await deps.loadCloud());
  } catch {
    return "failed";
  }
  if (!cloud) return "failed";
  let linked = await sendCall(linkEmailRequest(config, cloud.access_token, email, uiLang), deps.fetch);
  if (cloudUserGone(linked.status, linked.body)) {
    // The account behind this phone's session was deleted (on another phone or by support): start a fresh guest session.
    await deps.saveCloud(null);
    cloud = await ensureCloud(config, deps, null);
    if (!cloud) return "failed";
    linked = await sendCall(linkEmailRequest(config, cloud.access_token, email, uiLang), deps.fetch);
  }
  const step = emailStepAfterUpdate(linked.status, linked.body, email);
  if (step === "linked") return "linked";
  if (step === "pending") return "sent";
  if (step !== "otp") return "failed";
  const otp = await sendCall(emailOtpRequest(config, email), deps.fetch);
  return otp.status >= 200 && otp.status < 300 ? "sent" : "failed";
}

/** Confirm a code from the email, then merge that account into the local session. */
export async function confirmProgressEmail(deps: SyncDeps, email: string, token: string): Promise<ConfirmResult> {
  const config = readCloudConfig(deps.env);
  if (!config || !token.trim()) return "failed";
  const now = nowOf(deps);
  for (const type of ["email", "magiclink", "email_change"]) {
    let res: HttpResult;
    try {
      res = await sendCall(verifyEmailRequest(config, email, token, type), deps.fetch);
    } catch {
      return "failed";
    }
    const session = res.status >= 200 && res.status < 300 ? parseCloudSession(res.body, now) : null;
    if (!session) continue;
    await deps.saveCloud({ ...session, email: session.email || email.trim(), anonymous: false });
    const status = await runSync(deps);
    return status === "offline" ? "failed" : "restored";
  }
  return "failed";
}

/**
 * The last upload for the account being signed out. Works only on the copies passed in:
 * nothing is written back to the phone, and no new guest account is created.
 */
export async function farewellSync(deps: SyncDeps, session: LocalSession, cloud: CloudSession, baseline: ProgressSnapshot | null): Promise<CloudSession | null> {
  let current: CloudSession | null = cloud;
  const status = await runSync({
    ...deps,
    // A dead refresh token clears the session: stop there instead of signing up a guest.
    fetch: (url, init) => (current ? deps.fetch(url, init) : Promise.resolve({ status: 0, body: null })),
    loadSession: async () => session,
    saveSession: async () => {},
    savePrefs: async () => {},
    loadCloud: async () => cloud,
    saveCloud: async (next) => {
      current = next;
    },
    loadBaseline: async () => baseline,
    saveBaseline: async () => {},
  });
  return status === "offline" || status === "disabled" ? null : current;
}
