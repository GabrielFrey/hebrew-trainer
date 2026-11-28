import type { Entry, SeoLang } from "./content";
import { labels } from "./labels";

export function WordTable({ entries, lang }: { entries: Entry[]; lang: SeoLang }) {
  const l = labels(lang);
  return (
    <table className="w-full border-collapse overflow-hidden rounded-3xl bg-paper text-start">
      <thead>
        <tr className="border-b border-sand-deep text-sm text-ink-soft">
          <th className="p-3 text-start">{l.word}</th>
          <th className="p-3 text-start">{l.translit}</th>
          <th className="p-3 text-start">{l.meaning}</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((e) => (
          <tr key={e.id} className="border-b border-sand-deep last:border-0">
            <td className="p-3 text-2xl">
              <span lang="he" dir="rtl" className="he">
                <bdi>{e.pointed}</bdi>
              </span>
            </td>
            <td className="p-3 italic text-ink-soft">{e.translit}</td>
            <td className="p-3">{lang === "ru" ? e.ru || e.en : e.en}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
