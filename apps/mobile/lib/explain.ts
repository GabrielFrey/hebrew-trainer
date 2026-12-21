/**
 * The explanation shown before a lesson: hand-written grammar topics (content/grammar-topics.json)
 * chosen from what the lesson's words are, plus a card for every word built from the catalog's own data.
 * Pure: no React Native imports. Nothing is invented where the data has no value.
 */
export type Row = Record<string, string | null | undefined>;

export type Paradigm = {
  root: string;
  binyan: string;
  infinitive: string;
  infinitive_pointed?: string;
  present?: Record<string, { plain: string; pointed: string }>;
  past?: Record<string, { plain: string; pointed: string }>;
  future?: Record<string, { plain: string; pointed: string }>;
};

export type GuideLesson = { slug: string; level: string; kind?: string; vocabulary: Row[] };
export type GuideTopic = { id: string; examples: number[] };
export type GuideWord = { row: Row; family: Row[]; forms: Array<{ key: "infinitive" | "present" | "past" | "future"; he: string }> };
export type Guide = { topics: GuideTopic[]; words: GuideWord[] };

const plain = (value: unknown) => String(value || "").replace(/[֑-ׇ]/g, "");
const rootKey = (value: unknown) => plain(value).replace(/[^א-ת]/g, "");
export const heOf = (row: Row) => plain(row.unpointed || row.lemma);
const isText = (row: Row) => row.kind === "line" || row.kind === "verse";
const verb = (row: Row) => row.pos === "verb" || Boolean(row.binyan);

/** Topics that follow from a word. The order breaks ties. */
const FROM_WORD: Array<[string, (row: Row, lesson: GuideLesson) => boolean]> = [
  ["bible", (row, lesson) => row.kind === "verse" || lesson.level === "literary"],
  ["slang", (row) => row.kind === "slang"],
  ["idiom", (row, lesson) => row.kind === "idiom" || lesson.level === "idioms"],
  ["infinitive", (row) => verb(row) && !row.tense && heOf(row).startsWith("ל")],
  ["present", (row) => row.tense === "present"],
  ["past", (row) => row.tense === "past"],
  ["future", (row) => row.tense === "future"],
  ["paal", (row) => row.binyan === "paal"],
  ["piel", (row) => row.binyan === "piel"],
  ["hifil", (row) => row.binyan === "hifil"],
  ["hitpael", (row) => row.binyan === "hitpael"],
  ["nifal", (row) => row.binyan === "nifal"],
  ["passive", (row) => row.binyan === "pual" || row.binyan === "hufal"],
  ["root", (row) => Boolean(row.root)],
  ["smichut", (row) => row.construction === "smichut"],
  ["masculine", (row) => row.pos === "noun" && row.gender === "m"],
  ["feminine", (row) => row.pos === "noun" && row.gender === "f"],
  ["adjective", (row) => row.pos === "adj"],
  ["adverb", (row) => row.pos === "adv"],
  ["preposition", (row) => row.pos === "prep"],
  ["pronoun", (row) => row.pos === "pron"],
  ["conjunction", (row) => row.pos === "conj"],
  ["phrase", (row) => !isText(row) && heOf(row).trim().includes(" ")],
];

const FIRST_STEPS = ["masculine", "feminine", "adjective", "pronoun", "adverb", "preposition", "conjunction", "phrase", "infinitive", "present", "slang", "idiom"];

/** Topics every level needs, whatever the words are. */
function general(level: string): string[] {
  if (level === "starter") return ["vowels", "finals", "bkp", "stress", "memory"];
  if (level === "beginner") return ["article", "yesh", "questions", "shel", "plural", "negation", "prefixes", "et", "vowels", "bkp", "finals", "stress", "memory"];
  return ["prefixes", "et", "article", "plural", "yesh", "shel", "negation", "questions", "stress", "memory"];
}

/**
 * Two topics from the words and one general topic per lesson, always the ones used least so far, so
 * neighbouring lessons explain different things and each topic keeps coming back.
 */
export function assignTopics(lessons: GuideLesson[]): Map<string, string[]> {
  const used = new Map<string, number>();
  const least = (ids: string[], count: number) =>
    ids
      .map((id, order) => ({ id, order, n: used.get(id) || 0 }))
      .sort((a, b) => a.n - b.n || a.order - b.order)
      .slice(0, count)
      .map((item) => item.id);
  const out = new Map<string, string[]>();
  for (const lesson of lessons) {
    if (lesson.kind === "exam" || lesson.kind === "checkpoint" || lesson.kind === "legendary") continue;
    const fits = FROM_WORD.filter(([id, test]) => {
      if (lesson.level === "starter") return false;
      if (lesson.level === "beginner" && !FIRST_STEPS.includes(id)) return false;
      return lesson.vocabulary.some((row) => test(row, lesson));
    }).map(([id]) => id);
    const picked = least(fits, 2);
    const extra = least(general(lesson.level).filter((id) => !picked.includes(id)), 3 - picked.length);
    const topics = [...picked, ...extra];
    for (const id of topics) used.set(id, (used.get(id) || 0) + 1);
    out.set(lesson.slug, topics);
  }
  return out;
}

export function familyIndex(rows: Iterable<Row>): Map<string, Row[]> {
  const index = new Map<string, Row[]>();
  for (const row of rows) {
    const key = rootKey(row.root);
    if (!key || isText(row)) continue;
    const list = index.get(key) || [];
    if (!list.some((other) => heOf(other) === heOf(row))) list.push(row);
    index.set(key, list);
  }
  return index;
}

/** The conjugation table's entry for a word, only when spelling and pattern agree. */
function paradigmFor(row: Row, paradigms: Paradigm[]): Paradigm | undefined {
  if (!verb(row)) return undefined;
  const he = heOf(row);
  const same = (item: Paradigm) => !row.binyan || item.binyan === row.binyan;
  return (
    paradigms.find((item) => same(item) && plain(item.infinitive) === he) ||
    paradigms.find((item) => Boolean(row.binyan) && same(item) && [item.present?.ms, item.past?.["3ms"], item.future?.["3ms"]].some((form) => form && plain(form.plain) === he))
  );
}

function formsOf(paradigm: Paradigm | undefined): GuideWord["forms"] {
  if (!paradigm) return [];
  const list = (cells: Array<{ pointed: string } | undefined>) => cells.map((cell) => cell?.pointed).filter(Boolean).join(" · ");
  const { present, past, future } = paradigm;
  // Pu'al and huf'al have no infinitive; the table marks that with a dash, which is not a form to show.
  const infinitive = [paradigm.infinitive_pointed, paradigm.infinitive].find((form) => form && form !== "—") || "";
  return [
    { key: "infinitive" as const, he: infinitive },
    { key: "present" as const, he: list([present?.ms, present?.fs, present?.mp, present?.fp]) },
    { key: "past" as const, he: list([past?.["1sg"], past?.["3ms"], past?.["3fs"], past?.["3pl"]]) },
    { key: "future" as const, he: list([future?.["1sg"], future?.["3ms"], future?.["3fs"], future?.["3pl"]]) },
  ].filter((item) => item.he);
}

export function buildGuide(lesson: GuideLesson, topics: string[], families: Map<string, Row[]>, paradigms: Paradigm[]): Guide {
  return {
    topics: topics.map((id) => {
      const test = FROM_WORD.find(([name]) => name === id)?.[1];
      const examples = test ? lesson.vocabulary.flatMap((row, i) => (test(row, lesson) && !isText(row) ? [i] : [])) : [];
      return { id, examples: examples.slice(0, 5) };
    }),
    words: lesson.vocabulary.map((row) => ({
      row,
      family: (families.get(rootKey(row.root)) || []).filter((other) => heOf(other) !== heOf(row)).slice(0, 4),
      forms: formsOf(paradigmFor(row, paradigms)),
    })),
  };
}
