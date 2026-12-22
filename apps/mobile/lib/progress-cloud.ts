/**
 * Device glue for progress sync. Missing env vars turn the whole path off.
 * The cloud session is stored apart from the lesson session so a demo login cannot replace it.
 */
import { Platform } from "react-native";
import { flag } from "./flags";
import * as SecureStore from "expo-secure-store";
import { logoutRequest, readCloudConfig, secureCloudUrl, sendCall, validEmail, type CloudConfig, type CloudSession, type HttpCall, type HttpResult } from "./cloud-api.ts";
import { loadPrefs, setPrefs } from "./prefs.ts";
import { confirmProgressEmail, currentCloud, farewellSync, requestProgressEmail, restoreFromCloud, runSync, type ConfirmResult, type EmailResult, type RestoreResult, type SyncDeps } from "./progress-sync-run.ts";
import type { ProgressSnapshot } from "./progress-sync.ts";
import { loadSession, saveSession, type LocalSession } from "./session";
import { bindSync, flushSync, withoutSync } from "./sync-schedule";
import { kvGet, kvSet } from "./storage";

const CLOUD_KEY = "biti_cloud_session_v1";
const CLOCK_KEY = "biti_progress_clocks_v1";
/** Set when a guest deletes the cloud copy: nothing is copied again until they turn it back on. */
const PAUSED_KEY = "biti_cloud_paused_v1";

let paused = false;
const pausedRead: Promise<void> = kvGet(PAUSED_KEY)
  .then((value) => {
    paused = value === "1";
  })
  .catch(() => undefined);

export async function cloudPaused(): Promise<boolean> {
  await pausedRead;
  return paused;
}

export async function setCloudPaused(value: boolean): Promise<void> {
  await pausedRead;
  paused = value;
  await kvSet(PAUSED_KEY, value ? "1" : null);
}

function webStore(): Storage | null {
  if (Platform.OS !== "web") return null;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

async function readSecret(key: string): Promise<string | null> {
  const web = webStore();
  if (web) return web.getItem(key);
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeSecret(key: string, value: string | null): Promise<void> {
  const web = webStore();
  if (web) {
    if (value) web.setItem(key, value);
    else web.removeItem(key);
    return;
  }
  try {
    if (value) await SecureStore.setItemAsync(key, value);
    else await SecureStore.deleteItemAsync(key);
  } catch {
    /* keychain unavailable; the lesson session is still on disk */
  }
}

/** Supabase address and key, or null when sync is off in this build. */
export function cloudConfig(): CloudConfig | null {
  return readCloudConfig(env());
}

function env(): Record<string, string | undefined> {
  return {
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

export function cloudSyncAvailable(): boolean {
  const url = (process.env.EXPO_PUBLIC_SUPABASE_URL || "").trim();
  const key = (process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "").trim();
  return Boolean(!paused && flag("progressSync") && secureCloudUrl(url.replace(/\/$/, "")) && key);
}

async function parseJson<T>(raw: string | null): Promise<T | null> {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Grows at every sign-out: work started for the previous account may no longer write to the phone. */
let generation = 0;
/** Done once the previous account's session is off the phone. */
let leaving: Promise<void> = Promise.resolve();

function deps(): SyncDeps {
  const born = generation;
  const stale = () => born !== generation;
  return {
    env: env(),
    async fetch(url, init) {
      const res = await globalThis.fetch(url, init);
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      return { status: res.status, body };
    },
    async loadSession() {
      return stale() ? null : loadSession();
    },
    async saveSession(next) {
      if (stale()) return;
      await withoutSync(() => saveSession(next, { sync: false }));
    },
    async loadPrefs() {
      const prefs = await loadPrefs();
      return { answerMode: prefs.answerMode, translit: prefs.translit, niqqud: prefs.niqqud };
    },
    async savePrefs(patch) {
      if (stale()) return;
      await withoutSync(() => setPrefs(patch));
    },
    async loadCloud() {
      await leaving;
      return parseJson<CloudSession>(await readSecret(CLOUD_KEY));
    },
    async saveCloud(session) {
      if (stale()) return;
      await writeSecret(CLOUD_KEY, session ? JSON.stringify(session) : null);
    },
    async loadBaseline() {
      await leaving;
      return parseJson<ProgressSnapshot>(await kvGet(CLOCK_KEY));
    },
    async saveBaseline(snap) {
      if (stale()) return;
      await kvSet(CLOCK_KEY, JSON.stringify(snap));
    },
  };
}

async function runDeviceSync(): Promise<void> {
  await pausedRead;
  if (!cloudSyncAvailable()) return;
  try {
    await runSync(deps());
  } catch {
    /* offline or unreachable; local progress stays */
  }
}

bindSync(() => runDeviceSync());

export function syncProgressNow(): Promise<void> {
  return flushSync();
}

export async function sendProgressEmail(email: string, uiLang?: string): Promise<EmailResult> {
  if (!cloudSyncAvailable()) return "failed";
  if (!validEmail(email)) return "invalid";
  try {
    return await requestProgressEmail(deps(), email, uiLang);
  } catch {
    return "failed";
  }
}

export async function confirmProgressCode(email: string, code: string): Promise<ConfirmResult> {
  if (!cloudSyncAvailable()) return "failed";
  try {
    return await confirmProgressEmail(deps(), email, code);
  } catch {
    return "failed";
  }
}

/** The cloud session for social calls. Null when sync is off or the server is unreachable. */
/** True when this device holds a registered (email or Apple) session; no network. */
export async function cloudRegistered(): Promise<boolean> {
  await leaving;
  const session = await parseJson<CloudSession>(await readSecret(CLOUD_KEY));
  return Boolean(session && !session.anonymous);
}

export async function socialCloud(): Promise<{ config: CloudConfig; cloud: CloudSession } | null> {
  await pausedRead;
  if (!cloudSyncAvailable()) return null;
  try {
    return await currentCloud(deps());
  } catch {
    return null;
  }
}

export async function cloudCall(call: HttpCall): Promise<HttpResult> {
  try {
    return await sendCall(call, deps().fetch);
  } catch {
    return { status: 0, body: null };
  }
}

/**
 * Right after signing in during onboarding: an existing account becomes this phone's learner as stored
 * on the server, so onboarding can be skipped ("restored"). No sync runs in between, so the onboarding
 * defaults can never reach the server first and replace the account's name or course.
 */
export async function restoreAccount(create: (settings: ProgressSnapshot["settings"]) => Promise<void>): Promise<RestoreResult> {
  await pausedRead;
  if (!cloudSyncAvailable()) return "new";
  try {
    return await withoutSync(() => restoreFromCloud(deps(), create));
  } catch {
    return "offline";
  }
}

/** A new account session (Apple). Stores it and merges its progress into this phone, like a confirmed email code. */
export async function adoptCloudSession(session: CloudSession): Promise<boolean> {
  const d = deps();
  await d.saveCloud(session);
  try {
    const status = await runSync(d);
    return status !== "offline";
  } catch {
    return false;
  }
}

/**
 * Sign-out: this phone stops being signed in to the cloud account, so the next person starts clean.
 * The last progress is still uploaded to the old account in the background; `after` then runs with
 * that account's session (to take this phone's push token off it), and the session is ended on the server.
 */
export function leaveCloud(last: LocalSession | null, after?: (config: CloudConfig, cloud: CloudSession) => Promise<void>): void {
  if (!cloudSyncAvailable()) return;
  generation += 1;
  leaving = (async () => {
    const cloud = await parseJson<CloudSession>(await readSecret(CLOUD_KEY));
    const baseline = await parseJson<ProgressSnapshot>(await kvGet(CLOCK_KEY));
    await writeSecret(CLOUD_KEY, null);
    await kvSet(CLOCK_KEY, null);
    const config = readCloudConfig(env());
    if (!config || !cloud) return;
    if (!last?.user) {
      void endSession(config, cloud);
      return;
    }
    void farewellSync(deps(), last, cloud, baseline)
      .then(async (live) => {
        if (live && after) await after(config, live).catch(() => undefined);
        await endSession(config, live ?? cloud);
      })
      .catch(() => undefined);
  })().catch(() => undefined);
}

/** Offline or already expired: the phone has forgotten the session anyway, so a failure here changes nothing. */
async function endSession(config: CloudConfig, cloud: CloudSession): Promise<void> {
  await sendCall(logoutRequest(config, cloud.access_token), deps().fetch).catch(() => undefined);
}

/** After the account is deleted: forget the cloud session and the sync baseline on this phone. */
export async function forgetCloud(): Promise<void> {
  const d = deps();
  await d.saveCloud(null);
  await kvSet(CLOCK_KEY, null);
}
