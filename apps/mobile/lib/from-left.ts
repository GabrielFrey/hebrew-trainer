import { I18nManager } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { uiDirection } from "@/lib/ui-language";

/**
 * The style key for placing something by a coordinate measured from the left edge. iOS swaps a `left`
 * style to `right` only when the native RTL flag is on and the layout itself runs right to left, so only
 * then does asking for `right` land on the physical left. The flag alone is stale until the next launch
 * after a language change, and the direction alone says nothing about the swap.
 */
export function useFromLeft(): "left" | "right" {
  const rtl = uiDirection(useAuth().lang) === "rtl";
  return rtl && I18nManager.isRTL && I18nManager.getConstants().doLeftAndRightSwapInRTL !== false ? "right" : "left";
}

/**
 * Safe area insets to put into `left` / `right` styles so each lands on its own physical side:
 * in Hebrew iOS swaps those styles, while the insets stay physical.
 */
export function useSideInsets(): { left: number; right: number } {
  const insets = useSafeAreaInsets();
  return useFromLeft() === "left" ? { left: insets.left, right: insets.right } : { left: insets.right, right: insets.left };
}
