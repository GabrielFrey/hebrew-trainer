import { router, Tabs } from "expo-router";
import { useEffect } from "react";
import { startPush } from "@/lib/push";
import { markSignUpOffered, shouldOfferSignUp } from "@/lib/social";
import { usePalette } from "@/lib/theme";

/**
 * The five tab screens live in one tabs navigator and stay mounted after their first visit, so a switch
 * shows a screen that is already built instead of constructing it on the press (smoothness plan, stage 5).
 * The navigator draws no bar: each screen's Shell draws the shared drop bar.
 */
export default function TabsLayout() {
  const palette = usePalette();
  // Learners who started before accounts existed see the sign-up screen once; no state, so no re-render here.
  useEffect(() => {
    startPush();
    let live = true;
    void shouldOfferSignUp().then(async (offer) => {
      if (!offer || !live) return;
      await markSignUpOffered();
      router.push("/account");
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <Tabs
      tabBar={() => null}
      screenOptions={{
        headerShown: false,
        lazy: true,
        // Shell already returns its last tree while hidden; freezing would add a thaw on every return.
        freezeOnBlur: false,
        // No cross-fade: a fade draws the outgoing and incoming screens half transparent at once, so their texts mix.
        // The kept screen is already built, so the switch is a single-frame swap: one screen on top, the rest detached.
        animation: "none",
        sceneStyle: { backgroundColor: palette.sand },
      }}
    >
      <Tabs.Screen name="learn" />
      <Tabs.Screen name="practice" />
      <Tabs.Screen name="alphabet" />
      <Tabs.Screen name="verbs" />
      <Tabs.Screen name="leagues" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
