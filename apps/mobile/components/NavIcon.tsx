import { usePalette } from "@/lib/theme";
import { Platform, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";
import type { SFSymbol } from "expo-symbols";
import Svg, { Circle, Path, Rect, SvgText } from "./svg";
import { LeagueBot } from "./LeagueBot";
import { useLeagueTier, useZone } from "@/lib/league-tier";

function LeagueTabIcon({ size }: { size: number }) {
  const tier = useLeagueTier();
  const zone = useZone();
  const palette = usePalette();
  const k = size / 24;
  return (
    <View>
      <LeagueBot tier={tier} size={size} mini />
      {zone ? (
        <View testID={`tab-zone-${zone}`} style={{ position: "absolute", end: -5 * k, bottom: -2 * k, width: 12 * k, height: 12 * k, borderRadius: 6 * k, backgroundColor: zone === "up" ? palette.olive : palette.pomegranate, alignItems: "center", justifyContent: "center" }}>
          <Text allowFontScaling={false} style={{ color: palette.paper, fontSize: 7 * k, lineHeight: 9 * k }}>{zone === "up" ? "▲" : "▼"}</Text>
        </View>
      ) : null}
    </View>
  );
}

export type NavKey = "learn" | "practice" | "alphabet" | "verbs" | "profile" | "leagues";

const SF: Record<NavKey, SFSymbol> = {
  learn: "book.fill",
  practice: "arrow.triangle.2.circlepath",
  alphabet: "textformat",
  verbs: "list.bullet.rectangle",
  profile: "person.crop.circle",
  leagues: "trophy.fill",
};

/** SF Symbol on iOS. Android and web keep the line icon (no SF Symbol font). */
export function NavIcon({ name, color, size = 24 }: { name: NavKey; color: string; size?: number }) {
  // The League tab shows the robot of the learner's league, read from the phone (no network).
  if (name === "leagues") return <LeagueTabIcon size={size} />;
  if (Platform.OS === "ios") {
    return (
      <SymbolView
        name={SF[name]}
        size={size}
        tintColor={color}
        weight="semibold"
        fallback={<LineIcon name={name} color={color} size={size} />}
      />
    );
  }
  return <LineIcon name={name} color={color} size={size} />;
}

function LineIcon({ name, color, size }: { name: NavKey; color: string; size: number }) {
  const stroke = { stroke: color, strokeWidth: 2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "learn" ? (
        <>
          <Path d="M5 20 C5 14 19 14 19 8" {...stroke} />
          <Circle cx="5" cy="20" r="2" fill={color} />
          <Circle cx="12" cy="13" r="2" fill={color} />
          <Circle cx="19" cy="6" r="2.4" {...stroke} />
        </>
      ) : null}
      {name === "practice" ? (
        <>
          <Path d="M20 12a8 8 0 1 1-2.4-5.7" {...stroke} />
          <Path d="M20 4v4h-4" {...stroke} />
          <Path d="M9 12l2 2 4-4" {...stroke} />
        </>
      ) : null}
      {name === "alphabet" ? (
        <SvgText x="12" y="19" fontSize="18" fontWeight="700" fill={color} textAnchor="middle">
          א
        </SvgText>
      ) : null}
      {name === "verbs" ? (
        <>
          <Rect x="4" y="4" width="16" height="16" rx="3" {...stroke} />
          <Path d="M8 9h8M8 13h8M8 17h5" {...stroke} />
        </>
      ) : null}
      {name === "profile" ? (
        <>
          <Circle cx="12" cy="8" r="4" {...stroke} />
          <Path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" {...stroke} />
        </>
      ) : null}
    </Svg>
  );
}
