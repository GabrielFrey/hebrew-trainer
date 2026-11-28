import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SEO_LANGS, wordGroups, type SeoLang } from "@/lib/seo/content";
import { labels, themeName } from "@/lib/seo/labels";
import { seoMeta } from "@/lib/seo/meta";
import { WordTable } from "@/lib/seo/WordTable";

export const dynamicParams = false;

export function generateStaticParams() {
  return SEO_LANGS.flatMap((lang) => wordGroups().map((g) => ({ lang, group: g.slug })));
}

function find(slug: string) {
  return wordGroups().find((g) => g.slug === slug);
}

export async function generateMetadata({ params }: PageProps<"/hebrew/[lang]/words/[group]">): Promise<Metadata> {
  const { lang, group } = await params;
  const g = find(group);
  if (!g) return {};
  const l = labels(lang as SeoLang);
  const name = themeName(g.theme, lang as SeoLang);
  return seoMeta(lang as SeoLang, `/words/${group}`, `${l.wordsTitle(name, g.parts > 1 ? `, ${l.part} ${g.part}` : "")} · Biti Hebrew`, l.wordsDesc(name, g.entries.length));
}

export default async function WordsPage({ params }: PageProps<"/hebrew/[lang]/words/[group]">) {
  const { lang: raw, group } = await params;
  const lang = raw as SeoLang;
  const g = find(group);
  if (!g) notFound();
  const l = labels(lang);
  const name = themeName(g.theme, lang);
  return (
    <>
      <header className="flex flex-col gap-2">
        <Link href={`/hebrew/${lang}`} className="text-sm text-indigo underline">
          ← {l.back}
        </Link>
        <h1 className="text-3xl font-bold">{l.wordsTitle(name, g.parts > 1 ? `, ${l.part} ${g.part}` : "")}</h1>
        <p className="text-ink-soft">{l.wordsDesc(name, g.entries.length)}</p>
      </header>
      <WordTable entries={g.entries} lang={lang} />
    </>
  );
}
