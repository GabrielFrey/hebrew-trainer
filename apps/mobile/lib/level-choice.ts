/**
 * Course level ids shared by onboarding, Settings, and profile sync.
 * The names below are the level labels already shipped in packages/i18n.
 * Settings calls starter "Pre-Alef" and beginner "Alef".
 */
export const ONBOARDING_LEVELS = ["starter", "beginner", "elementary", "intermediate", "upper"] as const;
export type CourseLevel = (typeof ONBOARDING_LEVELS)[number];

/**
 * "Start from Alef" is the Alef stage (`beginner`).
 * Pre-Alef is the earlier stage (`starter`) and is only stored when the learner picks it.
 */
export const START_FROM_ALEF: CourseLevel = "beginner";

const LEVEL_SET = new Set<string>(ONBOARDING_LEVELS);

function norm(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/á/g, "a")
    .replace(/à/g, "a")
    .replace(/é/g, "e")
    .replace(/è/g, "e")
    .replace(/í/g, "i")
    .replace(/ì/g, "i")
    .replace(/ó/g, "o")
    .replace(/ò/g, "o")
    .replace(/ú/g, "u")
    .replace(/ù/g, "u")
    .replace(/\s+/g, " ");
}

const ALIAS = new Map<string, CourseLevel>();

function add(level: CourseLevel, name: string) {
  const key = norm(name);
  if (key) ALIAS.set(key, level);
}

for (const id of ONBOARDING_LEVELS) add(id, id);
const LABELS: Record<CourseLevel, string[]> = {
  starter: ["Pre-Aleph", "Pre-Alef", "Pre-Álef", "Pré-Alef", "pre-Aleph", "До алефа", "Перед алефом", "טרום-אלף"],
  beginner: ["Alef", "Aleph", "Álef", "Алеф", "אלף"],
  elementary: ["Bet", "Бет", "בית"],
  intermediate: ["Gimel", "Guimel", "Guímel", "Гимель", "Ґімель", "גימל"],
  upper: ["Dalet", "Dálet", "Далет", "דלת"],
};
for (const id of ONBOARDING_LEVELS) for (const name of LABELS[id]) add(id, name);

/** Map a stored id or a visible level name to the id Settings displays. Unknown names stay unset. */
export function courseLevelId(raw: string | null | undefined): CourseLevel | null {
  if (!raw) return null;
  const key = norm(raw);
  const named = ALIAS.get(key);
  if (named) return named;
  return LEVEL_SET.has(key) ? (key as CourseLevel) : null;
}
