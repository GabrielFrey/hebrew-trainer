/**
 * Deterministic Hebrew (niqqud) -> Latin transliteration in the same plain "Israeli" style the
 * hand-built lexicon uses (kh, ts, sh, no diacritics, no stress marks, no gemination).
 *
 * It only ever reads the vowel points that are present; it never guesses a vowel for unpointed
 * text (those words come back with `complete: false`). Shva is the one genuinely ambiguous sign
 * (silent vs "e"), so every word where the rule had to choose is reported in `uncertain`.
 */

const SHVA = "\u05B0";
const DAGESH = "\u05BC";
const SHIN_DOT = "\u05C1";
const SIN_DOT = "\u05C2";
const HOLAM = "\u05B9";
const HOLAM_HASER = "\u05BA";

const VOWELS: Record<string, string> = {
  "\u05B1": "e", // hataf segol
  "\u05B2": "a", // hataf patach
  "\u05B3": "o", // hataf qamats
  "\u05B4": "i", // hiriq
  "\u05B5": "e", // tsere
  "\u05B6": "e", // segol
  "\u05B7": "a", // patach
  "\u05B8": "a", // qamats
  [HOLAM]: "o",
  [HOLAM_HASER]: "o",
  "\u05BB": "u", // qubuts
  "\u05C7": "o", // qamats qatan
};
const LONG = new Set(["\u05B8", "\u05B5", HOLAM, HOLAM_HASER]);

const BASE: Record<string, string> = {
  א: "", ב: "v", ג: "g", ד: "d", ה: "h", ו: "v", ז: "z", ח: "kh", ט: "t", י: "y", כ: "kh", ך: "kh",
  ל: "l", מ: "m", ם: "m", נ: "n", ן: "n", ס: "s", ע: "", פ: "f", ף: "f", צ: "ts", ץ: "ts", ק: "k",
  ר: "r", ש: "sh", ת: "t",
};
const DAGESH_BASE: Record<string, string> = { ב: "b", כ: "k", ך: "k", פ: "p", ף: "p" };
const GERESH_BASE: Record<string, string> = { ג: "j", ז: "zh", צ: "ch", ץ: "ch", ח: "kh", ת: "t" };

const LETTER = /[\u05D0-\u05EA]/;
const MARK = /[\u0591-\u05C7]/;

type Cluster = { c: string; marks: Set<string>; geresh: boolean };

export type TranslitResult = {
  /** Latin text for the whole input (words joined by single spaces). */
  text: string;
  /** False when a Hebrew word had no vowel points at all, so its vowels would be a guess. */
  complete: boolean;
  /** Words whose reading depended on a shva choice (silent vs "e"). */
  uncertain: string[];
};

function clusters(word: string): Cluster[] {
  const out: Cluster[] = [];
  const chars = [...word.normalize("NFD")];
  for (const ch of chars) {
    if (LETTER.test(ch)) out.push({ c: ch, marks: new Set(), geresh: false });
    else if ((ch === "\u05F3" || ch === "'" || ch === "\u2019") && out.length) out[out.length - 1].geresh = true;
    else if (MARK.test(ch) && out.length) out[out.length - 1].marks.add(ch);
  }
  return out;
}

function vowelOf(cl: Cluster): string | null {
  for (const m of cl.marks) if (VOWELS[m]) return m;
  return null;
}

// Word-initial shva: the hand-built lexicon reads these prefix-like letters with "e" (le-, me-, be-, ...).
const START_E = new Set(["ל", "מ", "י", "נ", "ר", "ו", "ח", "ב", "ש", "כ", "ד", "ט", "ה", "א", "ע"]);

function word(raw: string, flags: { uncertain: boolean; unpointed: boolean }): string {
  const cs = clusters(raw);
  if (!cs.length) return "";
  const hasAnyMark = cs.some((c) => c.marks.size > 0);
  if (!hasAnyMark && cs.length > 1) flags.unpointed = true;
  else if (hasAnyMark) {
    // Partially pointed words: a plain consonant with no sign at all, or a guttural followed by an unmarked vav/yod.
    cs.forEach((c, i) => {
      if (c.marks.size || c.geresh) return;
      const nx = cs[i + 1];
      const carriesMater = nx && nx.c === "ו" && (nx.marks.has(HOLAM) || nx.marks.has(HOLAM_HASER) || nx.marks.has(DAGESH));
      if (i < cs.length - 1 && !"אהויע".includes(c.c) && !carriesMater) flags.unpointed = true;
      const pv = i > 0 ? vowelOf(cs[i - 1]) : null;
      const aiEnding = nx && nx.c === "י" && (pv === "\u05B7" || pv === "\u05B8" || pv === "\u05B6" || pv === "\u05B5");
      if ("אע".includes(c.c) && nx && "וי".includes(nx.c) && !nx.marks.size && !aiEnding) flags.unpointed = true;
    });
  }
  let out = "";
  const last = cs.length - 1;
  for (let i = 0; i <= last; i++) {
    const cl = cs[i];
    const prev = i > 0 ? cs[i - 1] : null;
    const next = i < last ? cs[i + 1] : null;
    const vm = vowelOf(cl);
    const vowel = vm ? VOWELS[vm] : "";
    const hasDagesh = cl.marks.has(DAGESH);
    const shva = cl.marks.has(SHVA);
    const prevHasVowel = prev ? Boolean(vowelOf(prev)) || prev.marks.has(SHVA) : false;
    const prevVm = prev ? vowelOf(prev) : null;

    if (cl.c === "ו") {
      if (hasDagesh && !vm && !shva && (i === 0 || !prevHasVowel)) {
        out += "u";
        continue;
      }
      if ((vm === HOLAM || vm === HOLAM_HASER) && i > 0 && !prevHasVowel) {
        out += "o";
        continue;
      }
      if ((vm === HOLAM || vm === HOLAM_HASER) && i === 0 && cs.length === 1) {
        out += "o";
        continue;
      }
      if (!vm && !shva && !hasDagesh && next && next.c === "ו" && i < last) {
        continue; // doubled vav is one "v"
      }
      out += hasDagesh && !vm ? "vu" : "v";
      out += vowel;
      if (shva) out += shvaSound(cs, i, flags);
      continue;
    }
    if (cl.c === "י" && !vm && !shva && i === last && i > 0 && prev && prev.c === "ו" && prev.marks.has(DAGESH)) {
      out += "i"; // final -ui
      continue;
    }
    if (cl.c === "י" && !vm && !shva && i > 0) {
      if (prevVm === "\u05B4" || prevVm === "\u05B5" || prevVm === "\u05B6") continue; // mater yod
      if (prevVm === "\u05B8" && next && next.c === "ו" && i + 1 === last && next.marks.size === 0) continue; // -āyw is "av"
      if (prevVm === "\u05B7" || prevVm === "\u05B8") {
        out += i === last ? "i" : "y";
        continue;
      }
      if (prevVm === HOLAM) {
        out += "y";
        continue;
      }
    }
    if (cl.c === "ה" && i === last && i > 0 && (!vm)) continue; // silent final he (also with mappiq)
    if ((cl.c === "ח" || cl.c === "ע" || (cl.c === "ה" && hasDagesh)) && i === last && i > 0 && vm === "\u05B7") {
      // furtive patach: sounded before the consonant
      out += "a" + (cl.c === "ח" ? "kh" : cl.c === "ה" ? "h" : "");
      continue;
    }
    let cons: string;
    if (cl.geresh && GERESH_BASE[cl.c]) cons = GERESH_BASE[cl.c];
    else if (cl.c === "ש") cons = cl.marks.has(SIN_DOT) ? "s" : "sh";
    else if (hasDagesh && DAGESH_BASE[cl.c]) cons = DAGESH_BASE[cl.c];
    else if (cl.c === "ה" && !vm && !shva && i > 0 && i < last) cons = "h";
    else cons = BASE[cl.c] ?? "";
    out += cons;
    if (vowel && !(vm === "\u05B0")) out += vowel;
    else if (shva) out += shvaSound(cs, i, flags);
  }
  return out;
}

/** Shva: silent after a short vowel / at word end; "e" on the second of two shvas; initial per lexicon habit. */
function shvaSound(cs: Cluster[], i: number, flags: { uncertain: boolean }): string {
  const last = cs.length - 1;
  if (i === last) return "";
  const prev = i > 0 ? cs[i - 1] : null;
  const next = cs[i + 1];
  if (i === 0) {
    flags.uncertain = true;
    // two consonants cannot be said together in some clusters; the lexicon reads "e" after prefix-like letters
    return START_E.has(cs[0].c) ? "e" : "";
  }
  if (prev && prev.marks.has(SHVA) && !(i - 1 === 0)) return "e";
  if (prev && prev.marks.has(SHVA) && i - 1 === 0) return "e";
  if (next && next.c === cs[i].c) return "e";
  const pv = prev ? vowelOf(prev) : null;
  if (pv && LONG.has(pv)) {
    flags.uncertain = true;
    return "";
  }
  return "";
}

export function transliterate(pointed: string): TranslitResult {
  const parts = pointed.split(/[\s\u05BE-]+/).filter(Boolean);
  const flags = { uncertain: false, unpointed: false };
  const words: string[] = [];
  const uncertain: string[] = [];
  let complete = true;
  for (const part of parts) {
    if (!LETTER.test(part)) {
      continue; // punctuation / digits / Latin
    }
    flags.uncertain = false;
    flags.unpointed = false;
    const w = word(part.replace(/[^\u0590-\u05FF'\u2019]/g, ""), flags);
    if (flags.unpointed) complete = false;
    if (flags.uncertain) uncertain.push(part);
    if (w) words.push(w);
  }
  return { text: words.join(" "), complete, uncertain };
}

const WORD_SPLIT = /[\s\u05BE-]+/;
const NIQQUD_RE = /[\u0591-\u05C7]/g;

/**
 * Transliterator that prefers the hand-checked lexicon (exact phrase, then word by word) and only
 * falls back to the vowel-point rules for words the lexicon does not contain.
 */
export function makeTransliterator(pairs: Array<[pointed: string, translit: string]>) {
  const votes = new Map<string, Map<string, number>>();
  const add = (key: string, value: string) => {
    if (!key || !value) return;
    const m = votes.get(key) || new Map<string, number>();
    m.set(value, (m.get(value) || 0) + 1);
    votes.set(key, m);
  };
  for (const [p, tr] of pairs) {
    const ps = p.split(WORD_SPLIT).map(cleanToken).filter(Boolean);
    const ts = tr.split(/\s+/).filter(Boolean);
    add(p.trim(), tr.trim());
    if (ps.length === ts.length) ps.forEach((tok, i) => add(tok, ts[i]));
  }
  const best = new Map<string, string>();
  for (const [k, m] of votes) best.set(k, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  // Unpointed spelling -> reading, only when every pointed form of that spelling reads the same.
  const bare = new Map<string, Set<string>>();
  for (const [k, v] of best) {
    if (k.includes(" ")) continue;
    const key = stripPointsForKey(k);
    const set = bare.get(key) || new Set<string>();
    set.add(v);
    bare.set(key, set);
  }
  const fn = function translit(pointed: string): TranslitResult & { source: "lexicon" | "rules" | "mixed" } {
    const whole = best.get(pointed.trim());
    if (whole) return { text: whole, complete: true, uncertain: [], source: "lexicon" };
    const parts = pointed.split(WORD_SPLIT).filter((x) => LETTER.test(x));
    const out: string[] = [];
    const uncertain: string[] = [];
    let complete = true;
    let fromRules = 0;
    for (const part of parts) {
      const known = best.get(part);
      if (known) {
        out.push(known);
        continue;
      }
      const barePart = stripPointsForKey(part).replace(/[^\u05D0-\u05EA]/g, "");
      const alt = !hasPoints(part) ? bare.get(barePart) : undefined;
      if (alt && alt.size === 1) {
        out.push([...alt][0]);
        continue;
      }
      const r = transliterate(part);
      fromRules += 1;
      if (r.text) out.push(r.text);
      if (!r.complete) complete = false;
      uncertain.push(...r.uncertain);
    }
    return { text: out.join(" "), complete, uncertain, source: fromRules === 0 ? "lexicon" : fromRules === parts.length ? "rules" : "mixed" };
  };
  /** Every lexicon reading of an unpointed spelling (several pointings can share one spelling). */
  const variants = (unpointed: string): string[] => [...(bare.get(unpointed.replace(/[^\u05D0-\u05EA]/g, "")) || [])];
  return Object.assign(fn, { variants });
}

function cleanToken(tok: string): string {
  return tok.replace(/[^\u0590-\u05FF'\u2019]/g, "");
}

export function hasHebrew(text: string): boolean {
  return /[\u05D0-\u05EA]/.test(text);
}

function hasPoints(text: string): boolean {
  return /[\u05B0-\u05C7]/.test(text);
}

export function stripPointsForKey(text: string): string {
  return text.replace(NIQQUD_RE, "");
}

/**
 * Canonical form for comparing what a learner typed in Latin letters with a stored
 * transliteration: case, accents, apostrophes, hyphens and spaces are ignored and common
 * spelling variants collapse (kh/ch/h/x, ts/tz, k/q/c, v/w, ee/ii -> i, oo/ou -> u, double
 * letters, ai/ay/ei/ey).
 */
export function normalizeTranslit(raw: string): string {
  let s = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  s = s.replace(/([aeiou])h(?=[\s\-'\u2019.,!?]|$)/g, "$1"); // toda / todah
  s = s.replace(/[\u02BC\u02BE\u02BF\u2019'`\-_.,!?;:"\u05F3\s]+/g, "");
  s = s.replace(/\u1e25/g, "kh").replace(/\u1e6d/g, "t").replace(/\u1e63/g, "ts");
  s = s
    .replace(/tz/g, "ts")
    .replace(/ch/g, "kh")
    .replace(/x/g, "kh")
    .replace(/ph/g, "f")
    .replace(/[qc]/g, "k")
    .replace(/w/g, "v")
    .replace(/ee|ii/g, "i")
    .replace(/oo|ou/g, "u")
    .replace(/ei|ey|ay|ai/g, "ai")
    .replace(/(.)\1+/g, "$1");
  return s;
}

function lev(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

export type TranslitGrade = { result: "correct" | "almost" | "incorrect"; normalized: string };

/** Tolerant check of a Latin-letter answer against the accepted transliterations. */
export function gradeTranslit(answer: string, accepted: string[], almostDistance = 1): TranslitGrade {
  const norm = normalizeTranslit(answer);
  if (!norm) return { result: "incorrect", normalized: norm };
  const norms = accepted.map(normalizeTranslit).filter(Boolean);
  if (norms.includes(norm)) return { result: "correct", normalized: norm };
  let best = Infinity;
  for (const n of norms) best = Math.min(best, lev(norm, n));
  const longest = Math.max(norm.length, ...norms.map((n) => n.length), 0);
  if (best <= almostDistance && longest >= 4) return { result: "almost", normalized: norm };
  return { result: "incorrect", normalized: norm };
}
