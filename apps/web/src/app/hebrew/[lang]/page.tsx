import type { Metadata } from "next";
import Link from "next/link";
import { isSeoLang, verbs, wordGroups, type SeoLang } from "@/lib/seo/content";
import { labels, themeName } from "@/lib/seo/labels";
import { seoMeta } from "@/lib/seo/meta";

export async function generateMetadata({ params }: PageProps<"/hebrew/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const l = labels(lang as SeoLang);
  return seoMeta(lang as SeoLang, "", `${l.hub} · Biti Hebrew`, l.hubIntro);
}

export default async function SeoHub({ params }: PageProps<"/hebrew/[lang]">) {
  const { lang: raw } = await params;
  const lang = (isSeoLang(raw) ? raw : "en") as SeoLang;
  const l = labels(lang);
  const groups = wordGroups();
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">{l.hub}</h1>
        <p className="text-ink-soft">{l.hubIntro}</p>
      </header>
      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold">{l.dictionary}</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {groups.map((g) => (
            <li key={g.slug}>
              <Link href={`/hebrew/${lang}/words/${g.slug}`} className="block rounded-2xl bg-paper p-3 text-indigo underline">
                {themeName(g.theme, lang)}
                {g.parts > 1 ? ` · ${g.part}` : ""} <span className="text-sm text-ink-soft">({g.entries.length})</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold">
          <Link href={`/hebrew/${lang}/verbs`} className="text-indigo underline">
            {l.verbs}
          </Link>
        </h2>
        <p className="text-ink-soft">
          {l.verbsIntro} ({verbs().length})
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold">
          <Link href={`/hebrew/${lang}/slang`} className="text-indigo underline">
            {l.slang}
          </Link>
        </h2>
        <p className="text-ink-soft">{l.slangIntro}</p>
      </section>
    </>
  );
}
