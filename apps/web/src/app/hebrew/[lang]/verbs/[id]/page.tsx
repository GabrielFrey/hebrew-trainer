import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SEO_LANGS, verbById, verbs, type SeoLang, type Verb } from "@/lib/seo/content";
import { BINYAN, PERSONS, labels } from "@/lib/seo/labels";
import { seoMeta } from "@/lib/seo/meta";

export const dynamicParams = false;

export function generateStaticParams() {
  return SEO_LANGS.flatMap((lang) => verbs().map((v) => ({ lang, id: v.id })));
}

export async function generateMetadata({ params }: PageProps<"/hebrew/[lang]/verbs/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  const v = verbById(id);
  if (!v) return {};
  const l = labels(lang as SeoLang);
  const gloss = v.gloss[lang] || v.gloss.en;
  return seoMeta(lang as SeoLang, `/verbs/${id}`, `${l.conj(v.infinitive, gloss)} · Biti`, l.conjDesc(v.infinitive, gloss, BINYAN[v.binyan]?.tr || v.binyan));
}

function Table({ title, forms, lang }: { title: string; forms: Verb["present"] | undefined; lang: SeoLang }) {
  // Same as the app's Verbs tab: a tense without a full table is left out, nothing is filled in.
  if (!forms || Object.keys(forms).length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <table className="w-full border-collapse rounded-3xl bg-paper">
        <tbody>
          {Object.entries(forms).map(([person, f]) => (
            <tr key={person} className="border-b border-sand-deep last:border-0">
              <th scope="row" className="w-1/3 p-3 text-start font-normal text-ink-soft">
                {PERSONS[person]?.[lang] || person}
                {PERSONS[person] ? (
                  <span lang="he" dir="rtl" className="he ms-2 text-sm">
                    <bdi>{PERSONS[person].he}</bdi>
                  </span>
                ) : null}
              </th>
              <td className="p-3 text-2xl">
                <span lang="he" dir="rtl" className="he">
                  <bdi>{f.pointed}</bdi>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default async function VerbPage({ params }: PageProps<"/hebrew/[lang]/verbs/[id]">) {
  const { lang: raw, id } = await params;
  const lang = raw as SeoLang;
  const v = verbById(id);
  if (!v) notFound();
  const l = labels(lang);
  const gloss = v.gloss[lang] || v.gloss.en;
  const b = BINYAN[v.binyan];
  return (
    <>
      <header className="flex flex-col gap-2">
        <Link href={`/hebrew/${lang}/verbs`} className="text-sm text-indigo underline">
          ← {l.verbs}
        </Link>
        <h1 className="text-3xl font-bold">
          <span lang="he" dir="rtl" className="he">
            <bdi>{v.infinitive_pointed}</bdi>
          </span>{" "}
          · {gloss}
        </h1>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-ink-soft">
          <dt>{l.root}</dt>
          <dd lang="he" dir="rtl" className="he text-start">
            <bdi>{[...v.root].join("־")}</bdi>
          </dd>
          <dt>{l.binyan}</dt>
          <dd>
            {b?.tr || v.binyan}{" "}
            {b ? (
              <span lang="he" dir="rtl" className="he">
                <bdi>{b.he}</bdi>
              </span>
            ) : null}
          </dd>
          <dt>{l.infinitive}</dt>
          <dd lang="he" dir="rtl" className="he text-start">
            <bdi>{v.infinitive_pointed}</bdi>
          </dd>
        </dl>
      </header>
      <Table title={l.present} forms={v.present} lang={lang} />
      <Table title={l.past} forms={v.past} lang={lang} />
      <Table title={l.future} forms={v.future} lang={lang} />
    </>
  );
}
