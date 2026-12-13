/**
 * Language-specific reading of the Latin transliteration the content stores (kh sh ts ch zh, a e i o u, ' for ayin/aleph).
 * The stored text stays the single source of truth; each interface language gets a spelling a native reader
 * pronounces correctly:
 *   fr  chalom, toda, khag  (sh -> ch, u -> ou, e -> é, ch -> tch, soft g -> gu, intervocalic s -> ss)
 *   es  shalom, jag         (kh -> j, ke/ki -> que/qui, ge/gi -> gue/gui)
 *   uk  шалом, хаґ          (Ukrainian г is [ɦ] and ґ is the hard [g], so gimel is ґ and he is г)
 *   ru  шалом, хаг
 * en and he keep the stored spelling. `toCoreTranslit` goes the other way for typed Latin-letter answers.
 */
export type TranslitLang = "en" | "ru" | "he" | "uk" | "es" | "fr";

const FOLD: Record<string, string> = {
  á: "a", à: "a", â: "a", ä: "a", é: "e", è: "e", ê: "e", í: "i", ì: "i", î: "i", ó: "o", ò: "o", ô: "o", ú: "u", ù: "u", û: "u",
  ʿ: "'", ʕ: "'", ʾ: "'", "’": "'", "ʼ": "'", ɔ: "o", ə: "e", ɛ: "e", ḥ: "kh", ṭ: "t", ṣ: "ts", š: "sh", ś: "s",
};
const VOWELS = "aeiou";
const isVowel = (c: string | undefined) => !!c && VOWELS.includes(c);

function fold(text: string): string {
  let out = "";
  for (const ch of text.toLowerCase()) out += FOLD[ch] ?? ch;
  return out;
}

function recase(source: string, out: string): string {
  const first = source.trim()[0];
  return first && first !== first.toLowerCase() && out ? out[0].toUpperCase() + out.slice(1) : out;
}

function frWord(w: string): string {
  let out = "";
  for (let i = 0; i < w.length; ) {
    const rest = w.slice(i);
    const prev = w[i - 1];
    const next = w[i + 1];
    const take = (src: string, dst: string) => {
      out += dst;
      i += src.length;
    };
    if (rest.startsWith("kh")) take("kh", "kh");
    else if (rest.startsWith("sh")) take("sh", "ch");
    else if (rest.startsWith("ch")) take("ch", "tch");
    else if (rest.startsWith("zh")) take("zh", "j");
    else if (rest.startsWith("tz") || rest.startsWith("ts")) take("ts", "ts");
    else if (rest.startsWith("ay") && !isVowel(w[i + 2])) take("ay", "aï");
    else if (rest.startsWith("ai") && !isVowel(w[i + 2])) take("ai", "aï");
    else if ((rest.startsWith("ey") || rest.startsWith("ei")) && !isVowel(w[i + 2])) take("ey", "éï");
    else if (rest.startsWith("oy") && !isVowel(w[i + 2])) take("oy", "oï");
    else if (w[i] === "u") take("u", "ou");
    else if (w[i] === "e") take("e", "é");
    else if (w[i] === "q") take("q", "k");
    else if (w[i] === "j") take("j", "dj");
    else if (w[i] === "g" && (next === "e" || next === "i")) take("g", "gu");
    else if (w[i] === "s" && isVowel(prev) && isVowel(next)) take("s", "ss");
    else take(w[i], w[i]);
  }
  return out;
}

function esWord(w: string): string {
  let out = "";
  for (let i = 0; i < w.length; ) {
    const rest = w.slice(i);
    const next = w[i + 1];
    const take = (src: string, dst: string) => {
      out += dst;
      i += src.length;
    };
    if (rest.startsWith("kh")) take("kh", "j");
    else if (rest.startsWith("sh")) take("sh", "sh");
    else if (rest.startsWith("ch")) take("ch", "ch");
    else if (rest.startsWith("zh")) take("zh", "zh");
    else if (rest.startsWith("tz") || rest.startsWith("ts")) take("ts", "ts");
    else if ((w[i] === "k" || w[i] === "q") && (next === "e" || next === "i")) take(w[i], "qu");
    else if (w[i] === "q") take("q", "k");
    else if (w[i] === "j") take("j", "dy");
    else if (w[i] === "g" && (next === "e" || next === "i")) take("g", "gu");
    else take(w[i], w[i]);
  }
  return out;
}

const CYR_CONS: Record<string, string> = {
  b: "б", v: "в", d: "д", z: "з", t: "т", l: "л", m: "м", n: "н", p: "п", f: "ф", s: "с", r: "р", k: "к", q: "к", c: "к", x: "кс", w: "в",
};

function cyrWord(w: string, lang: "uk" | "ru"): string {
  const uk = lang === "uk";
  let out = "";
  for (let i = 0; i < w.length; ) {
    const rest = w.slice(i);
    const prev = w[i - 1];
    const next = w[i + 1];
    const take = (src: string, dst: string) => {
      out += dst;
      i += src.length;
    };
    if (rest.startsWith("kh")) take("kh", "х");
    else if (rest.startsWith("sh")) take("sh", "ш");
    else if (rest.startsWith("ch")) take("ch", "ч");
    else if (rest.startsWith("zh")) take("zh", "ж");
    else if (rest.startsWith("tz") || rest.startsWith("ts")) take("ts", "ц");
    else if (w[i] === "j") take("j", "дж");
    else if (w[i] === "g") take("g", uk ? "ґ" : "г");
    else if (w[i] === "h") take("h", uk ? "г" : "х");
    else if (w[i] === "y") {
      if (next === "a") take("ya", "я");
      else if (next === "u") take("yu", "ю");
      else if (next === "o") take("yo", "йо");
      else if (next === "e") take("ye", uk ? "є" : "йе");
      else if (next === "i") take("yi", uk ? "ї" : "йи");
      else take("y", "й");
    } else if (w[i] === "a") take("a", "а");
    else if (w[i] === "e") take("e", !uk && (i === 0 || isVowel(prev) || prev === "'") ? "э" : "е");
    else if (w[i] === "i") take("i", uk ? "і" : "и");
    else if (w[i] === "o") take("o", "о");
    else if (w[i] === "u") take("u", "у");
    else if (w[i] === "'") take("'", "’");
    else if (CYR_CONS[w[i]]) take(w[i], CYR_CONS[w[i]]);
    else take(w[i], w[i]);
  }
  return out;
}

/** Spelling of a stored Latin transliteration for the given interface language. */
export function adaptTranslit(lang: string, latin: string | null | undefined): string {
  if (!latin) return "";
  if (lang !== "fr" && lang !== "es" && lang !== "uk" && lang !== "ru") return latin;
  const parts = fold(latin).split(/([^a-z']+)/);
  const word = lang === "fr" ? frWord : lang === "es" ? esWord : (w: string) => cyrWord(w, lang);
  return recase(latin, parts.map((p, i) => (i % 2 === 0 && p ? word(p) : p)).join(""));
}

const CYR_TO_LAT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", ґ: "g", д: "d", е: "e", є: "ye", ж: "zh", з: "z", и: "i", і: "i", ї: "yi", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ю: "yu", я: "ya", ы: "i", э: "e",
  ь: "", ъ: "", "’": "'", "ʼ": "'",
};

/**
 * Best-effort inverse used for typed Latin-letter answers: it maps what a learner of that language would
 * write ("chalom", "шалом", "jag") onto the stored spelling ("shalom", "khag"). Text that is already in the
 * stored spelling passes through unchanged.
 */
export function toCoreTranslit(lang: string, typed: string): string {
  let t = typed.toLowerCase().trim();
  if (lang === "uk" || lang === "ru") {
    let out = "";
    for (const ch of t) out += CYR_TO_LAT[ch] ?? ch;
    return out;
  }
  if (lang === "fr") {
    t = t.replace(/tch/g, "\u0001").replace(/ch/g, "sh").replace(/\u0001/g, "ch").replace(/ou/g, "u");
    t = t.replace(/gu(?=[ei])/g, "g").replace(/ss/g, "s").replace(/dj/g, "j");
    return fold(t.replace(/ï/g, "i"));
  }
  if (lang === "es") {
    t = t.replace(/qu(?=[ei])/g, "k").replace(/gu(?=[ei])/g, "g").replace(/j/g, "kh").replace(/dy/g, "j");
    return fold(t);
  }
  return t;
}
