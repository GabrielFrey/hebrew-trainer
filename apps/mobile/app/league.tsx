import { useEffect } from "react";
import { View } from "react-native";
import { goTab } from "@/lib/tab-switch";
import { usePalette } from "@/lib/theme";

/**
 * Old address of the league screen, kept for biti://league, pushes and older links.
 * The league now lives in the League tab, so this hands over to it at once.
 */
export default function LeagueRedirect() {
  const palette = usePalette();
  useEffect(() => {
    goTab("/leagues");
  }, []);
  return <View testID="league" style={{ flex: 1, backgroundColor: palette.sand }} />;
}
