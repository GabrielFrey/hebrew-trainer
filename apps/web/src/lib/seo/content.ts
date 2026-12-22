/**
 * Build-time reader for the public dictionary/grammar pages. Reads the same content JSON the app ships
 * (apps/mobile/content), so the web pages never diverge from the lessons. Server-only.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const SEO_LANGS = ["en", "ru"] as const;
export type SeoLang = (typeof SEO_LANGS)[number];

export function isSeoLang(v: string): v is SeoLang {
  return (SEO_LANGS as readonly string[]).includes(v);
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:43181").replace(/\/$/, "");
}

const CONTENT = join(process.cwd(), "..", "mobile", "content");

type Item = { t: string; he: string; p?: string; tr?: string; en?: string; ru?: string; th?: string; pos?: string; review?: number };
type Form = { plain: string; pointed: string };
export type Verb = {
  id: string;
  root: string;
  binyan: string;
  gloss: Record<string, string>;
  infinitive: string;
  infinitive_pointed: string;
  present: Record<string, Form>;
  /** Missing when the verb has no full table for the tense (e.g. pu'al shubar, only past_3ms/future_3ms). */
  past?: Record<string, Form>;
  future?: Record<string, Form>;
  level?: string;
};

export type Entry = { id: string; he: string; pointed: string; translit: string; en: string; ru: string; pos?: string };

let cache: { items: Record<string, Item>; verbs: Verb[] } | null = null;

function load() {
  if (!cache) {
    const curriculum = JSON.parse(readFileSync(join(CONTENT, "curriculum.json"), "utf8")) as { items: Record<string, Item> };
    const verbs = JSON.parse(readFileSync(join(CONTENT, "verbs.json"), "utf8")) as { paradigms: Verb[] };
    // Paradigms without an id (e.g. a pu'al with no infinitive) have no page.
    cache = { items: curriculum.items, verbs: verbs.paradigms.filter((v) => Boolean(v.id)) };
  }
  return cache;
}

function entry(id: string, v: Item): Entry {
  return { id, he: v.he, pointed: v.p || v.he, translit: v.tr || "", en: v.en || "", ru: v.ru || "", pos: v.pos };
}

const PAGE = 120;

/** Dictionary groups: one per theme; the large "core" theme is split into pages of 120 words. */
export function wordGroups(): Array<{ slug: string; theme: string; part: number; parts: number; entries: Entry[] }> {
  const byTheme = new Map<string, Entry[]>();
  for (const [id, v] of Object.entries(load().items)) {
    if (v.t !== "w") continue;
    const theme = v.th || "core";
    if (!byTheme.has(theme)) byTheme.set(theme, []);
    byTheme.get(theme)!.push(entry(id, v));
  }
  const out: Array<{ slug: string; theme: string; part: number; parts: number; entries: Entry[] }> = [];
  for (const [theme, list] of [...byTheme.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const parts = Math.ceil(list.length / PAGE);
    for (let i = 0; i < parts; i++) {
      out.push({ slug: parts > 1 ? `${theme}-${i + 1}` : theme, theme, part: i + 1, parts, entries: list.slice(i * PAGE, (i + 1) * PAGE) });
    }
  }
  return out;
}

export function slangEntries(): { slang: Entry[]; idioms: Entry[] } {
  const items = Object.entries(load().items);
  return {
    slang: items.filter(([, v]) => v.t === "s").map(([id, v]) => entry(id, v)),
    idioms: items.filter(([, v]) => v.t === "i").map(([id, v]) => entry(id, v)),
  };
}

export function verbs(): Verb[] {
  return load().verbs;
}

export function verbById(id: string): Verb | undefined {
  return load().verbs.find((v) => v.id === id);
}
