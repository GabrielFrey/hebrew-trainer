import alphabetData from "@/content/alphabet.json";
import curriculumData from "@/content/curriculum.json";
import published from "@/content/published.json";
import { gradeTranslit, hasHebrew, makeTransliterator } from "@biti/hebrew-text";

/**
 * Transliteration for any Hebrew string the UI shows. The hand-checked lexicon (word / slang / idiom
 * entries, alphabet examples, published vocabulary) always wins; words it does not know are read from
 * their vowel points. Words without vowel points are not guessed: they return "".
 */
type Item = { t: string; p?: string; tr?: string };
let engine: ReturnType<typeof makeTransliterator> | null = null;

function get() {
  if (engine) return engine;
  const pairs: Array<[string, string]> = [];
  for (const it of Object.values((curriculumData as unknown as { items: Record<string, Item> }).items)) {
    if ((it.t === "w" || it.t === "s" || it.t === "i") && it.p && it.tr) pairs.push([it.p, it.tr]);
  }
  for (const l of (alphabetData as unknown as { letters: Array<{ example?: { he: string; translit: string } }> }).letters) {
    if (l.example?.translit) pairs.push([l.example.he, l.example.translit]);
  }
  for (const lesson of (published as unknown as { lessons: Array<{ vocabulary: Array<{ pointed?: string; translit?: string }> }> }).lessons) {
    for (const v of lesson.vocabulary) if (v.pointed && v.translit) pairs.push([v.pointed, v.translit]);
  }
  engine = makeTransliterator(pairs);
  return engine;
}

/** Latin reading of a (pointed) Hebrew string, or "" when it cannot be derived safely. */
export function translitOf(he: string | null | undefined): string {
  if (!he || !hasHebrew(he)) return "";
  const r = get()(he);
  return r.complete ? r.text : "";
}

/** Every known reading of an unpointed spelling (used to grade Latin-letter answers). */
export function translitVariants(unpointed: string): string[] {
  return get().variants(unpointed);
}

/** Hebrew runs (a word or a phrase) inside a localized sentence such as "What does שלום mean?". */
export function hebrewRuns(text: string): string[] {
  return text.match(/[\u0590-\u05FF][\u0590-\u05FF'\u05F3\u05BE\s]*[\u0590-\u05FF]|[\u0590-\u05FF]/g)?.map((s) => s.trim()) || [];
}

export type TranslitMatch = ReturnType<typeof gradeTranslit>;
export { gradeTranslit };
