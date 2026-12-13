import { useColorScheme } from "react-native";
import { color, glass, radius, space, type GlassTokens } from "@biti/design-tokens";
import { useA11y } from "./a11y";
import { usePrefs } from "./prefs";

export type Palette = (typeof color)["light"] | (typeof color)["dark"] | (typeof color)["lightContrast"] | (typeof color)["darkContrast"];

/** The learner's choice (Profile) wins; "system" follows the device. */
export function useScheme(): "light" | "dark" {
  const system = useColorScheme() === "dark" ? "dark" : "light";
  const { theme } = usePrefs();
  return theme === "light" || theme === "dark" ? theme : system;
}

/** Light/dark from the system. Increase Contrast swaps in the flat black/white surfaces. */
export function usePalette(): Palette {
  const scheme = useScheme();
  const { increaseContrast } = useA11y();
  if (scheme === "dark") return increaseContrast ? color.darkContrast : color.dark;
  return increaseContrast ? color.lightContrast : color.light;
}

export const layout = {
  space,
  radius,
  hebrewSize: 32,
} as const;

/** Glass layer tokens for the current scheme. */
export function useGlassTokens(): GlassTokens {
  return useScheme() === "dark" ? glass.dark : glass.light;
}
