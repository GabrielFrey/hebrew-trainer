import Svg, { Circle, Path, Rect, SvgText } from "./svg";

export type NavKey = "learn" | "practice" | "alphabet" | "verbs" | "profile";

/** Simple line icons for the tab bar / side nav (24×24). */
export function NavIcon({ name, color, size = 24 }: { name: NavKey; color: string; size?: number }) {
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
