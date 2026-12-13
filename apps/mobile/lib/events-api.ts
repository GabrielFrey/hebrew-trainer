/**
 * Supabase calls for events and badges (stage 6). Pure builders and parsers for the Node tests.
 * Event texts come from the server already in the interface language.
 */
import type { CloudConfig, CloudSession } from "./cloud-api.ts";
import { rpc } from "./friends-api.ts";
import type { UiLang } from "./i18n.ts";

export type EventState = "upcoming" | "active" | "ended";
export type BitiEvent = {
  id: string;
  title: string;
  body: string;
  badge: string;
  starts_at: string;
  ends_at: string;
  goal_xp: number;
  progress: number;
  earned: boolean;
  state: EventState;
};
export type Badge = { event_id: string; badge: string; title: string; earned_at: string };

export const eventsRequest = (c: CloudConfig, s: CloudSession, lang: UiLang) => rpc(c, s, "events_current", { p_lang: lang });
export const badgesRequest = (c: CloudConfig, s: CloudSession, lang: UiLang) => rpc(c, s, "my_badges", { p_lang: lang });

const rec = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const STATES: EventState[] = ["upcoming", "active", "ended"];

export function parseEvents(value: unknown): BitiEvent[] {
  if (!Array.isArray(value)) return [];
  const out: BitiEvent[] = [];
  for (const item of value) {
    const row = rec(item);
    if (!row || typeof row.id !== "string" || typeof row.title !== "string") continue;
    const goal = typeof row.goal_xp === "number" && row.goal_xp > 0 ? Math.round(row.goal_xp) : 1;
    const progress = typeof row.progress === "number" ? Math.min(goal, Math.max(0, Math.round(row.progress))) : 0;
    out.push({
      id: row.id,
      title: row.title,
      body: str(row.body),
      badge: str(row.badge).slice(0, 8) || "⭐",
      starts_at: str(row.starts_at),
      ends_at: str(row.ends_at),
      goal_xp: goal,
      progress,
      earned: row.earned === true,
      state: STATES.includes(row.state as EventState) ? (row.state as EventState) : "active",
    });
  }
  return out;
}

export function parseBadges(value: unknown): Badge[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(rec)
    .filter((b): b is Record<string, unknown> => !!b && typeof b.event_id === "string")
    .map((b) => ({ event_id: b.event_id as string, badge: str(b.badge).slice(0, 8) || "⭐", title: str(b.title), earned_at: str(b.earned_at) }));
}

/** Share of the goal reached, 0..1. */
export function eventShare(e: Pick<BitiEvent, "progress" | "goal_xp">): number {
  return e.goal_xp > 0 ? Math.min(1, Math.max(0, e.progress / e.goal_xp)) : 0;
}
