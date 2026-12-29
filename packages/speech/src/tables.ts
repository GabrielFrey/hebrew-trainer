/**
 * Data for the pronunciation comparison. No Hebrew here is invented: every number form is a word of the app's
 * own content (checked by packages/grading/test/pronunciation-compare.test.ts).
 */

/** The recognizer may write a digit for a spoken number. Forms missing from the content are left out on purpose. */
export const NUMBER_WORDS: Record<string, readonly string[]> = {
  "0": ["אפס"],
  "1": ["אחת", "אחד"],
  "2": ["שתיים", "שני"],
  "3": ["שלוש", "שלושה"],
  "4": ["ארבע", "ארבעה"],
  "5": ["חמש"],
  "6": ["שש", "שישה"],
  "7": ["שבע", "שבעה"],
  "8": ["שמונה"],
  "9": ["תשע", "תשעה"],
  "10": ["עשר", "עשרה"],
  "20": ["עשרים"],
  "100": ["מאה"],
};

export type SoundClass = { letters: string; approved: boolean };

/**
 * Letters that sound alike in everyday Israeli speech. A class works only once `approved` is true, and that needs
 * the owner's word after a native speaker has looked at it (content/review/NATIVE_REVIEW.md, "Pronunciation").
 */
export const SOUND_CLASSES: readonly SoundClass[] = [
  { letters: "אע", approved: false },
  { letters: "חכ", approved: false },
  { letters: "טת", approved: false },
];
