/**
 * LLM tutor client (feature flag `tutor`, OFF in 1.0). Only works with a configured Biti API
 * (EXPO_PUBLIC_API_URL) and a signed-in remote session; the server keeps any model keys. The offline 1.0
 * build never makes this call. Server side: POST /tutor/item, itself off unless BITI_TUTOR_ITEMS_ENABLED.
 */
import { api, remoteEnabled } from "./api";
import { flag } from "./flags";

export type TutorAsk = { ui_language: string; exercise_type: string; prompt: string; expected: string; answer: string; result: "correct" | "almost" | "incorrect" };
export type TutorReply = { summary: string; next_step?: string; source: "llm" | "static"; findings?: Array<{ correction?: string; explanation?: string }> };

export function tutorAvailable(): boolean {
  return flag("tutor") && remoteEnabled();
}

export async function askTutor(ask: TutorAsk): Promise<TutorReply | null> {
  if (!tutorAvailable()) return null;
  try {
    return await api<TutorReply>("/tutor/item", { method: "POST", body: JSON.stringify(ask) });
  } catch {
    return null;
  }
}
