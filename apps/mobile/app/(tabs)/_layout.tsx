import { Tabs } from "expo-router";
import { usePalette } from "@/lib/theme";

/**
 * The five tab screens live in one tabs navigator and stay mounted after their first visit, so a switch
 * shows a screen that is already built instead of constructing it on the press (smoothness plan, stage 5).
 * The navigator draws no bar: each screen's Shell draws the shared drop bar.
 */
export default function TabsLayout() {
  const palette = usePalette();
  return (
    <Tabs
      tabBar={() => null}
      screenOptions={{
        headerShown: false,
        lazy: true,
        // Shell already returns its last tree while hidden; freezing would add a thaw on every return.
        freezeOnBlur: false,
        animation: "fade",
        transitionSpec: { animation: "timing", config: { duration: 200 } },
        sceneStyle: { backgroundColor: palette.sand },
      }}
    >
      <Tabs.Screen name="learn" />
      <Tabs.Screen name="practice" />
      <Tabs.Screen name="alphabet" />
      <Tabs.Screen name="verbs" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
