import type { MetadataRoute } from "next";
import { SEO_LANGS, siteUrl, verbs, wordGroups } from "@/lib/seo/content";

/** Public reference pages only (the learning app itself is not indexed). */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const paths = ["", "/verbs", "/slang", ...wordGroups().map((g) => `/words/${g.slug}`), ...verbs().map((v) => `/verbs/${v.id}`)];
  return paths.flatMap((rest) =>
    SEO_LANGS.map((lang) => ({
      url: `${base}/hebrew/${lang}${rest}`,
      changeFrequency: "monthly" as const,
      priority: rest === "" ? 1 : rest.startsWith("/verbs/") || rest.startsWith("/words/") ? 0.6 : 0.8,
      alternates: { languages: Object.fromEntries(SEO_LANGS.map((l) => [l, `${base}/hebrew/${l}${rest}`])) },
    })),
  );
}
