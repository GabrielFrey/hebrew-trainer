import type { Metadata } from "next";
import Link from "next/link";
import { verbs, type SeoLang } from "@/lib/seo/content";
import { BINYAN, labels } from "@/lib/seo/labels";
import { seoMeta } from "@/lib/seo/meta";

export async function generateMetadata({ params }: PageProps<"/hebrew/[lang]/verbs">): Promise<Metadata> {
  const { lang } = await params;
  const l = labels(lang as SeoLang);
  return seoMeta(lang as SeoLang, "/verbs", `${l.verbs} · Biti Hebrew`, l.verbsIntro);
}

export default async function VerbsIndex({ params }: PageProps<"/hebrew/[lang]/verbs">) {
  const { lang: raw } = await params;
  const lang = raw as SeoLang;
  const l = labels(lang);
  const all = verbs();
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">{l.verbs}</h1>
        <p className="text-ink-soft">{l.verbsIntro}</p>
      </header>
      {Object.entries(BINYAN).map(([key, b]) => {
        const list = all.filter((v) => v.binyan === key);
        if (!list.length) return null;
        return (
          <section key={key} className="flex flex-col gap-2">
            <h2 className="text-2xl font-semibold">
              {b.tr}{" "}
              <span lang="he" dir="rtl" className="he">
                <bdi>{b.he}</bdi>
              </span>
            </h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {list.map((v) => (
                <li key={v.id}>
                  <Link href={`/hebrew/${lang}/verbs/${v.id}`} className="block rounded-2xl bg-paper p-3 text-indigo underline">
                    <span lang="he" dir="rtl" className="he text-xl">
                      <bdi>{v.infinitive_pointed}</bdi>
                    </span>{" "}
                    <span className="text-sm text-ink-soft">{v.gloss[lang] || v.gloss.en}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
