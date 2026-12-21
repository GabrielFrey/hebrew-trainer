/**
 * Offensive names and nicknames, checked before the server does (App Store guideline 1.2).
 * The database has the last word: the same lists and steps are in
 * supabase/migrations/20261220130000_social_names.sql, and a test keeps the two in step.
 */

/** Lower case, no accents or niqqud, no final Hebrew letters. */
export const NAME_WORDS = {
  /** Inside any word. */
  anywhere: [
    "fuck", "nigger", "nigga", "faggot", "asshole", "hitler", "pizd", "blyad", "blyat", "shlyuh",
    "sharmut", "kusemek", "пизд", "бляд", "блят", "шлюх", "пидор", "пидар", "педераст", "долбоеб",
    "гитлер", "гітлер", "наеб", "заеб", "выеб", "уебищ", "уебок", "שרמוט", "כוסאמק", "היטלר",
  ],
  /** At the start of a word. */
  starts: [
    "shit", "bullshit", "bitch", "whore", "porn", "rapist", "motherf", "dickhead", "cocksuck",
    "retard", "pidor", "pidar", "mudak", "nahuy", "nahui", "zalup", "хуи", "хуе", "хуя", "хуев",
    "нахуи", "похуи", "охуе", "ебан", "еблан", "ебат", "ебал", "ебуч", "мудак", "мудил", "мудоз",
    "гандон", "залуп", "говн", "гівн", "дебил", "порно", "нацист", "підор", "підар", "довбои", "ібану",
    "ібати", "курв", "מזדיינ", "מניאכ", "קוקסינל", "ערבוש",
  ],
  /** A word or phrase of its own. */
  whole: [
    "cunt", "cunts", "twat", "fag", "fags", "slut", "sluts", "nazi", "nazis", "wanker", "pussy",
    "penis", "vagina", "chink", "suka", "cyka", "puta", "puto", "putas", "mierda", "cabron", "pendejo",
    "merde", "connard", "connasse", "salope", "pute", "encule", "сука", "суки", "сучка", "сучки",
    "бля", "хуило", "жопа", "педик", "жид", "жиды", "хохол", "хохлы", "кацап", "кацапи", "москаль",
    "москалі", "чурка", "чурки", "хач", "זונה", "זונות", "נאצי", "נאצימ", "son of a bitch",
    "kill yourself", "hijo de puta", "כוס אמק", "בנ זונה",
  ],
};

const CYRILLIC = "асеорхукмтвні";
const LATIN = "aceopxykmtbhi";

function translate(text: string, from: string, to: string): string {
  return Array.from(text, (ch) => {
    const i = from.indexOf(ch);
    return i < 0 ? ch : to[i];
  }).join("");
}

/** Readings of a name: lookalike letters folded to one alphabet, with and without digits read as letters. */
export function nameForms(name: string): string[] {
  const plain = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f\u0591-\u05c7\u200b-\u200f\u2060\ufeff]/g, "");
  const base = translate(plain, "ךםןףץ", "כמנפצ").replace(/(.)\1{2,}/gu, "$1");
  const latin = translate(base, CYRILLIC, LATIN);
  const cyrillic = translate(base, LATIN, CYRILLIC);
  const readings = [latin, translate(latin, "013457@$!", "oieastasi"), cyrillic, translate(cyrillic, "013456@", "оизчзба")];
  return [
    ...new Set(
      readings.map((s) =>
        s
          .replace(/[^a-z\u0430-\u044f\u0454\u0456\u0491\u05d0-\u05ea]+/g, " ")
          .trim()
          // Letters spelled apart: "f u c k".
          .replace(/(?<=(^| ).) (?=.( |$))/g, ""),
      ),
    ),
  ];
}

const ANYWHERE = new RegExp(`(${NAME_WORDS.anywhere.join("|")})`);
const STARTS = new RegExp(`(^| )(${NAME_WORDS.starts.join("|")})`);
const WHOLE = new RegExp(`(^| )(${NAME_WORDS.whole.join("|")})( |$)`);

export function nameBlocked(name: string): boolean {
  return nameForms(name).some((form) => ANYWHERE.test(form) || STARTS.test(form) || WHOLE.test(form));
}
