/** Pure part of the preference store (no React Native imports) so it can run under node:test. */
export type AnswerMode = "he" | "latin";
export type Prefs = {
  /** null until the learner has picked; typing exercises then use Hebrew and show a hint. */
  answerMode: AnswerMode | null;
  translit: boolean;
  niqqud: boolean;
};

export const DEFAULTS: Prefs = { answerMode: null, translit: true, niqqud: true };

export function parsePrefs(raw: string | null): Prefs {
  if (!raw) return DEFAULTS;
  try {
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      answerMode: p.answerMode === "he" || p.answerMode === "latin" ? p.answerMode : null,
      translit: typeof p.translit === "boolean" ? p.translit : true,
      niqqud: typeof p.niqqud === "boolean" ? p.niqqud : true,
    };
  } catch {
    return DEFAULTS;
  }
}
