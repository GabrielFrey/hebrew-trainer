import { Card, Chip } from "@/components/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { HebrewText } from "@/components/HebrewText";
import { Translit } from "@/components/Translit";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { loc, t } from "@/lib/i18n";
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

function VerbsInner() {
  const { lang } = useAuth();
  const palette = usePalette();
  const [items, setItems] = useState<Paradigm[]>(verbCache || []);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [binyan, setBinyan] = useState("all");
  const [limit, setLimit] = useState(PAGE);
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
        const key = `${p.root}-${p.binyan}-${p.infinitive_pointed}`;
        return (
          <Card key={key} radius={22} padding={14} gap={6}>
            <Pressable
              testID={`verb-${p.root}`}
              accessibilityRole="button"
              accessibilityLabel={p.root}
              onPress={() => setOpen(open === key ? null : key)}
              style={{ minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
            >
              <Text accessibilityLanguage="he" style={{ fontSize: 22, color: palette.ink }} {...({ lang: "he", dir: "rtl" } as object)}>
                {p.root}
              </Text>
              <Text style={{ color: palette.inkSoft }}>{p.binyan}</Text>
            </Pressable>
            <Text style={{ color: palette.ink }}>{loc(p.gloss, lang)}</Text>
            <Translit he={p.infinitive_pointed} />
            {open === key
              ? Object.entries(p.present).map(([slot, forms]) => (
                  <View key={slot} style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 6 }}>
                    <Text style={{ color: palette.inkSoft }}>{`${t(lang, "verbs.present")} · ${slot}`}</Text>
                    <View style={{ alignItems: "flex-end" }}>
                      <HebrewText pointed={forms.pointed}>{forms.plain}</HebrewText>
                      <Translit he={forms.pointed} align="right" />
                    </View>
                  </View>
                ))
              : null}
            {open === key
              ? (["past", "future"] as const).flatMap((tense) =>
                  Object.entries(p[tense] || {}).map(([slot, forms]) => (
                    <View key={`${tense}-${slot}`} style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 6 }}>
                      <Text style={{ color: palette.inkSoft }}>{`${t(lang, tense === "past" ? "verbs.past" : "verbs.future")} · ${slot}`}</Text>
                      <View style={{ alignItems: "flex-end" }}>
                        <HebrewText pointed={forms.pointed}>{forms.plain}</HebrewText>
                        <Translit he={forms.pointed} align="right" />
                      </View>
                    </View>
                  )),
                )
              : null}
            {open === key && p.infinitive ? (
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
      })}
    </View>
  );
}
