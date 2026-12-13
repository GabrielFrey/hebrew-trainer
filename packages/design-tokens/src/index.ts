export const brand = {
  name: "Biti",
  nameHe: "Biti",
  mascot: "Biti",
} as const;

/**
 * Palette decided in docs/color-research.md.
 * Semantic aliases (primary/success/error) sit beside legacy token names
 * (indigo/olive/pomegranate) so existing class names keep working.
 */
export const color = {
  light: {
    ink: "#10192A",
    inkSoft: "#243244",
    sand: "#F5F7FB",
    sandDeep: "#E6EDF5",
    paper: "#FFFFFF",
    pomegranate: "#9A3412",
    olive: "#0C5F58",
    indigo: "#184A82",
    gold: "#854D0E",
    line: "#4A5568",
    track: "#6E7C8F",
    glass: "rgba(255, 255, 255, 0.92)",
    correct: "#0C5F58",
    incorrect: "#9A3412",
    almost: "#854D0E",
    correctBg: "#D7EDEA",
    incorrectBg: "#FFEDD5",
    almostBg: "#FEF3C7",
    selectedBg: "#D6E4F8",
    primary: "#184A82",
    secondary: "#5A4A9A",
    accent: "#7C3AED",
    success: "#0C5F58",
    error: "#9A3412",
    warning: "#854D0E",
  },
  dark: {
    ink: "#E8EEF6",
    inkSoft: "#B8C4D4",
    sand: "#101820",
    sandDeep: "#182230",
    paper: "#1A2432",
    pomegranate: "#F0A36A",
    olive: "#5EEAD4",
    indigo: "#8BB6EA",
    gold: "#FCD34D",
    line: "#8AA0B5",
    track: "#7D92A8",
    glass: "rgba(16, 24, 32, 0.92)",
    correct: "#5EEAD4",
    incorrect: "#FDBA74",
    almost: "#FCD34D",
    correctBg: "#134E4A",
    incorrectBg: "#7C2D12",
    almostBg: "#78350F",
    selectedBg: "#1B3A63",
    primary: "#8BB6EA",
    secondary: "#C4B5FD",
    accent: "#C4B5FD",
    success: "#5EEAD4",
    error: "#FDBA74",
    warning: "#FCD34D",
  },
  /** Increase Contrast: flat surfaces, black/white text, same accent hues. */
  lightContrast: {
    ink: "#000000",
    inkSoft: "#1A1A1A",
    sand: "#FFFFFF",
    sandDeep: "#E4E4E8",
    paper: "#FFFFFF",
    pomegranate: "#9A3412",
    olive: "#0C5F58",
    indigo: "#184A82",
    gold: "#854D0E",
    line: "#3A3A3C",
    track: "#5C5C60",
    glass: "#FFFFFF",
    correct: "#0C5F58",
    incorrect: "#9A3412",
    almost: "#854D0E",
    correctBg: "#D7EDEA",
    incorrectBg: "#FFEDD5",
    almostBg: "#FEF3C7",
    selectedBg: "#D6E4F8",
    primary: "#184A82",
    secondary: "#5A4A9A",
    accent: "#7C3AED",
    success: "#0C5F58",
    error: "#9A3412",
    warning: "#854D0E",
  },
  darkContrast: {
    ink: "#FFFFFF",
    inkSoft: "#F2F2F7",
    sand: "#000000",
    sandDeep: "#1C1C1E",
    paper: "#000000",
    pomegranate: "#F0A36A",
    olive: "#5EEAD4",
    indigo: "#8BB6EA",
    gold: "#FCD34D",
    line: "#E5E5EA",
    track: "#C7C7CC",
    glass: "#000000",
    correct: "#5EEAD4",
    incorrect: "#FDBA74",
    almost: "#FCD34D",
    correctBg: "#134E4A",
    incorrectBg: "#7C2D12",
    almostBg: "#78350F",
    selectedBg: "#1B3A63",
    primary: "#8BB6EA",
    secondary: "#C4B5FD",
    accent: "#C4B5FD",
    success: "#5EEAD4",
    error: "#FDBA74",
    warning: "#FCD34D",
  },
} as const;

/**
 * Liquid Glass layers (docs/design-system.md, "Glass"). Built from gradients, hairline edges
 * and shadows only, so Android and iOS look the same: no BlurView, no backdrop-filter.
 * Accent hues are NOT repeated here: mint = `olive`, periwinkle = `indigo`, gold = `gold`.
 * Only what the palette does not have lives here. Increase Contrast ignores this set (flat surfaces).
 */
export const glass = {
  dark: {
    cardFill: "rgba(27, 37, 54, 0.92)",
    chromeFill: "rgba(34, 47, 64, 0.82)",
    solid: "#1F2A3A",
    rowBorder: "rgba(232, 238, 245, 0.55)",
    okSurface: "rgba(18, 76, 74, 0.94)",
    badSurface: "rgba(120, 42, 22, 0.94)",
    onSheet: "#FFFFFF",
    trackBg: "rgba(255, 255, 255, 0.12)",
    pathBase: "rgba(147, 170, 200, 0.34)",
    pathHi: "rgba(255, 255, 255, 0.22)",
    lockGold: "#E7C766",
    warm: "#FF9A5C",
    muted: "#93A1B3",
    /** Specular and edge light, white on dark glass. */
    light: "255, 255, 255",
    shade: "0, 0, 0",
    glowTop: 0.12,
    edgeTop: 0.38,
    shadowOpacity: 0.38,
    /** Mint primary button. */
    mintFace: ["#8CF4E4", "#5EEAD4", "#3FCDB8"],
    mintText: "#06241E",
    mintGlow: "#5EEAD4",
    /** Selected chip / segment (periwinkle). */
    chipFace: ["#B5CCFB", "#93B4F8", "#7498EA"],
    chipText: "#0B1A33",
    chipGlow: "rgba(147, 180, 248, 0.28)",
    barFace: ["#9CF7E9", "#5EEAD4", "#33C4AE"],
  },
  light: {
    cardFill: "rgba(255, 255, 255, 0.94)",
    chromeFill: "rgba(255, 255, 255, 0.86)",
    solid: "#FFFFFF",
    rowBorder: "rgba(16, 25, 42, 0.28)",
    okSurface: "rgba(215, 237, 234, 0.97)",
    badSurface: "rgba(255, 237, 213, 0.97)",
    onSheet: "#10192A",
    trackBg: "rgba(16, 25, 42, 0.10)",
    pathBase: "rgba(74, 85, 104, 0.30)",
    pathHi: "rgba(255, 255, 255, 0.70)",
    lockGold: "#854D0E",
    warm: "#9A3412",
    muted: "#4A5568",
    light: "255, 255, 255",
    shade: "16, 25, 42",
    glowTop: 0.9,
    edgeTop: 0.95,
    shadowOpacity: 0.14,
    mintFace: ["#1B8279", "#0C5F58", "#094B46"],
    mintText: "#FFFFFF",
    mintGlow: "#0C5F58",
    chipFace: ["#2E6AAA", "#184A82", "#103A68"],
    chipText: "#FFFFFF",
    chipGlow: "rgba(24, 74, 130, 0.22)",
    barFace: ["#2A9A90", "#0C5F58", "#094B46"],
  },
} as const;

export type GlassTokens = (typeof glass)["dark"] | (typeof glass)["light"];

function srgbChannel(hex: string, index: number): number {
  const n = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.2 relative luminance for an opaque #RRGGBB color. */
export function relativeLuminance(hex: string): number {
  return 0.2126 * srgbChannel(hex, 0) + 0.7152 * srgbChannel(hex, 1) + 0.0722 * srgbChannel(hex, 2);
}

/** Contrast ratio in the WCAG 2.2 sense. Order does not matter. */
export function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 22,
  xl: 32,
  pill: 999,
} as const;

export const type = {
  ui: { family: "Source Serif 4, Georgia, serif", body: "16px", heading: "28px" },
  hebrew: { family: '"Noto Sans Hebrew", "Frank Ruhl Libre", sans-serif', minPx: 32 },
  reading: { family: '"Frank Ruhl Libre", "Noto Sans Hebrew", serif', lineHeight: 1.75 },
} as const;

export const motion = {
  fast: "140ms",
  med: "220ms",
  reduce: "0ms",
} as const;

export const xp = {
  exercise: 10,
  perfectBonus: 15,
  hintMultiplier: [1, 0.7, 0.4, 0.2],
  dailyGoal: 50,
} as const;

export const srsStepsDays = [1, 3, 7, 14, 30] as const;
export const heartsMax = 5;
export const heartsRegenMinutes = 30;
