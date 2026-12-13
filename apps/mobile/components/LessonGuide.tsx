import { Text, View } from "react-native";
import { HebrewText } from "@/components/HebrewText";
import { PrimaryButton } from "@/components/ui";
import topicsData from "@/content/grammar-topics.json";
import { isolateHebrew } from "@/lib/bidi";
import type { Guide, GuideWord, Row } from "@/lib/explain";
import { glossText, loc, t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

const TOPICS = topicsData as Record<string, { title: Record<string, string>; body: Record<string, string> }>;
const POS = ["noun", "verb", "adj", "adv", "prep", "pron", "conj", "intj", "part", "num", "det"];
const BINYAN: Record<string, string> = { paal: "פָּעַל", nifal: "נִפְעַל", piel: "פִּעֵל", pual: "פֻּעַל", hifil: "הִפְעִיל", hufal: "הֻפְעַל", hitpael: "הִתְפַּעֵל" };

/** A field with one column per language (`example_ru`), falling back to English except in Russian. */
function column(row: Row, name: string, lang: UiLang): string {
  const value = row[`${name}_${lang}`];
  return String(value || (lang === "ru" ? "" : row[`${name}_en`]) || "");
}

const word = (row: Row) => String(row.pointed || row.lemma || "");
/** A line that starts with a Hebrew word but reads left to right, like the text around it. */
const pair = (he: string, meaning: string) => `\u200E${isolateHebrew(`${he} — ${meaning}`)}`;

function WordCard({ item, lang, showPoints, translit }: { item: GuideWord; lang: UiLang; showPoints: boolean; translit: boolean }) {
  const palette = usePalette();
  const { row } = item;
  const soft = { color: palette.inkSoft, fontSize: 15, lineHeight: 24 };
  const facts = [
    row.pos && POS.includes(String(row.pos)) ? t(lang, `guide.pos_${row.pos}`) : "",
    row.gender === "m" ? t(lang, "engine.masculine") : row.gender === "f" ? t(lang, "engine.feminine") : "",
    row.binyan && BINYAN[row.binyan] ? t(lang, "guide.binyan", { name: BINYAN[row.binyan] }) : "",
    row.tense ? t(lang, `guide.tense_${row.tense}`) : "",
    row.construction === "smichut" ? t(lang, "guide.smichut") : "",
    row.root ? t(lang, "guide.root", { root: String(row.root) }) : "",
  ].filter(Boolean);
  const example = String(row.example_he || "");
  const literal = column(row, "literal", lang);
  const usage = column(row, "usage", lang);
  return (
    <View style={{ gap: 6, borderRadius: 18, padding: 14, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line }}>
      <HebrewText pointed={word(row)} showNiqqud={showPoints} style={{ fontSize: 30, lineHeight: 46, color: palette.ink, textAlign: "right" }}>
        {String(row.unpointed || row.lemma || "")}
      </HebrewText>
      {translit && row.translit ? <Text style={soft}>{row.translit}</Text> : null}
      <Text style={{ color: palette.ink, fontSize: 18, lineHeight: 26, fontWeight: "700" }}>{glossText(row, lang)}</Text>
      {facts.length ? <Text style={soft}>{isolateHebrew(facts.join(" · "))}</Text> : null}
      {literal ? <Text style={soft}>{isolateHebrew(`${t(lang, "guide.literal")}: ${literal}`)}</Text> : null}
      {usage ? <Text style={soft}>{isolateHebrew(`${t(lang, "guide.usage")}: ${usage}`)}</Text> : null}
      {item.forms.length ? (
        <View style={{ gap: 2 }}>
          {item.forms.map((form) => (
            <Text key={form.key} style={soft}>{isolateHebrew(`${t(lang, `guide.tense_${form.key}`)}: ${form.he}`)}</Text>
          ))}
        </View>
      ) : null}
      {item.family.length ? (
        <View style={{ gap: 2 }}>
          <Text style={{ ...soft, fontWeight: "700" }}>{t(lang, "guide.family")}</Text>
          {item.family.map((other) => (
            <Text key={word(other)} style={soft}>{pair(word(other), glossText(other, lang))}</Text>
          ))}
        </View>
      ) : null}
      {example ? (
        <View style={{ gap: 2, borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 6 }}>
          <HebrewText pointed={example} showNiqqud={showPoints} style={{ fontSize: 22, lineHeight: 36, color: palette.ink, textAlign: "right" }}>
            {example.replace(/[֑-ׇ]/g, "")}
          </HebrewText>
          {translit && row.example_translit ? <Text style={soft}>{row.example_translit}</Text> : null}
          <Text style={soft}>{isolateHebrew(column(row, "example", lang))}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** The explanation of a lesson: what it teaches, its grammar, then every word in detail. */
export function LessonGuide({
  guide,
  intro,
  lang,
  showPoints,
  translit,
  onStart,
}: {
  guide: Guide;
  /** The lesson's own authored explanation, when it has one. */
  intro: string;
  lang: UiLang;
  showPoints: boolean;
  translit: boolean;
  onStart: () => void;
}) {
  const palette = usePalette();
  const card = { gap: 8, borderRadius: 20, padding: 16, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line } as const;
  const body = { color: palette.ink, fontSize: 16, lineHeight: 27 } as const;
  const heading = { color: palette.ink, fontSize: 19, lineHeight: 26, fontWeight: "700" } as const;
  return (
    <View testID="lesson-guide" style={{ gap: 14 }}>
      <Text style={{ ...heading, fontSize: 24, lineHeight: 32 }}>{t(lang, "guide.title")}</Text>
      {intro ? (
        <View style={card}>
          <Text style={body}>{isolateHebrew(intro)}</Text>
        </View>
      ) : null}
      {guide.topics.map((topic) => {
        const entry = TOPICS[topic.id];
        if (!entry) return null;
        return (
          <View key={topic.id} testID={`guide-topic-${topic.id}`} style={card}>
            <Text style={heading}>{isolateHebrew(loc(entry.title, lang))}</Text>
            <Text style={body}>{isolateHebrew(loc(entry.body, lang))}</Text>
            {topic.examples.length ? (
              <View style={{ gap: 2, borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 8 }}>
                <Text style={{ color: palette.inkSoft, fontWeight: "700" }}>{t(lang, "guide.inLesson")}</Text>
                {topic.examples.map((i) => (
                  <Text key={i} style={body}>{pair(word(guide.words[i].row), glossText(guide.words[i].row, lang))}</Text>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
      <Text style={heading}>{t(lang, "guide.words", { n: guide.words.length })}</Text>
      {guide.words.map((item, i) => (
        <WordCard key={`${word(item.row)}-${i}`} item={item} lang={lang} showPoints={showPoints} translit={translit} />
      ))}
      <PrimaryButton testID="guide-start" label={t(lang, "guide.start")} onPress={onStart} />
    </View>
  );
}
