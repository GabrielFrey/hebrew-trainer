import { Card, Chip } from "@/components/ui";
import { memo, useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { HebrewText } from "@/components/HebrewText";
import { Translit } from "@/components/Translit";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { loc, t, type UiLang } from "@/lib/i18n";
import { afterDrop } from "@/lib/tab-switch";
import { usePalette } from "@/lib/theme";

type Paradigm = {
  root: string;
  binyan: string;
  gloss: Record<string, string>;
  infinitive: string;
  infinitive_pointed: string;
  present: Record<string, { plain: string; pointed: string }>;
  past?: Record<string, { plain: string; pointed: string }>;
  future?: Record<string, { plain: string; pointed: string }>;
};

const BINYANIM = ["all", "paal", "nifal", "piel", "pual", "hifil", "hufal", "hitpael"];

const PAGE = 12;

let verbCache: Paradigm[] | null = null;

export default function Verbs() {
  return (
    <Shell>
      <VerbsInner />
    </Shell>
  );
}

function verbKey(p: Paradigm) {
  return `${p.root}-${p.binyan}-${p.infinitive_pointed}`;
}

type Forms = Record<string, { plain: string; pointed: string }>;

function FormRows({ forms, label, lang }: { forms: Forms; label: string; lang: UiLang }) {
  const palette = usePalette();
  void lang;
  return (
    <>
      {Object.entries(forms).map(([slot, f]) => (
        <View key={slot} style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 6 }}>
          <Text style={{ color: palette.inkSoft }}>{`${label} · ${slot}`}</Text>
          <View style={{ alignItems: "flex-end" }}>
            <HebrewText pointed={f.pointed}>{f.plain}</HebrewText>
            <Translit he={f.pointed} align="right" />
          </View>
        </View>
      ))}
    </>
  );
}

/** One verb card. Memoised: a new batch or an opened sibling no longer re-renders the cards already on screen. */
const VerbCard = memo(function VerbCard({ p, isOpen, lang, onToggle }: { p: Paradigm; isOpen: boolean; lang: UiLang; onToggle: (key: string) => void }) {
  const palette = usePalette();
  const key = verbKey(p);
  return (
    <Card radius={22} padding={14} gap={6}>
      <Pressable
        testID={`verb-${p.root}`}
        accessibilityRole="button"
        accessibilityLabel={p.root}
        onPress={() => onToggle(key)}
        style={{ minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
      >
        <Text accessibilityLanguage="he" style={{ fontSize: 22, color: palette.ink }} {...({ lang: "he", dir: "rtl" } as object)}>
          {p.root}
        </Text>
        <Text style={{ color: palette.inkSoft }}>{p.binyan}</Text>
      </Pressable>
      <Text style={{ color: palette.ink }}>{loc(p.gloss, lang)}</Text>
      <Translit he={p.infinitive_pointed} />
      {isOpen ? <FormRows forms={p.present} label={`${t(lang, "verbs.present")}`} lang={lang} /> : null}
      {isOpen && p.past ? <FormRows forms={p.past} label={t(lang, "verbs.past")} lang={lang} /> : null}
      {isOpen && p.future ? <FormRows forms={p.future} label={t(lang, "verbs.future")} lang={lang} /> : null}
      {isOpen && p.infinitive ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ color: palette.inkSoft }}>{t(lang, "verbs.infinitive")}</Text>
          <View style={{ alignItems: "flex-end" }}>
            <HebrewText pointed={p.infinitive_pointed}>{p.infinitive}</HebrewText>
            <Translit he={p.infinitive_pointed} align="right" />
          </View>
        </View>
      ) : null}
    </Card>
  );
});

function VerbsInner() {
  const { lang } = useAuth();
  const palette = usePalette();
  const [items, setItems] = useState<Paradigm[]>(verbCache || []);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [binyan, setBinyan] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const toggle = useCallback((key: string) => setOpen((cur) => (cur === key ? null : key)), []);
  useEffect(() => {
    const job = afterDrop(() => {
      api<{ paradigms: Paradigm[] }>("/verbs")
        .then((d) => {
          verbCache = d.paradigms;
          setItems(d.paradigms);
        })
        .catch(() => setError("unavailable"));
    });
    return () => job.cancel();
  }, []);
  const filtered = items.filter((p) => binyan === "all" || p.binyan === binyan);
  const shown = filtered.slice(0, limit);
  // The whole list still appears, but in small batches after the first paint, so the tab switch is not blocked.
  useEffect(() => {
    if (limit >= filtered.length) return;
    const id = setTimeout(() => setLimit((n) => n + PAGE), 50);
    return () => clearTimeout(id);
  }, [limit, filtered.length]);
  if (error) return <Text testID="screen-unavailable" style={{ color: palette.inkSoft }}>{t(lang, "states.unavailable")}</Text>;
  return (
    <View testID="verbs" style={{ gap: 10 }}>
      <ScreenTitle>{t(lang, "verbs.title")}</ScreenTitle>
      <Text testID="verbs-count" style={{ color: palette.inkSoft }}>{t(lang, "verbs.count", { count: items.length })}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {BINYANIM.map((b) => (
          <Chip
            key={b}
            testID={`binyan-${b}`}
            on={binyan === b}
            label={b === "all" ? t(lang, "verbs.all") : b}
            accessibilityLabel={b === "all" ? t(lang, "verbs.all") : b}
            height={44}
            fontSize={15}
            onPress={() => {
              setBinyan(b);
              setLimit(PAGE);
            }}
          />
        ))}
      </View>
      {shown.map((p) => {
        const key = verbKey(p);
        return <VerbCard key={key} p={p} isOpen={open === key} lang={lang} onToggle={toggle} />;
      })}
    </View>
  );
}
