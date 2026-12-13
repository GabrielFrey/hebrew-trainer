import Link from "next/link";
import { notFound } from "next/navigation";
import { SEO_LANGS, isSeoLang } from "@/lib/seo/content";
import { labels } from "@/lib/seo/labels";

export const dynamicParams = false;

export function generateStaticParams() {
  return SEO_LANGS.map((lang) => ({ lang }));
}

export default async function SeoLayout({ children, params }: LayoutProps<"/hebrew/[lang]">) {
  const { lang } = await params;
  if (!isSeoLang(lang)) notFound();
  const l = labels(lang);
  return (
    <div lang={lang} className="mx-auto flex max-w-4xl flex-col gap-6 px-5 py-8" data-testid="seo-page">
      <nav aria-label={l.site} className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <Link href={`/hebrew/${lang}`} className="text-lg font-bold text-indigo">
          {l.site}
        </Link>
        <Link href={`/hebrew/${lang}/verbs`} className="text-indigo underline">
          {l.verbs}
        </Link>
        <Link href={`/hebrew/${lang}/slang`} className="text-indigo underline">
          {l.slang}
        </Link>
        <span className="ms-auto flex gap-3">
          {SEO_LANGS.map((other) => (
            <Link key={other} href={`/hebrew/${other}`} hrefLang={other} aria-current={other === lang ? "page" : undefined} className={other === lang ? "font-bold" : "text-indigo underline"}>
              {other.toUpperCase()}
            </Link>
          ))}
        </span>
      </nav>
      <main className="flex flex-col gap-6">{children}</main>
      <footer className="border-t border-sand-deep pt-4 text-sm text-ink-soft">
        <p>{l.reviewNote}</p>
        <p className="mt-2">
          <Link href="/" className="text-indigo underline">
            {l.cta}
          </Link>
        </p>
      </footer>
    </div>
  );
}
