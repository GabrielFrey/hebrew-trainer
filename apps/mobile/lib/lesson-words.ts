/**
 * Which Hebrew words a lesson's tasks may show. Pure: no React Native imports.
 *
 * A word is allowed in a lesson when the lesson declares it, when an earlier lesson on the course path
 * declared it, or when it is a function word. A form with a one- or two-letter prefix (ב, ה, ו, ל, מ, ש, כ)
 * of an allowed word is allowed too, so "בבית" needs only "בית".
 */
const NIKUD = /[֑-ׇ]/g;
const EDGE = /^[\s.,!?;:"'״׳()[\]«»“”„—–-]+|[\s.,!?;:"'״׳()[\]«»“”„—–-]+$/g;
const HEBREW = /[א-ת]/;
const PREFIX = "בהולמשכ";

/** Function words. They hold a phrase together and are never taught as a card. */
export const SERVICE_WORDS: ReadonlySet<string> = new Set(
  ("אני אתה את אתם אתן הוא היא אנחנו הם הן זה זאת זו אלה אלו מה מי איפה למה מתי איך לא כן אין יש של עם על אל מן מ ב ל כ ו ה ש כי אם או גם רק עוד כבר מאוד כל אבל לי לך לו לה לנו לכם להם בי בך בו בה בנו אותי אותך אותו אותה אותנו הנה פה שם כאן עכשיו היה הייתי היינו יהיה").split(" "),
);

/** The Hebrew words of a text, without vowel points and punctuation. A maqaf separates words. */
export function hebrewTokens(text: unknown): string[] {
  if (typeof text !== "string" || !HEBREW.test(text)) return [];
  return text
    .replace(/־/g, " ")
    .split(/\s+/)
    .map((piece) => piece.replace(EDGE, "").replace(NIKUD, ""))
    .filter((piece) => piece && HEBREW.test(piece));
}

type Row = Record<string, unknown>;
type CourseLesson = { slug: string; level?: string; kind?: string; vocabulary?: Row[] };

/** For each lesson, a test that says whether a Hebrew word may appear in its tasks. */
export function makeWordGate(
  lessons: CourseLesson[],
  levelOrder: string[],
  skip: (kind?: string) => boolean,
  /** Defective spelling -> full spelling. Pointed text loses its vowels as "שלחן"; the word list holds "שולחן". */
  variants: Readonly<Record<string, string>> = {},
) {
  const norm = (token: string) => (Object.prototype.hasOwnProperty.call(variants, token) ? variants[token] : token);
  const path = lessons
    .map((lesson, at) => ({ lesson, at }))
    .filter(({ lesson }) => !skip(lesson.kind) && lesson.kind !== "exam")
    .sort((a, b) => levelOrder.indexOf(a.lesson.level || "") - levelOrder.indexOf(b.lesson.level || "") || a.at - b.at)
    .map(({ lesson }) => lesson);
  const position = new Map<string, number>();
  const firstSeen = new Map<string, number>();
  path.forEach((lesson, index) => {
    position.set(lesson.slug, index);
    for (const row of lesson.vocabulary || []) {
      // The pointed form drops letters the plain spelling keeps (שְׁתַּיִם / שתיים), so both count.
      for (const token of [...hebrewTokens(row.lemma), ...hebrewTokens(row.unpointed), ...hebrewTokens(row.pointed)]) {
        const key = norm(token);
        if (!firstSeen.has(key)) firstSeen.set(key, index);
      }
    }
  });
  return (slug: string): ((token: string) => boolean) | null => {
    const at = position.get(slug);
    if (at === undefined) return null;
    const known = (token: string) => {
      const seen = firstSeen.get(norm(token));
      return seen !== undefined && seen <= at;
    };
    return (token: string) => {
      if (token.length < 2 || SERVICE_WORDS.has(token) || known(token)) return true;
      for (let cut = 1; cut <= 2 && token.length - cut >= 2; cut++) {
        if (!PREFIX.includes(token[cut - 1])) break;
        const rest = token.slice(cut);
        if (known(rest) || SERVICE_WORDS.has(rest)) return true;
      }
      return false;
    };
  };
}
