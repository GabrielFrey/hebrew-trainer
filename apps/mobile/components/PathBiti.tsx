import { type ComponentRef, memo, useEffect, useRef, useState } from "react";
import { Dimensions, Platform, Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { AnimatedBiti } from "@/components/AnimatedBiti";
import { CheerCard, GiftBox } from "@/components/PathGift";
import type { UiLang } from "@/lib/i18n";
import { type DressedMascot, nextCheer, wornItems } from "@/lib/path-dress";
import { inView, onPathScroll } from "@/lib/path-viewport";

/** How long an opened gift shows its word of support before the lid closes again. */
const CHEER_MS = 3500;

/**
 * A Biti standing beside the trail, in its own outfit. Decorative: VoiceOver skips it and it never covers a lesson.
 * It breathes only while on screen; a tap makes it nod, or, when it holds a gift, opens the box with a word of
 * support in the interface language. Only the tapped Biti animates, so the path stays smooth.
 */
export const PathBiti = memo(function PathBiti({ slot, lang, side, trailWidth }: { slot: DressedMascot; lang: UiLang; side: "left" | "right"; trailWidth: number }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [visible, setVisible] = useState(false);
  const [nudge, setNudge] = useState(0);
  const [cheer, setCheer] = useState<number | null>(null);
  const last = useRef<number | null>(null);

  useEffect(() => {
    const check = () =>
      ref.current?.measureInWindow((_x, y, _w, h) => {
        const next = inView(y, h, Dimensions.get("window").height);
        setVisible((prev) => (prev === next ? prev : next));
      });
    const first = setTimeout(check, 300);
    const stop = onPathScroll(check);
    return () => {
      clearTimeout(first);
      stop();
    };
  }, []);

  useEffect(() => {
    if (cheer === null) return;
    const close = setTimeout(() => setCheer(null), CHEER_MS);
    return () => clearTimeout(close);
  }, [cheer]);

  useEffect(() => {
    if (!visible) setCheer(null);
  }, [visible]);

  const card = Math.min(180, trailWidth - 16);
  const cardStart = Math.min(Math.max(slot.x - card / 2, 8), trailWidth - card - 8);
  return (
    <View
      ref={ref}
      testID={`path-biti-${slot.id}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", [side]: slot.x - slot.size / 2, top: slot.y - slot.size / 2, width: slot.size, height: slot.size, zIndex: cheer === null ? 0 : 20 }}
    >
      <Pressable
        accessible={false}
        testID={slot.gift ? `path-gift-${slot.id}` : undefined}
        onPress={() => {
          if (slot.gift) {
            const next = nextCheer(last.current);
            last.current = next;
            setCheer(next);
          } else {
            setNudge((n) => n + 1);
          }
          if (Platform.OS !== "web") void Haptics.impactAsync(slot.gift ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
        }}
        style={{ transform: [{ scaleX: slot.faceLeft ? -1 : 1 }] }}
      >
        <AnimatedBiti
          size={slot.size}
          mood={cheer === null ? slot.mood : "happy"}
          lang={lang}
          state={cheer === null ? "idle" : "cheer"}
          nudge={nudge}
          still={!visible}
          outfit={null}
          extras={wornItems(slot)}
          look={slot.look}
          held={slot.gift ? <GiftBox size={slot.size} open={cheer !== null} /> : undefined}
        />
      </Pressable>
      {cheer !== null ? <CheerCard key={cheer} cheer={cheer} lang={lang} width={card} offset={cardStart - (slot.x - slot.size / 2)} side={side} mascot={slot.size} /> : null}
    </View>
  );
});
