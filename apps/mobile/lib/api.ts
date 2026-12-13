import { drainQueue } from "./offline";
import { apiHostLabel, defaultApiBase } from "./api-host";
import { canServeLocally, localHandle } from "./local-api";
import { courseLevelId } from "./level-choice";
import { deviceFirst } from "./progress-route";
import { applyUiLanguage } from "./ui-language";
import { t } from "./i18n";
import { loadSession, loadToken, peekSession, saveSession, saveToken, newId } from "./session";
import { leaveCloud } from "./progress-cloud";
import { unregisterPush } from "./push";

const FETCH_MS = 2500;

export type Connection = "online" | "offline" | "unknown";

let access = "";
let lastConnection: Connection = "unknown";
let lastReachableHost: string | null = null;

export function connectionState(): Connection {
  return lastConnection;
}

export function lastApiHost(): string {
  return lastReachableHost || apiHostLabel();
}

/** A release build with no API URL keeps every lesson on the device and does not call loopback. */
export function remoteEnabled(): boolean {
  if (process.env.EXPO_PUBLIC_API_URL) return true;
  return typeof __DEV__ !== "undefined" && __DEV__;
}

function uiLang(): UiLang {
  const raw = peekSession()?.user?.ui_language;
  if (raw === "en" || raw === "ru" || raw === "he" || raw === "uk" || raw === "es" || raw === "fr") return raw;
  return "en";
}

export function userFacingError(err: unknown, lang: UiLang): string {
  if (err instanceof ApiError && err.detail) return err.detail;
  if (typeof __DEV__ !== "undefined" && __DEV__ && err instanceof Error && err.message) return err.message;
  return t(lang, "states.error");
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public detail: string,
    public retryable = false,
  ) {
    super(detail);
  }
}

export type UiLang = "en" | "ru" | "he" | "uk" | "es" | "fr";

export type User = {
  id: string;
  display_name: string;
  role: string;
  ui_language: UiLang;
  timezone: string;
  motivation: string;
  xp_total: number;
  streak: number;
  hearts: number;
  league: string;
  level: string;
  daily_goal_xp: number;
  /** Daily goal in lessons (1–3), chosen in onboarding. */
  daily_goal_lessons?: number;
  niqqud_default: boolean;
  translit_default: boolean;
  course_id?: string;
};

export type Lesson = {
  slug: string;
  title: Record<string, string>;
  objective: Record<string, string>;
  explanation: Record<string, string>;
  /** Shown before the first task; only the device builds it. */
  guide?: import("./explain").Guide;
  vocabulary: Array<Record<string, string | null>>;
  exercises: Exercise[];
  threshold: number;
  level: string;
  cefr: string;
  track: string;
  kind?: string;
  test_out?: boolean;
  mistake_limit?: number | null;
  stage?: { id: string; ulpan: string; cefr: string; title: Record<string, string>; section?: boolean };
  /** Course languages whose glosses are missing here and fall back to English. */
  l10n_fallback?: string[];
  audio: { capability: string };
  speech: { capability: string };
  /** Present when `lessonEngineV2` built a 14–20 challenge script for this lesson. */
  engine?: "v2";
  /** Skip-ahead exam: section final or the whole level. */
  exam_scope?: "section" | "level";
  challenges?: Array<Record<string, unknown>>;
};

export type Exercise = {
  id: string;
  type: string;
  prompt: Record<string, string>;
  choices?: Array<Record<string, string>>;
  tokens?: string[];
  left?: string[];
  right?: string[];
  keyboard?: boolean;
  optional?: boolean;
  requires_audio?: boolean;
  honest_fallback?: string;
  /** Lines shown above the prompt (dialogue turns, a verse). Sentences are always pointed. */
  context?: Array<{ speaker?: string; he: string; translit?: string; tr?: Record<string, string>; source?: Record<string, string> }>;
};

export type PathNode = {
  slug: string;
  title: Record<string, string>;
  track: string;
  level: string;
  kind: string;
  unlocked: boolean;
  completed: boolean;
  accuracy?: number;
  prerequisites: string[];
  status?: string;
  /** Set on a skip-ahead exam node. */
  exam_scope?: "section" | "level";
};

export type PathStage = {
  id: string;
  ulpan: string;
  cefr: string;
  title: Record<string, string>;
  progress: { completed: number; published: number };
  planned_count: number;
  open: boolean;
  badge: boolean;
  nodes: PathNode[];
  checkpoint: PathNode;
  /** Optional side track (slang, idioms, literary) that does not block the main path. */
  section?: boolean;
  opens_after?: string;
  /** Paywall flag only: this stage needs Biti Plus. */
  plus?: boolean;
};

function unreachableMessage(): string {
  return t(uiLang(), "states.unreachable");
}

async function remoteFetch<T>(path: string, init: RequestInit, base: string): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (access) headers.set("Authorization", `Bearer ${access}`);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_MS);
  try {
    const res = await fetch(`${base}${path}`, { ...init, headers, signal: ctrl.signal });
    if (!res.ok) {
      let detail = res.statusText;
      try {
        const body = await res.json();
        detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
      } catch {
        /* ignore */
      }
      throw new ApiError(res.status, detail, res.status >= 500);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  const base = defaultApiBase();
  lastReachableHost = apiHostLabel(base);
  // Lesson progress is written on the device first. A reachable dev server used to answer
  // these routes and leave the on-device session empty, so quitting the app dropped XP.
  if (deviceFirst(method, path, canServeLocally(path, method))) {
    try {
      const data = await localHandle<T>(path, init);
      if (!remoteEnabled()) lastConnection = "offline";
      if (remoteEnabled() && method !== "GET" && path !== "/auth/demo") {
        void remoteFetch<T>(path, init, base).then(
          () => {
            lastConnection = "online";
          },
          () => undefined,
        );
      }
      return data;
    } catch (err) {
      const missing = err instanceof Error && (err.message === "offline_session_missing" || err.message === "attempt_missing");
      if (!missing || !remoteEnabled()) throw err;
    }
  }
  if (!remoteEnabled()) throw new ApiError(0, unreachableMessage(), true);
  try {
    const data = await remoteFetch<T>(path, init, base);
    lastConnection = "online";
    return data;
  } catch (err) {
    if (canServeLocally(path, method)) {
      lastConnection = "offline";
      return localHandle<T>(path, init);
    }
    throw new ApiError(err instanceof ApiError ? err.status : 0, unreachableMessage(), true);
  }
}

export function setToken(token: string) {
  access = token;
  void saveToken(token);
}

export async function hydrateToken(): Promise<string | null> {
  const session = await loadSession();
  if (session?.token) {
    access = session.token.startsWith("local:") ? "" : session.token;
    return session.token;
  }
  const stored = await loadToken();
  if (stored && !stored.startsWith("local:")) access = stored;
  return stored;
}

export function clearToken() {
  leaveCloud(peekSession(), unregisterPush);
  access = "";
  void saveSession(null);
}

export async function replayOffline(): Promise<void> {
  try {
    await drainQueue((path, init) => api(path, init));
  } catch {
    /* stay queued */
  }
}

/** Switch the interface language without creating a new session or touching progress. */
export async function updateUiLanguage(lang: string): Promise<User> {
  const session = peekSession() ?? (await loadSession());
  if (!session) throw new Error("offline_session_missing");
  const next = applyUiLanguage(session, lang);
  await saveSession(next);
  if (next.token && !next.token.startsWith("local:") && remoteEnabled()) {
    try {
      await remoteFetch("/auth/me", { method: "PATCH", body: JSON.stringify({ ui_language: lang }) }, defaultApiBase());
    } catch {
      /* The copy on this device already has the new language. */
    }
  }
  return next.user;
}

export async function demoLogin(body: {
  ui_language: string;
  display_name: string;
  motivation: string;
  role?: string;
  course_id?: string;
  daily_goal_lessons?: number;
  /** Level chosen on the onboarding screen. Omitted for a learner who already has a save. */
  level?: string;
}): Promise<User> {
  const existing = await loadSession();
  if (existing?.user) return existing.user;
  const { level, ...rest } = body;
  const payload = {
    ...rest,
    email: rest.role === "editor" ? "demo-editor@biti.local" : `demo-${newId("demo")}@biti.local`,
  };
  const withChosenLevel = async (user: User): Promise<User> => {
    const id = courseLevelId(level);
    if (!id) return user;
    const placed = await localHandle<{ user: User }>("/level", {
      method: "POST",
      body: JSON.stringify({ level: id }),
    });
    return placed.user;
  };
  const startLocal = async (): Promise<User> => {
    lastConnection = "offline";
    const data = await localHandle<{ access_token: string; user: User }>("/auth/demo", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    access = "";
    return data.user;
  };
  if (!remoteEnabled()) return withChosenLevel(await startLocal());
  try {
    const data = await remoteFetch<{ access_token: string; user: User }>(
      "/auth/demo",
      { method: "POST", body: JSON.stringify(payload) },
      defaultApiBase(),
    );
    lastConnection = "online";
    setToken(data.access_token);
    await saveSession({
      source: "remote",
      token: data.access_token,
      user: data.user,
      done: {},
      attempts: {},
      badges: [],
      apiBase: defaultApiBase(),
    });
    return withChosenLevel(data.user);
  } catch {
    return withChosenLevel(await startLocal());
  }
}

export { peekSession };
