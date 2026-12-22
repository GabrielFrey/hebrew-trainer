/**
 * Pointed verb form → full spelling without vowel points (ktiv male), by the Academy's main rules:
 * holam and qubuts add ו, hiriq in an open syllable (or before a doubled letter) adds י, a consonantal ו/י
 * inside the word is doubled. Used by scripts/import_verbs_tsv.mjs; tested against the existing verbs.json
 * and lesson vocabulary pairs before any output is used (`node scripts/ktiv_male.mjs --test`).
 */
const LETTER = /[\u05D0-\u05EA]/;
const SHVA = "\u05B0";
const HIRIQ = "\u05B4";
const HOLAM = "\u05B9";
const HOLAM_VAV = "\u05BA";
const QUBUTS = "\u05BB";
const DAGESH = "\u05BC";
const VOWELS = /[\u05B1-\u05BB\u05C7]/;

/** Split into letters with their marks. */
function clusters(word) {
  const out = [];
  for (const ch of word.normalize("NFD")) {
    if (LETTER.test(ch)) out.push({ l: ch, m: "" });
    else if (out.length && /[\u0591-\u05C7]/.test(ch)) out[out.length - 1].m += ch;
    else out.push({ l: ch, m: "", other: true });
  }
  return out;
}

const has = (c, mark) => Boolean(c && c.m.includes(mark));

function convertWord(word) {
  const cs = clusters(word);
  let out = "";
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (c.other) {
      out += c.l;
      continue;
    }
    const next = cs[i + 1];
    const prev = cs[i - 1];
    const first = i === 0 || Boolean(prev?.other);
    const last = !next || Boolean(next.other);
    // Vav: holam male (וֹ) and shuruk (וּ) are vowel letters; a vav with any other vowel inside the word is doubled.
    if (c.l === "ו") {
      const vowelLetter = has(c, HOLAM) || has(c, HOLAM_VAV) || (has(c, DAGESH) && !has(c, SHVA) && !VOWELS.test(c.m.replace(DAGESH, "")));
      if (!vowelLetter && !first && !last && (VOWELS.test(c.m) || has(c, SHVA)) && prev?.l !== "ו") {
        out += "וו";
        continue;
      }
      out += "ו";
      continue;
    }
    // Yod with its own vowel inside the word (consonantal) is doubled, unless it already stands next to a yod.
    const nextIsFinalHe = next?.l === "ה" && (!cs[i + 2] || cs[i + 2].other);
    if (c.l === "י" && !first && !last && !nextIsFinalHe && !has(c, HIRIQ) && (VOWELS.test(c.m) || (has(c, SHVA) && (has(c, DAGESH) || has(prev, SHVA)))) && prev?.l !== "י" && next?.l !== "י" && prev?.l !== "ו" && !has(prev, QUBUTS) && !has(prev, HOLAM)) {
      out += "יי";
      continue;
    }
    out += c.l;
    if (has(c, HOLAM) && next && next.l !== "ו" && !(next.l === "א" && !VOWELS.test(next.m) && !has(next, SHVA) && cs[i + 2] && !cs[i + 2].other)) out += "ו";
    else if (has(c, QUBUTS)) out += "ו";
    else if (has(c, HIRIQ) && !(c.l === "י" && !first) && next && !next.other && next.l !== "י" && (!has(next, SHVA) || has(next, DAGESH)) && !last && !(next.l === "א" && !VOWELS.test(next.m))) out += "י";
  }
  return out;
}

export function ktivMale(pointed) {
  return pointed
    .split(/(\s+|־)/)
    .map((part) => (/[\u05D0-\u05EA]/.test(part) ? convertWord(part) : part))
    .join("")
    .replace(/־/g, "-");
}

if (process.argv.includes("--test")) {
  const { readFileSync } = await import("node:fs");
  const strip = (s) => s.normalize("NFD").replace(/[\u0591-\u05C7]/g, "");
  const pairs = [];
  const verbs = JSON.parse(readFileSync("apps/mobile/content/verbs.json", "utf8")).paradigms;
  for (const p of verbs) for (const t of ["present", "past", "future"]) for (const [k, f] of Object.entries(p[t] || {})) pairs.push(["base", `${p.id} ${t}/${k}`, f.pointed, f.plain]);
  const lessons = JSON.parse(readFileSync("apps/mobile/content/sourced-lessons.json", "utf8")).lessons;
  for (const l of lessons) for (const v of l.vocabulary) if (v.pos === "verb" && v.pointed && v.unpointed) pairs.push(["lessons", `${l.slug} ${v.lemma}`, v.pointed, v.unpointed]);
  const res = {};
  const bad = [];
  for (const [src, id, pointed, plain] of pairs) {
    const got = ktivMale(pointed);
    const ok = strip(got) === strip(plain);
    res[src] = res[src] || { n: 0, ok: 0 };
    res[src].n++;
    if (ok) res[src].ok++;
    else bad.push(`${src} ${id}: ${pointed} → ${got} (expected ${plain})`);
  }
  console.log(res);
  console.log(bad.slice(0, Number(process.argv[process.argv.indexOf("--test") + 1]) || 40).join("\n"));
}
