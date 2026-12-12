import { Fragment, memo, useEffect } from "react";
import { View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useA11y } from "@/lib/a11y";
import { leagueBot, type BotAntenna, type BotEyes, type BotGear, type BotLook } from "@/lib/leagues";
import Svg, { Circle, Ellipse, Line, Path, Rect } from "./svg";

/**
 * A league's robot: Biti's silhouette with the league's body, eyes, antenna and accessory.
 * `locked` draws a flat silhouette (a league not reached yet); `mini` drops the small parts for a tab icon.
 * Placeholder art: the final illustrations replace this component's drawing, not its props.
 */
export const LeagueBot = memo(function LeagueBot({
  tier,
  size = 88,
  locked = false,
  mini = false,
  alive = false,
  silhouette = "#C3C8D0",
  label,
}: {
  tier: number;
  size?: number;
  locked?: boolean;
  mini?: boolean;
  /** Blinks now and then. For the large robots, not the lists or the tab bar. */
  alive?: boolean;
  silhouette?: string;
  label?: string;
}) {
  const look = leagueBot(tier);
  const { reduceMotion } = useA11y();
  return (
    <View accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        {locked ? <Silhouette look={look} color={silhouette} mini={mini} /> : <Bot look={look} mini={mini} />}
      </Svg>
      {alive && !locked && !reduceMotion ? <Blink size={size} look={look} delay={2400 + tier * 170} /> : null}
    </View>
  );
});

function Silhouette({ look, color, mini }: { look: BotLook; color: string; mini: boolean }) {
  return (
    <>
      {mini ? null : <Ellipse cx="60" cy="92" rx="20" ry="12.5" fill={color} />}
      {mini ? null : <Path d="M42 84 Q32 93 40 101 M78 84 Q88 93 80 101" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" />}
      <Circle cx="28" cy="58" r="12" fill={color} />
      <Circle cx="92" cy="58" r="12" fill={color} />
      <Line x1="60" y1="30" x2="60" y2="18" stroke={color} strokeWidth="5" strokeLinecap="round" />
      <Antenna kind={look.antenna} fill={color} stroke={color} accent={color} />
      <Circle cx="60" cy="58" r="31" fill={color} />
    </>
  );
}

function Bot({ look, mini }: { look: BotLook; mini: boolean }) {
  const { body, plate, outline, accent } = look;
  return (
    <>
      {mini ? null : (
        <>
          <Ellipse cx="60" cy="91" rx="20" ry="12.2" fill={outline} />
          <Ellipse cx="60" cy="91" rx="17.8" ry="10.4" fill={body} />
          <Path d="M42 84 Q32 93 40 101" fill="none" stroke={outline} strokeWidth="10.4" strokeLinecap="round" />
          <Path d="M78 84 Q88 93 80 101" fill="none" stroke={outline} strokeWidth="10.4" strokeLinecap="round" />
          <Path d="M42 84 Q32 93 40 101" fill="none" stroke={body} strokeWidth="6.6" strokeLinecap="round" />
          <Path d="M78 84 Q88 93 80 101" fill="none" stroke={body} strokeWidth="6.6" strokeLinecap="round" />
        </>
      )}
      <Circle cx="28" cy="58" r="12.4" fill={outline} />
      <Circle cx="92" cy="58" r="12.4" fill={outline} />
      <Circle cx="28" cy="58" r="9.6" fill={body} />
      <Circle cx="92" cy="58" r="9.6" fill={body} />
      <Line x1="60" y1="30" x2="60" y2="19" stroke={outline} strokeWidth="4.6" strokeLinecap="round" />
      <Antenna kind={look.antenna} fill={accent} stroke={outline} accent={plate} />
      <Circle cx="60" cy="58" r="31.2" fill={outline} />
      <Circle cx="60" cy="58" r="28.6" fill={body} />
      <Rect x="36" y="42" width="48" height="34" rx="15" fill={plate} />
      <Eyes look={look} mini={mini} />
      {mini ? null : <Path d="M51 70 Q60 75.5 69 70" fill="none" stroke={outline} strokeWidth="3" strokeLinecap="round" />}
      {mini ? null : <Gear kind={look.gear} look={look} />}
    </>
  );
}

function Antenna({ kind, fill, stroke, accent }: { kind: BotAntenna; fill: string; stroke: string; accent: string }) {
  const s = { stroke, strokeWidth: 1.8, strokeLinejoin: "round" as const };
  switch (kind) {
    case "bolt":
      return (
        <>
          <Rect x="52" y="10" width="16" height="9" rx="2" fill={fill} {...s} />
          <Line x1="56" y1="12" x2="56" y2="17" stroke={stroke} strokeWidth="1.4" />
          <Line x1="64" y1="12" x2="64" y2="17" stroke={stroke} strokeWidth="1.4" />
        </>
      );
    case "gear":
      return (
        <>
          <Path d="M60 6 l3 4 5-1 0 5 4 3-4 3 0 5-5-1-3 4-3-4-5 1 0-5-4-3 4-3 0-5 5 1 Z" fill={fill} {...s} />
          <Circle cx="60" cy="15" r="3" fill={accent} />
        </>
      );
    case "led":
      return (
        <>
          <Circle cx="60" cy="14" r="6.5" fill={fill} {...s} />
          <Circle cx="58" cy="12" r="2" fill="#FFFFFF" opacity={0.8} />
        </>
      );
    case "pin":
      return <Rect x="55" y="6" width="10" height="14" rx="5" fill={fill} {...s} />;
    case "fins":
      return (
        <>
          <Rect x="46" y="9" width="28" height="11" rx="2" fill={fill} {...s} />
          <Line x1="52" y1="9" x2="52" y2="20" stroke={stroke} strokeWidth="1.4" />
          <Line x1="58" y1="9" x2="58" y2="20" stroke={stroke} strokeWidth="1.4" />
          <Line x1="64" y1="9" x2="64" y2="20" stroke={stroke} strokeWidth="1.4" />
          <Line x1="70" y1="9" x2="70" y2="20" stroke={stroke} strokeWidth="1.4" />
        </>
      );
    case "branch":
      return (
        <>
          <Path d="M60 20 L52 11 M60 20 L68 10 M60 20 L60 8" fill="none" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
          <Circle cx="52" cy="11" r="3.4" fill={fill} {...s} />
          <Circle cx="68" cy="10" r="3.4" fill={fill} {...s} />
          <Circle cx="60" cy="7" r="3.4" fill={fill} {...s} />
        </>
      );
    case "atom":
      return (
        <>
          <Ellipse cx="60" cy="13" rx="11" ry="4.5" fill="none" stroke={fill} strokeWidth="2" />
          <Ellipse cx="60" cy="13" rx="4.5" ry="11" fill="none" stroke={fill} strokeWidth="2" />
          <Circle cx="60" cy="13" r="3.4" fill={fill} {...s} />
        </>
      );
    case "star":
      return <Path d="M60 3 L63.5 10.5 L71.5 11 L65.5 16.5 L67.5 24 L60 20 L52.5 24 L54.5 16.5 L48.5 11 L56.5 10.5 Z" fill={fill} {...s} />;
  }
}

const EYE_X = [48, 72];
const EYE_Y = 56;

/** White eyes with a coloured iris and catchlights. The league's eye kind changes the iris and the glint. */
function Eyes({ look, mini }: { look: BotLook; mini: boolean }) {
  const { eyes: kind, outline: ink, iris, accent } = look;
  const r = mini ? 11 : 10;
  return (
    <>
      {EYE_X.map((x, i) => {
        // Both eyes look a touch towards the middle, which reads as looking at you.
        const px = x + (i === 0 ? 0.8 : -0.8);
        return (
          <Fragment key={x}>
            {kind === "glow" ? <Circle cx={x} cy={EYE_Y} r={r + 2.6} fill={accent} opacity={0.45} /> : null}
            <Circle cx={x} cy={EYE_Y} r={r} fill="#FFFFFF" stroke={ink} strokeWidth="1.8" />
            {kind === "square" || kind === "pixel" ? (
              <Rect x={px - 6} y={EYE_Y - 5} width="12" height="12" rx={kind === "pixel" ? 1 : 4} fill={iris} />
            ) : (
              <Circle cx={px} cy={EYE_Y + 1} r="6.6" fill={iris} />
            )}
            <Circle cx={px} cy={EYE_Y + 1} r="3.6" fill="#10131A" />
            {kind === "rings" ? <Circle cx={px} cy={EYE_Y + 1} r="5.2" fill="none" stroke="#FFFFFF" strokeWidth="0.9" opacity={0.8} /> : null}
            {kind === "stars" ? (
              <Path d={`M${px + 2.4} ${EYE_Y - 5.6} l1.1 2.7 2.7 1.1 -2.7 1.1 -1.1 2.7 -1.1 -2.7 -2.7 -1.1 2.7 -1.1 Z`} fill="#FFFFFF" />
            ) : (
              <Circle cx={px + 2.4} cy={EYE_Y - 1.8} r={kind === "shine" ? 3 : 2.3} fill="#FFFFFF" />
            )}
            <Circle cx={px - 2.2} cy={EYE_Y + 3.6} r="1.2" fill="#FFFFFF" />
            {/* "bars" robots keep a relaxed upper lid. */}
            {kind === "bars" ? <Path d={`M${x - r} ${EYE_Y - 3} Q${x} ${EYE_Y - r - 4} ${x + r} ${EYE_Y - 3} Z`} fill={ink} /> : null}
            {mini ? null : <Path d={`M${x - 6} ${EYE_Y - r - 3.4} Q${x} ${EYE_Y - r - 7} ${x + 6} ${EYE_Y - r - 3.4}`} fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />}
          </Fragment>
        );
      })}
    </>
  );
}

/** Eyelids that close for a moment every few seconds. Opacity only, on the UI thread. */
function Blink({ size, look, delay }: { size: number; look: BotLook; delay: number }) {
  const shut = useSharedValue(0);
  useEffect(() => {
    shut.value = withRepeat(withSequence(withDelay(delay, withTiming(1, { duration: 50 })), withDelay(100, withTiming(0, { duration: 60 }))), -1);
    return () => cancelAnimation(shut);
  }, [shut, delay]);
  const style = useAnimatedStyle(() => ({ opacity: shut.value }));
  const k = size / 120;
  const d = 23 * k;
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, width: size, height: size }, style]}>
      {EYE_X.map((x) => (
        <View key={x} style={{ position: "absolute", left: x * k - d / 2, top: EYE_Y * k - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: look.plate, justifyContent: "center", alignItems: "center" }}>
          <View style={{ width: 17 * k, height: Math.max(1.5, 2.6 * k), borderRadius: 2 * k, backgroundColor: look.outline }} />
        </View>
      ))}
    </Animated.View>
  );
}

function Gear({ kind, look }: { kind: BotGear; look: BotLook }) {
  const { outline, accent, plate } = look;
  switch (kind) {
    case "wrench":
      return <Path d="M88 98 L100 86 M97 82 a5 5 0 1 0 6 6 l-3 -1 -2 -2 Z" fill={accent} stroke={outline} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />;
    case "monocle":
      return (
        <>
          <Circle cx="72" cy="56" r="12.4" fill="none" stroke={accent} strokeWidth="2.6" />
          <Path d="M82 61 Q86 72 80 80" fill="none" stroke={accent} strokeWidth="1.6" />
        </>
      );
    case "solder":
      return <Path d="M48 86 h8 v6 h8 M66 86 h6 v8" fill="none" stroke={accent} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />;
    case "chip":
      return (
        <>
          <Rect x="52" y="84" width="16" height="13" rx="2" fill={outline} />
          <Path d="M55 84v-3 M60 84v-3 M65 84v-3 M55 97v3 M60 97v3 M65 97v3" stroke={outline} strokeWidth="1.6" />
          <Rect x="56" y="88" width="8" height="5" rx="1" fill={accent} />
        </>
      );
    case "fan":
      return (
        <>
          <Circle cx="60" cy="91" r="7.5" fill={plate} stroke={outline} strokeWidth="1.6" />
          <Path d="M60 91 L60 84.5 M60 91 L66 94 M60 91 L54 94" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
        </>
      );
    case "net":
      return (
        <>
          <Path d="M50 88 L60 94 L70 87 M60 94 L60 100" fill="none" stroke={accent} strokeWidth="1.8" />
          <Circle cx="50" cy="88" r="2.4" fill={accent} />
          <Circle cx="60" cy="94" r="2.4" fill={accent} />
          <Circle cx="70" cy="87" r="2.4" fill={accent} />
        </>
      );
    case "sparks":
      return (
        <>
          <Circle cx="14" cy="34" r="3" fill={accent} />
          <Circle cx="104" cy="30" r="2.4" fill={accent} />
          <Circle cx="108" cy="84" r="3" fill={accent} />
          <Circle cx="12" cy="88" r="2.2" fill={accent} />
        </>
      );
    case "flare":
      return (
        <>
          <Path d="M14 30 l3 6 6 1 -5 3 1 6 -5 -3 -5 3 1 -6 -5 -3 6 -1 Z" fill={accent} />
          <Path d="M104 24 l2 4 4 1 -3 2 1 4 -4 -2 -4 2 1 -4 -3 -2 4 -1 Z" fill={accent} />
          <Path d="M48 86 L60 80 L72 86 L66 94 L54 94 Z" fill={accent} stroke={outline} strokeWidth="1.6" strokeLinejoin="round" />
        </>
      );
  }
}
