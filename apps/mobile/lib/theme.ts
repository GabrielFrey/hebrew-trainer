import { useColorScheme } from "react-native";
import { color, radius, space } from "@biti/design-tokens";
import { useA11y } from "./a11y";

export type Palette = (typeof color)["light"] | (typeof color)["dark"] | (typeof color)["lightContrast"] | (typeof color)["darkContrast"];

export function useScheme(): "light" | "dark" {
  return useColorScheme() === "dark" ? "dark" : "light";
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
