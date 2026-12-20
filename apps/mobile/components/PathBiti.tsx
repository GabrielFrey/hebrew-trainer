import { type ComponentRef, useEffect, useRef, useState } from "react";
import { Dimensions, Platform, Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { AnimatedBiti } from "@/components/AnimatedBiti";
import type { UiLang } from "@/lib/i18n";
import type { PathMascotSlot } from "@/lib/path-layout";
import { inView, onPathScroll } from "@/lib/path-viewport";

/**
 * A Biti standing beside the trail. Decorative: VoiceOver skips it and it never covers a lesson.
 * It breathes and looks around only while on screen; a tap makes it nod.
 */
export function PathBiti({ slot, lang, side }: { slot: PathMascotSlot; lang: UiLang; side: "left" | "right" }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [visible, setVisible] = useState(false);
  const [nudge, setNudge] = useState(0);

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

  return (
    <View
      ref={ref}
      testID={`path-biti-${slot.id}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", [side]: slot.x - slot.size / 2, top: slot.y - slot.size / 2, width: slot.size, height: slot.size }}
    >
      <Pressable
        accessible={false}
        onPress={() => {
          setNudge((n) => n + 1);
          if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }}
        style={{ transform: [{ scaleX: slot.faceLeft ? -1 : 1 }] }}
      >
        <AnimatedBiti size={slot.size} mood={slot.mood} lang={lang} state="idle" nudge={nudge} still={!visible} />
      </Pressable>
    </View>
  );
}
