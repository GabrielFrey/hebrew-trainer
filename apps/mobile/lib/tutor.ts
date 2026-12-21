/**
 * LLM tutor client (feature flag `tutor`, OFF in 1.0). Only works with a configured Biti API
 * (EXPO_PUBLIC_API_URL) and a signed-in remote session; the server keeps any model keys. The offline 1.0
 * build never makes this call. Server side: POST /tutor/item, itself off unless BITI_TUTOR_ITEMS_ENABLED.
 */
import { api, remoteEnabled } from "./api";
import { flag } from "./flags";
import { t, type UiLang } from "./i18n";
import { aiGate, explainMistakeWith, type MistakeAsk, type TutorReply } from "./tutor-core";

export type TutorAsk = { ui_language: string; exercise_type: string; prompt: string; expected: string; answer: string; result: "correct" | "almost" | "incorrect" };
export type { TutorReply, MistakeAsk, TutorProvider } from "./tutor-core";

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

const translate = (lang: string, key: string) => t(lang as UiLang, key);

/**
 * The single entry for explaining a mistake. Always resolves to an explanation. With the AI core off
 * (flag `tutor` off, no server switch, no consent, no access) it is the local one and nothing goes out.
 */
export function explainMistake(ask: MistakeAsk): Promise<TutorReply> {
  return explainMistakeWith(ask, aiGate(flag("tutor")), translate);
}
