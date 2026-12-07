import { Pressable, Text, View } from "react-native";
import { BitiMascot } from "@/components/BitiMascot";
import { Card, GlassProgress } from "@/components/ui";
import { t, type UiLang } from "@/lib/i18n";
import { OUTFITS, wornOutfit } from "@/lib/outfits";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { usePalette } from "@/lib/theme";
import { milestoneProgress } from "@/lib/word-milestones";

/** Words in memory, the next word goal, and stored streak freezes. */
export function MemoryCard({ lang, words, freezes }: { lang: UiLang; words: number; freezes: number }) {
  const palette = usePalette();
  const { next, pct } = milestoneProgress(words);
  return (
    <Card testID="profile-memory" gap={10}>
      <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "profile.wordsMemory")}</Text>
      <Text testID="memory-count" style={{ fontSize: 34, fontWeight: "800", color: palette.indigo }}>{words}</Text>
      <GlassProgress testID="memory-progress" pct={pct} height={10} />
      <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{next === null ? t(lang, "profile.allGoalsDone") : t(lang, "profile.nextGoal", { count: next })}</Text>
      <Text testID="memory-freezes" style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "profile.freezes", { n: freezes })}</Text>
    </Card>
  );
}

/** One Biti outfit per word goal. Tap an unlocked one to wear it, tap again to take it off. */
export function CollectionCard({ lang, words }: { lang: UiLang; words: number }) {
  const palette = usePalette();
  const prefs = usePrefs();
  const worn = wornOutfit(prefs.outfit, words);
  return (
    <Card testID="profile-collection" gap={12}>
      <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "profile.collection")}</Text>
      <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "profile.collectionNote")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {OUTFITS.map((o) => {
          const open = words >= o.at;
          const on = worn === o.id;
          return (
            <Pressable
              key={o.id}
              testID={`outfit-${o.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${t(lang, `outfit.${o.id}`)}. ${open ? t(lang, on ? "profile.outfitOn" : "profile.outfitOff") : t(lang, "profile.outfitLocked", { count: o.at })}`}
              accessibilityState={{ disabled: !open, selected: on }}
              disabled={!open}
              onPress={() => void setPrefs({ outfit: on ? null : o.id })}
              style={{
                width: 92,
                alignItems: "center",
                gap: 4,
                padding: 8,
                borderRadius: 18,
                borderWidth: on ? 2 : 1,
                borderColor: on ? palette.indigo : palette.line,
                opacity: open ? 1 : 0.4,
              }}
            >
              <BitiMascot size={56} mood="happy" lang={lang} outfit={o.id} />
              <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: palette.ink, fontSize: 13, fontWeight: "600", textAlign: "center" }}>{t(lang, `outfit.${o.id}`)}</Text>
              <Text style={{ color: palette.inkSoft, fontSize: 11, textAlign: "center" }}>{open ? (on ? t(lang, "profile.outfitOn") : t(lang, "profile.outfitOff")) : t(lang, "profile.outfitLocked", { count: o.at })}</Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}
