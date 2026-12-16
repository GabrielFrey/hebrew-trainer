/**
 * The AI core seam, off in this build (docs/ai-core.md). Every mistake gets a local explanation made on
 * the device from the translation keys. A remote provider is only a slot: nothing registers one, and
 * even with one registered it is asked only when every condition in `aiAllowed` holds. Today three of
 * them are always false, so this file never reaches the network. Pure: no React Native imports.
 */
import type { ErrorPattern } from "./progress-core.ts";

export type TutorReply = {
  summary: string;
  next_step?: string;
  /** "local": made on the device. "static"/"llm": answers from the server tutor (POST /tutor/item). */
  source: "llm" | "static" | "local";
  findings?: Array<{ correction?: string; explanation?: string }>;
};

/** What the explanation needs. No learner text, no name, email or user id. */
export type MistakeAsk = { ui_language: string; exercise_type: string; pattern: ErrorPattern | null };

export type TutorProvider = { id: "local" | "remote"; explain(ask: MistakeAsk): Promise<TutorReply | null> };

export type Translate = (lang: string, key: string) => string;

/** All four must hold before a remote provider may be asked. */
export type AiGate = {
  /** The client flag `tutor` (EXPO_PUBLIC_FLAGS). The only client switch; off by default. */
  flag: boolean;
  /** A server-side switch. Not built yet: always false. */
  server: boolean;
  /** The learner agreed to send an answer to a third-party AI. No consent screen yet: always false. */
  consent: boolean;
  /** Pilot list or Plus. No purchases yet: always false. */
  access: boolean;
};

export function aiGate(flagOn: boolean): AiGate {
  return { flag: flagOn, server: false, consent: false, access: false };
}

export function aiAllowed(gate: AiGate): boolean {
  return gate.flag && gate.server && gate.consent && gate.access;
}

export const MISTAKE_TYPES: readonly ErrorPattern[] = ["final_forms", "lookalike", "soundalike", "missing_letter", "word_order", "meaning"];

/** The local text for a mistake type. An unknown type gets the general explanation, never an empty one. */
export function localExplanation(ask: MistakeAsk, translate: Translate): TutorReply {
  const key = ask.pattern && MISTAKE_TYPES.includes(ask.pattern) ? `mistake.${ask.pattern}` : "mistake.generic";
  const text = translate(ask.ui_language, key) || translate(ask.ui_language, "mistake.generic");
  return { summary: text, source: "local" };
}

export function localProvider(translate: Translate): TutorProvider {
  return { id: "local", explain: async (ask) => localExplanation(ask, translate) };
}

let remote: TutorProvider | null = null;

/** The slot for a later remote provider. Nothing calls this in this build. */
export function registerRemoteProvider(provider: TutorProvider | null): void {
  remote = provider;
}

/** Always resolves to an explanation. The remote slot is tried only when `aiAllowed`; any failure falls back to local. */
export async function explainMistakeWith(ask: MistakeAsk, gate: AiGate, translate: Translate): Promise<TutorReply> {
  if (remote && aiAllowed(gate)) {
    try {
      const reply = await remote.explain(ask);
      if (reply && reply.summary.trim()) return reply;
    } catch {
      /* fall through to the local explanation */
    }
  }
  return localExplanation(ask, translate);
}
