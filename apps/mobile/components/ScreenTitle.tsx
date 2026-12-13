import type { ReactNode } from "react";
import { Text } from "react-native";
import { usePalette } from "@/lib/theme";

/**
 * Large title on the platform UI font (SF Pro on iOS, Roboto on Android).
 * Hebrew lesson text stays on Noto Sans Hebrew. Dynamic Type is on, capped so a 34pt
 * title can grow without pushing the screen off in one step.
 */
export function ScreenTitle({ children, testID, center = false, size = 34 }: { children: ReactNode; testID?: string; center?: boolean; size?: number }) {
  const palette = usePalette();
  return (
    <Text
      testID={testID}
      allowFontScaling
      maxFontSizeMultiplier={1.8}
      style={{
        fontSize: size,
        lineHeight: Math.round(size * 1.2),
        fontWeight: "700",
        color: palette.ink,
        textAlign: center ? "center" : undefined,
      }}
    >
      {children}
    </Text>
  );
}
