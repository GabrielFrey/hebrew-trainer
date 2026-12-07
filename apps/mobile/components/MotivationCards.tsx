import type { ReactNode } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { BitiMascot } from "@/components/BitiMascot";
import { Card, Chip, GlassProgress } from "@/components/ui";
import { BITI_FACE, BITI_HAIR, BITI_SEX, withLook } from "@/lib/biti-look";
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
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: palette.ink, fontSize: 13, fontWeight: "600", textAlign: "center" }}>{t(lang, `outfit.${o.id}`)}</Text>
              <Text style={{ color: palette.inkSoft, fontSize: 11, textAlign: "center" }}>{open ? (on ? t(lang, "profile.outfitOn") : t(lang, "profile.outfitOff")) : t(lang, "profile.outfitLocked", { count: o.at })}</Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

/** Boy or girl, hair and facial hair. Free to change at any time. */
export function LookCard({ lang }: { lang: UiLang }) {
  const palette = usePalette();
  const prefs = usePrefs();
  const look = prefs.look;
  const pick = (patch: Partial<typeof look>) => void setPrefs({ look: withLook(look, patch) });
  const row = (title: string, children: ReactNode) => (
    <View style={{ gap: 6 }}>
      <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{title}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{children}</View>
    </View>
  );
  return (
    <Card testID="profile-look" gap={12}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <BitiMascot size={84} mood="happy" lang={lang} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "profile.lookTitle")}</Text>
          <Text style={{ color: palette.inkSoft, fontSize: 14 }}>{t(lang, "profile.lookNote")}</Text>
        </View>
      </View>
      {row(t(lang, "profile.lookStyle"), BITI_SEX.map((v) => (
        <Chip key={v} testID={`look-sex-${v}`} on={look.sex === v} label={t(lang, `look.${v}`)} accessibilityLabel={t(lang, `look.${v}`)} height={40} fontSize={14} onPress={() => pick({ sex: v })} />
      )))}
      {row(t(lang, "profile.lookHair"), BITI_HAIR.map((v) => (
        <Chip key={v} testID={`look-hair-${v}`} on={look.hair === v} label={t(lang, `look.${v}`)} accessibilityLabel={t(lang, `look.${v}`)} height={40} fontSize={14} onPress={() => pick({ hair: v })} />
      )))}
      {look.sex === "boy"
        ? row(t(lang, "profile.lookFace"), BITI_FACE.map((v) => (
            <Chip key={v} testID={`look-face-${v}`} on={look.face === v} label={t(lang, v === "none" ? "look.clean" : `look.${v}`)} accessibilityLabel={t(lang, v === "none" ? "look.clean" : `look.${v}`)} height={40} fontSize={14} onPress={() => pick({ face: v })} />
          )))
        : null}
    </Card>
  );
}

/** Profile entry to the separate Biti screen (look and outfits), so the menu itself stays short. */
export function BitiLinkCard({ lang }: { lang: UiLang }) {
  const palette = usePalette();
  return (
    <Pressable testID="biti-open" accessibilityRole="button" accessibilityLabel={t(lang, "profile.bitiOpen")} onPress={() => router.push("/biti")} style={{ minHeight: 56 }}>
      <Card gap={0} padding={14}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <BitiMascot size={56} mood="happy" lang={lang} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 17, fontWeight: "700", color: palette.ink }}>{t(lang, "profile.bitiOpen")}</Text>
            <Text style={{ color: palette.inkSoft, fontSize: 13 }}>{t(lang, "profile.bitiOpenNote")}</Text>
          </View>
          <Text style={{ color: palette.indigo, fontSize: 24 }}>›</Text>
        </View>
      </Card>
    </Pressable>
  );
}
