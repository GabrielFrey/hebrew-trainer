import type { Metadata } from "next";
import { SEO_LANGS, siteUrl, type SeoLang } from "./content";

/** Canonical + hreflang alternates for a path that exists in every SEO language ("/hebrew/{lang}/..."). */
export function seoMeta(lang: SeoLang, rest: string, title: string, description: string): Metadata {
  const path = (l: string) => `/hebrew/${l}${rest}`;
  const languages: Record<string, string> = Object.fromEntries(SEO_LANGS.map((l) => [l, path(l)]));
  languages["x-default"] = path("en");
  return {
    metadataBase: new URL(siteUrl()),
    title,
    description,
    alternates: { canonical: path(lang), languages },
    openGraph: { title, description, url: path(lang), siteName: "Biti Hebrew", locale: lang === "ru" ? "ru_RU" : "en_US", type: "article" },
    robots: { index: true, follow: true },
  };
}
