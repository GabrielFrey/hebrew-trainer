import { type ReactNode } from "react";
import { View } from "react-native";
import { usePalette } from "@/lib/theme";

export type LiquidCardProps = {
  children: ReactNode;
  /** Centred over the drop in the card's bottom edge; the caller supplies the touch target. */
  dropSlot?: ReactNode;
  /** A bundled image (`require(...)`) refracted through the rim on the Skia path. */
  backdropSource?: number | null;
  press: import("react-native-reanimated").SharedValue<number>;
  pulse: import("react-native-reanimated").SharedValue<number>;
  dragY: import("react-native-reanimated").SharedValue<number>;
  dropRadius?: number;
  height?: number;
  testID?: string;
};

export const CARD_RADIUS = 28;

/** Opaque card for web, Reduce Transparency and Increase Contrast: same layout, no glass. */
export function LiquidGlassPlain({ children, dropSlot, dropRadius = 34, height = 150, testID }: LiquidCardProps) {
  const palette = usePalette();
  return (
    <View testID={testID} style={{ height: height + dropRadius + 10 }}>
      <View style={{ height, borderRadius: CARD_RADIUS, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, padding: 18, justifyContent: "center" }}>{children}</View>
      {dropSlot ? (
        <View style={{ position: "absolute", top: height + dropRadius * 0.15 - dropRadius, left: 0, right: 0, alignItems: "center" }}>
          <View style={{ width: dropRadius * 2, height: dropRadius * 2, borderRadius: dropRadius, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, alignItems: "center", justifyContent: "center" }}>{dropSlot}</View>
        </View>
      ) : null}
    </View>
  );
}
