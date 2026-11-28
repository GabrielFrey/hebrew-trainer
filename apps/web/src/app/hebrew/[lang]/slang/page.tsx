import type { Metadata } from "next";
import { slangEntries, type SeoLang } from "@/lib/seo/content";
import { labels } from "@/lib/seo/labels";
import { seoMeta } from "@/lib/seo/meta";
import { WordTable } from "@/lib/seo/WordTable";

export async function generateMetadata({ params }: PageProps<"/hebrew/[lang]/slang">): Promise<Metadata> {
  const { lang } = await params;
  const l = labels(lang as SeoLang);
  return seoMeta(lang as SeoLang, "/slang", `${l.slang} · Biti Hebrew`, l.slangIntro);
}

export default async function SlangPage({ params }: PageProps<"/hebrew/[lang]/slang">) {
  const { lang: raw } = await params;
  const lang = raw as SeoLang;
  const l = labels(lang);
  const { slang, idioms } = slangEntries();
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">{l.slang}</h1>
        <p className="text-ink-soft">{l.slangIntro}</p>
      </header>
      <WordTable entries={slang} lang={lang} />
      <h2 className="text-2xl font-semibold">{l.idioms}</h2>
      <WordTable entries={idioms} lang={lang} />
    </>
  );
}
