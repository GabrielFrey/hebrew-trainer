import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import Svg, { Circle, Path, Rect } from "@/components/svg";
import { useA11y } from "@/lib/a11y";
import { t, type UiLang } from "@/lib/i18n";

const NAVY = "#0A1628";
const OUTLINE = "#142033";
const TERRACOTTA = "#B45309";
const GOLD = "#FCD34D";
const CARD = "#FFF8E1";

/** A gift box in Biti's hands, in the mascot's 120×120 square. The lid flies up while `open`. */
export function GiftBox({ size, open }: { size: number; open: boolean }) {
  const { reduceMotion } = useA11y();
  const lift = useSharedValue(0);
  useEffect(() => {
    const to = open ? 1 : 0;
    lift.value = reduceMotion ? withTiming(to, { duration: 0 }) : open ? withSpring(1, { damping: 7, stiffness: 180 }) : withTiming(0, { duration: 260 });
  }, [open, reduceMotion, lift]);
  const lid = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.value * size * 0.2 }, { translateX: lift.value * size * 0.08 }, { rotate: `${lift.value * 24}deg` }],
  }));
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 120 120" style={{ position: "absolute" }}>
        <Rect x="42" y="88" width="36" height="24" rx="3" fill={TERRACOTTA} stroke={OUTLINE} strokeWidth="1.6" />
        <Rect x="57" y="88" width="6" height="24" fill={GOLD} stroke={OUTLINE} strokeWidth="1" />
        <Circle cx="42" cy="99" r="5.6" fill={NAVY} stroke={OUTLINE} strokeWidth="1.2" />
        <Circle cx="78" cy="99" r="5.6" fill={NAVY} stroke={OUTLINE} strokeWidth="1.2" />
      </Svg>
      <Animated.View style={[{ position: "absolute", left: 0, top: 0, width: size, height: size, transformOrigin: "50% 72%" }, lid]}>
        <Svg width={size} height={size} viewBox="0 0 120 120">
          <Path d="M60 81 Q50 70 53 79 Q55 83 60 81 Z M60 81 Q70 70 67 79 Q65 83 60 81 Z" fill={GOLD} stroke={OUTLINE} strokeWidth="1.2" strokeLinejoin="round" />
          <Rect x="39" y="81" width="42" height="9" rx="2.5" fill={TERRACOTTA} stroke={OUTLINE} strokeWidth="1.6" />
          <Rect x="57" y="81" width="6" height="9" fill={GOLD} stroke={OUTLINE} strokeWidth="1" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/**
 * The word of support that rises from an open gift, in the interface language. `left` places the card
 * inside the trail (measured from the mascot square's edge on the same side as `side`).
 */
export function CheerCard({ cheer, lang, width, offset, side, mascot }: { cheer: number; lang: UiLang; width: number; offset: number; side: "left" | "right"; mascot: number }) {
  const { reduceMotion } = useA11y();
  const show = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (!reduceMotion) show.value = withSpring(1, { damping: 12, stiffness: 170 });
  }, [reduceMotion, show]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - show.value) * mascot * 0.3 }, { scale: 0.7 + show.value * 0.3 }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      testID="path-cheer"
      style={[
        {
          position: "absolute",
          bottom: mascot * 1.04,
          [side]: offset,
          width,
          paddingHorizontal: 12,
          paddingVertical: 9,
          borderRadius: 16,
          // Always light and fully opaque, in both themes, so the word stands out over the trail.
          backgroundColor: CARD,
          borderWidth: 2,
          borderColor: GOLD,
          zIndex: 20,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.3,
          shadowRadius: 8,
          elevation: 6,
        },
        style,
      ]}
    >
      <Text style={{ color: NAVY, fontSize: 15, fontWeight: "700", textAlign: "center" }}>{t(lang, `path.cheer${cheer}`)}</Text>
    </Animated.View>
  );
}
