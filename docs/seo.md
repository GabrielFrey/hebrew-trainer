# Public dictionary and grammar pages (web)

Static pages generated at build time from the app's own content (`apps/mobile/content/curriculum.json`,
`verbs.json`), so the website and the lessons never diverge. Code: `apps/web/src/lib/seo/`,
`apps/web/src/app/hebrew/[lang]/…`, `sitemap.ts`, `robots.ts`.

| Route | Pages | Content |
| --- | --- | --- |
| `/hebrew/{lang}` | 2 | Hub: topics, verbs, slang |
| `/hebrew/{lang}/words/{topic}` | 2 × 34 | Words by topic (the 1 037-word core list is split into pages of 120): niqqud, transliteration, meaning |
| `/hebrew/{lang}/verbs` | 2 | Verbs grouped by binyan |
| `/hebrew/{lang}/verbs/{id}` | 2 × 166 | Root, binyan, infinitive, present/past/future tables with niqqud |
| `/hebrew/{lang}/slang` | 2 | Street Hebrew and idioms |

- Languages: `en` and `ru` only, because word glosses exist only in those two; uk/es/fr pages would be
  English duplicates. Add a language to `SEO_LANGS` once its glosses exist.
- Every page has a canonical URL, `hreflang` alternates (en, ru, x-default) and Open Graph tags; the sitemap
  lists all pages with `xhtml:link` alternates. `robots.txt` keeps the learning app (/learn, /review…) out of the index.
- **Set `NEXT_PUBLIC_SITE_URL`** (e.g. `https://biti.example`) for production builds; it defaults to the local dev URL.
- Next.js bumped 16.4.2 → 16.4.6 (patch release).
