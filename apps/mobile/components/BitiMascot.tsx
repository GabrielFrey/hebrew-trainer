import { View } from "react-native";
import type { UiLang } from "@/lib/i18n";
import { t } from "@/lib/i18n";
import { useBitiLook, useWornOutfit } from "@/lib/outfit-store";
import type { BitiLook } from "@/lib/biti-look";
import type { OutfitId } from "@/lib/outfits";
import Svg, { Circle, Ellipse, Line, Path } from "./svg";

export type BitiMood = "idle" | "happy" | "think" | "sad" | "streak";

const NAVY = "#0A1628";
const OUTLINE = "#142033";
const CREAM = "#FDF3E2";
const PLATE = "#EEE0C6";
const CHEEK = "#EFBFA9";
const INK = "#142033";

const GOLD = "#FCD34D";
const TEAL = "#0C5F58";
const TERRACOTTA = "#B45309";
const HAIR = "#4A2E1F";

/** Accessories drawn over the unchanged mascot. Palette only: navy, cream, teal, terracotta, gold. */
function Outfit({ id }: { id: OutfitId }) {
  switch (id) {
    case "cap":
      return (
        <>
          <Path d="M35 40 Q60 20 85 40 Q60 33 35 40 Z" fill={TEAL} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />
          <Circle cx="60" cy="24" r="3.4" fill={GOLD} stroke={OUTLINE} strokeWidth="1.2" />
        </>
      );
    case "scarf":
      return (
        <>
          <Path d="M41 92 Q60 101 79 92" fill="none" stroke={TERRACOTTA} strokeWidth="6.4" strokeLinecap="round" />
          <Path d="M72 96 L76 107" fill="none" stroke={TERRACOTTA} strokeWidth="5.6" strokeLinecap="round" />
        </>
      );
    case "glasses":
      return (
        <>
          <Circle cx="45.5" cy="55" r="13.8" fill="none" stroke={TEAL} strokeWidth="2.4" />
          <Circle cx="74.5" cy="55" r="13.8" fill="none" stroke={TEAL} strokeWidth="2.4" />
          <Line x1="59.3" y1="54" x2="60.7" y2="54" stroke={TEAL} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
    case "crown":
      return <Path d="M44 34 L47 19 L54 28 L60 16 L66 28 L73 19 L76 34 Z" fill={GOLD} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />;
    case "medal":
      return (
        <>
          <Path d="M52 84 L60 96 M68 84 L60 96" fill="none" stroke={TERRACOTTA} strokeWidth="3.2" strokeLinecap="round" />
          <Circle cx="60" cy="99" r="5.6" fill={GOLD} stroke={OUTLINE} strokeWidth="1.4" />
        </>
      );

    case "bowtie":
      return (
        <>
          <Path d="M60 93 L47 86 L47 100 Z M60 93 L73 86 L73 100 Z" fill={TERRACOTTA} stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
          <Circle cx="60" cy="93" r="3.2" fill={GOLD} stroke={OUTLINE} strokeWidth="1.2" />
        </>
      );
    case "headphones":
      return (
        <>
          <Path d="M24 60 Q24 22 60 22 Q96 22 96 60" fill="none" stroke={TEAL} strokeWidth="4.4" strokeLinecap="round" />
          <Path d="M17 52 L25 52 L25 68 L17 68 Z M95 52 L103 52 L103 68 L95 68 Z" fill={TERRACOTTA} stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
        </>
      );
    case "beret":
      return (
        <>
          <Path d="M32 38 Q34 20 62 20 Q92 22 88 40 Q60 32 32 38 Z" fill={TERRACOTTA} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M60 20 L66 12" fill="none" stroke={OUTLINE} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
    case "shades":
      return (
        <>
          <Path d="M32 49 L58 49 L56 60 Q52 67 44 67 Q35 67 32 58 Z" fill={OUTLINE} stroke={GOLD} strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M88 49 L62 49 L64 60 Q68 67 76 67 Q85 67 88 58 Z" fill={OUTLINE} stroke={GOLD} strokeWidth="1.6" strokeLinejoin="round" />
          <Line x1="57" y1="51" x2="63" y2="51" stroke={GOLD} strokeWidth="2.2" strokeLinecap="round" />
        </>
      );
    case "gradcap":
      return (
        <>
          <Path d="M60 14 L92 28 L60 40 L28 28 Z" fill={NAVY} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M92 28 L92 42" fill="none" stroke={GOLD} strokeWidth="2.4" strokeLinecap="round" />
          <Circle cx="92" cy="44" r="3" fill={GOLD} stroke={OUTLINE} strokeWidth="1" />
        </>
      );
    case "wizard":
      return (
        <>
          <Path d="M36 40 L60 2 L84 40 Q60 33 36 40 Z" fill={NAVY} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M43 34 Q60 29 77 34" fill="none" stroke={GOLD} strokeWidth="3" strokeLinecap="round" />
          <Circle cx="62" cy="20" r="2.6" fill={GOLD} />
        </>
      );
    case "halo":
      return <Ellipse cx="60" cy="12" rx="22" ry="5.6" fill="none" stroke={GOLD} strokeWidth="3.6" />;
    case "laurel":
      return (
        <>
          <Path d="M30 44 Q26 28 40 20 M34 52 Q22 40 28 30 M90 44 Q94 28 80 20 M86 52 Q98 40 92 30" fill="none" stroke={TEAL} strokeWidth="4" strokeLinecap="round" />
          <Circle cx="60" cy="18" r="3.2" fill={GOLD} stroke={OUTLINE} strokeWidth="1.2" />
        </>
      );
    case "stars":
      return (
        <>
          <Path d="M20 24 L22.4 29 L28 29.8 L24 33.6 L25 39 L20 36.4 L15 39 L16 33.6 L12 29.8 L17.6 29 Z" fill={GOLD} stroke={OUTLINE} strokeWidth="1" strokeLinejoin="round" />
          <Path d="M100 18 L102 22 L107 22.8 L103.4 26 L104.2 31 L100 28.6 L95.8 31 L96.6 26 L93 22.8 L98 22 Z" fill={GOLD} stroke={OUTLINE} strokeWidth="1" strokeLinejoin="round" />
          <Circle cx="104" cy="92" r="3" fill={GOLD} />
          <Circle cx="16" cy="88" r="2.4" fill={GOLD} />
        </>
      );
    case "jewelcrown":
      return (
        <>
          <Path d="M40 36 L42 14 L52 26 L60 8 L68 26 L78 14 L80 36 Z" fill={GOLD} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />
          <Circle cx="60" cy="27" r="3.2" fill={TERRACOTTA} stroke={OUTLINE} strokeWidth="1" />
          <Circle cx="48" cy="31" r="2.2" fill={TEAL} stroke={OUTLINE} strokeWidth="0.9" />
          <Circle cx="72" cy="31" r="2.2" fill={TEAL} stroke={OUTLINE} strokeWidth="0.9" />
        </>
      );
  }
}

/** Hair that sits behind the head. */
function HairBack({ hair }: { hair: BitiLook["hair"] }) {
  if (hair === "long")
    return <Path d="M30 52 Q24 96 34 104 Q44 98 44 84 L76 84 Q76 98 86 104 Q96 96 90 52 Q60 8 30 52 Z" fill={HAIR} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />;
  if (hair === "ponytail")
    return <Path d="M84 42 Q108 40 104 66 Q102 86 92 94 Q96 74 88 62 Z" fill={HAIR} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />;
  return null;
}

/** Hair over the top of the head, drawn after the face plate and before the eyes. */
function HairFront({ hair }: { hair: BitiLook["hair"] }) {
  switch (hair) {
    case "short":
      return <Path d="M33 50 Q30 29 60 28.5 Q90 29 87 50 Q76 38 60 40 Q44 38 33 50 Z" fill={HAIR} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />;
    case "curly":
      return (
        <Path
          d="M32 50 Q24 40 34 34 Q32 24 44 26 Q50 17 60 24 Q70 17 76 26 Q88 24 86 34 Q96 40 88 50 Q76 39 60 41 Q44 39 32 50 Z"
          fill={HAIR}
          stroke={OUTLINE}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      );
    case "long":
    case "ponytail":
      return <Path d="M32 52 Q30 29 60 28.5 Q90 29 88 52 Q80 40 66 38 Q50 44 32 52 Z" fill={HAIR} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />;
    case "bun":
      return (
        <>
          <Circle cx="60" cy="19" r="9" fill={HAIR} stroke={OUTLINE} strokeWidth="1.6" />
          <Path d="M32 52 Q30 29 60 28.5 Q90 29 88 52 Q80 40 66 38 Q50 44 32 52 Z" fill={HAIR} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />
        </>
      );
    default:
      return null;
  }
}

function FacialHair({ face }: { face: BitiLook["face"] }) {
  if (face === "beard")
    return <Path d="M33 66 Q32 97 60 99 Q88 97 87 66 Q82 87 60 87 Q38 87 33 66 Z" fill={HAIR} stroke={OUTLINE} strokeWidth="1.6" strokeLinejoin="round" />;
  if (face === "mustache")
    return <Path d="M46 70 Q53 63 60 67.5 Q67 63 74 70 Q67 73 60 70.5 Q53 73 46 70 Z" fill={HAIR} stroke={OUTLINE} strokeWidth="1.2" strokeLinejoin="round" />;
  return null;
}

function Lashes() {
  return (
    <Path
      d="M33.5 49 L29.5 45.5 M36.5 45.5 L33.8 41.5 M86.5 49 L90.5 45.5 M83.5 45.5 L86.2 41.5"
      fill="none"
      stroke={OUTLINE}
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  );
}

function HairBow() {
  return (
    <>
      <Path d="M38 35 L49 29 L49 41 Z M38 35 L27 29 L27 41 Z" fill={TERRACOTTA} stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
      <Circle cx="38" cy="35" r="2.6" fill={GOLD} stroke={OUTLINE} strokeWidth="1" />
    </>
  );
}

export function BitiMascot({
  mood = "idle",
  size = 88,
  lang = "en",
  outfit,
  extras,
  look,
}: {
  mood?: BitiMood;
  size?: number;
  lang?: UiLang;
  /** Defaults to the outfit the learner wears; pass null for none or an id to preview one. */
  outfit?: OutfitId | null;
  /** More outfits worn together, in drawing order (path mascots); the learner's own Biti wears one. */
  extras?: readonly OutfitId[];
  /** Defaults to the look the learner chose; pass one to preview it. */
  look?: BitiLook;
}) {
  const own = useBitiLook();
  const shape = look ?? own;
  const worn = useWornOutfit();
  const dressed = outfit === undefined ? worn : outfit;
  const happy = mood === "happy" || mood === "streak";
  const sad = mood === "sad";
  const smile = happy
    ? "M46 72 Q60 85 74 72"
    : sad
      ? "M48 80 Q60 73 72 80"
      : mood === "think"
        ? "M50 76 Q63 80 73 75"
        : "M48 73.5 Q60 81.5 72 73.5";
  const pupilDx = mood === "think" ? 2.2 : 0;
  const pupilDy = mood === "think" ? 2.4 : sad ? 1.6 : 0.4;
  const ball = sad ? { cx: 49, cy: 21 } : { cx: 60, cy: 18.8 };
  const mouthW = happy ? 4.6 : 4.2;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t(lang, `mascot.${mood}`)}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <HairBack hair={shape.hair} />
        <Circle cx="28" cy="58" r="12.4" fill={CREAM} />
        <Circle cx="92" cy="58" r="12.4" fill={CREAM} />
        <Circle cx="28" cy="58" r="10.6" fill={NAVY} />
        <Circle cx="92" cy="58" r="10.6" fill={NAVY} />
        <Circle cx="28" cy="58" r="4.4" fill="#1A2C44" />
        <Circle cx="92" cy="58" r="4.4" fill="#1A2C44" />
        <Ellipse cx="60" cy="90.5" rx="20" ry="12.2" fill={OUTLINE} />
        <Ellipse cx="60" cy="90.5" rx="17.8" ry="10.4" fill={CREAM} />
        <Path d="M42 84 Q32 93 40 101" fill="none" stroke={NAVY} strokeWidth="10.4" strokeLinecap="round" />
        <Path d="M78 84 Q88 93 80 101" fill="none" stroke={NAVY} strokeWidth="10.4" strokeLinecap="round" />
        <Circle cx="60" cy="58" r="31.2" fill={OUTLINE} />
        <Circle cx="60" cy="58" r="28.6" fill={CREAM} />
        <Path d="M39 48 Q60 41.5 81 48" fill="none" stroke={PLATE} strokeWidth="2.4" strokeLinecap="round" />
        <Ellipse cx="41" cy="68.5" rx="6.4" ry="3.8" fill={CHEEK} />
        <Ellipse cx="79" cy="68.5" rx="6.4" ry="3.8" fill={CHEEK} />
        <HairFront hair={shape.hair} />
        {shape.sex === "girl" ? <HairBow /> : null}
        <FacialHair face={shape.face} />
        <Line
          x1="60"
          y1="29.5"
          x2={sad ? 51 : 60}
          y2={sad ? 22 : 19.5}
          stroke={NAVY}
          strokeWidth="4.6"
          strokeLinecap="round"
        />
        <Circle
          cx={ball.cx}
          cy={ball.cy}
          r="5.4"
          fill={mood === "streak" ? "#FCD34D" : "#B45309"}
          stroke={OUTLINE}
          strokeWidth="1.8"
        />
        {mood === "streak" ? (
          <>
            <Path
              d="M26 30 L28.5 36 L35 34 L30 39 L31 46 L26 42 L20 46 L22 39 L17 34 L24 36 Z"
              fill="#FCD34D"
              stroke={OUTLINE}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <Path
              d="M90 26 L92 31.5 L98 30 L94 35 L95 41 L90 37.5 L85 41 L86.5 35 L82 30 L88 31.5 Z"
              fill="#FCD34D"
              stroke={OUTLINE}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </>
        ) : null}
        <Circle cx="45.5" cy="55" r="12.4" fill={OUTLINE} />
        <Circle cx="74.5" cy="55" r="12.4" fill={OUTLINE} />
        <Circle cx="45.5" cy="55" r="9.7" fill="#FFFFFF" />
        <Circle cx="74.5" cy="55" r="9.7" fill="#FFFFFF" />
        <Circle cx={45.5 + pupilDx} cy={55 + pupilDy} r="7.3" fill={INK} />
        <Circle cx={74.5 + pupilDx} cy={55 + pupilDy} r="7.3" fill={INK} />
        <Circle cx={45.5 + pupilDx + 2.4} cy={55 + pupilDy - 2.6} r="2.7" fill="#FFFFFF" />
        <Circle cx={74.5 + pupilDx + 2.4} cy={55 + pupilDy - 2.6} r="2.7" fill="#FFFFFF" />
        <Circle cx={45.5 + pupilDx - 2.6} cy={55 + pupilDy + 2.4} r="1.15" fill="#FFFFFF" />
        <Circle cx={74.5 + pupilDx - 2.6} cy={55 + pupilDy + 2.4} r="1.15" fill="#FFFFFF" />
        {shape.sex === "girl" ? <Lashes /> : null}
        <Path d={smile} fill="none" stroke={INK} strokeWidth={mouthW} strokeLinecap="round" />
        {mood === "happy" ? (
          <Path
            d="M86 42 L91 33 L96 42"
            fill="none"
            stroke="#0C5F58"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {dressed ? <Outfit id={dressed} /> : null}
        {extras?.map((id) => <Outfit key={id} id={id} />)}
      </Svg>
    </View>
  );
}
