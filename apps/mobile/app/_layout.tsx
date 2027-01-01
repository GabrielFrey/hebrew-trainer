import { NotoSansHebrew_400Regular, NotoSansHebrew_700Bold, useFonts } from "@expo-google-fonts/noto-sans-hebrew";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useLayoutEffect } from "react";
import { Appearance, I18nManager, Platform, Pressable, Text, View } from "react-native";
import * as SystemUI from "expo-system-ui";
import { usePrefs } from "@/lib/prefs";
import { BitiMascot } from "@/components/BitiMascot";
import { deviceUiLang } from "@/lib/device-lang";
import { t } from "@/lib/i18n";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/lib/auth";
import { registerRecordedAudio } from "@/lib/audio-native";
import { FpsMeter } from "@/components/FpsMeter";
import { LaunchSplash } from "@/components/LaunchSplash";
import { registerLocalReminders } from "@/lib/notifications";
import { whenFirstScreen } from "@/lib/launch";
import { usePalette, useScheme } from "@/lib/theme";

registerRecordedAudio();
// Expo runs the async calls of all its modules in one queue: fonts, SQLite, the keychain and notifications. Loading
// notifications reads the keychain, so it waits until the first screen is up instead of standing in front of the session.
if (Platform.OS !== "web") whenFirstScreen(() => setTimeout(registerLocalReminders, 1200), 10000);

I18nManager.allowRTL(true);

/** Friendly crash screen with retry (main-branch error-screen pattern), Biti palette + mascot. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const lang = deviceUiLang();
  const palette = usePalette();
  return (
    <View testID="error-screen" style={{ flex: 1, backgroundColor: palette.sand, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
      <BitiMascot lang={lang} mood="sad" />
      <Text style={{ fontSize: 22, fontWeight: "700", color: palette.ink, textAlign: "center" }}>{t(lang, "lesson.errorTitle")}</Text>
      <Text style={{ color: palette.inkSoft, textAlign: "center" }}>{t(lang, "lesson.errorBody")}</Text>
      {__DEV__ ? <Text style={{ color: palette.line, fontSize: 12, textAlign: "center" }}>{error.message}</Text> : null}
      <Pressable
        testID="error-retry"
        accessibilityRole="button"
        onPress={retry}
        style={{ backgroundColor: palette.olive, borderRadius: 999, minHeight: 44, justifyContent: "center", paddingVertical: 14, paddingHorizontal: 28 }}
      >
        <Text style={{ color: palette.paper, fontWeight: "700" }}>{t(lang, "lesson.retry")}</Text>
      </Pressable>
    </View>
  );
}

// Stack screens a tab bar leads to directly. The five tabs themselves live in the (tabs) navigator.
const TAB_ROUTES = new Set(["(tabs)", "review", "speak"]);
const PRELOAD_TABS = ["/practice", "/alphabet", "/verbs", "/profile", "/leagues"] as const;

function StackNav() {
  const palette = usePalette();
  const scheme = useScheme();
  // Mount the other tab screens once the first one is on screen, so a later tap attaches a screen that is
  // already built instead of constructing it on the press. Not earlier: they would hold up the first screen.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = whenFirstScreen(() => {
      // One at a time with a pause between, so a tap or a scroll right after the launch never waits for all five.
      const next = (i: number) => {
        const href = PRELOAD_TABS[i];
        if (!href) return;
        timer = setTimeout(() => {
          router.prefetch(href);
          next(i + 1);
        }, i === 0 ? 450 : 250);
      };
      next(0);
    }, 4000);
    return () => {
      cancel();
      clearTimeout(timer);
    };
  }, []);
  return (
    <Stack
      screenOptions={({ route }) => ({
        headerShown: false,
        contentStyle: { backgroundColor: palette.sand },
        // On iOS the top screen decides the colour of the clock, not <StatusBar>. Left unset it follows the phone's
        // theme, which gave a white clock on a light screen when the app's own theme is light.
        statusBarStyle: scheme === "dark" ? "light" : "dark",
        // Tab screens cross-fade in place (short native fade, no slide) so a switch reads as one smooth
        // motion instead of a hard cut. freezeOnBlur stays off so a prefetched screen does not pay a thaw on focus.
        ...(TAB_ROUTES.has(route.name) ? { animation: "fade" as const, animationDuration: 200, freezeOnBlur: false } : {}),
        // The profile from the header's Biti is a sheet over every tab: close with the cross or a swipe down.
        ...(route.name === "me" ? { presentation: "modal" as const } : {}),
      })}
    />
  );
}

export default function Layout() {
  const scheme = useScheme();
  const palette = usePalette();
  const { theme } = usePrefs();
  // Before paint, so the native splash (a dynamic colour) and the root view match the app theme
  // while they are still covered. A later fade from the system colour is the light flash.
  useLayoutEffect(() => {
    Appearance.setColorScheme?.(theme === "system" ? "unspecified" : theme);
    if (Platform.OS === "web") return;
    void SystemUI.setBackgroundColorAsync(palette.sand).catch(() => undefined);
  }, [theme, palette.sand]);
  const [fonts, fontError] = useFonts({ NotoSansHebrew_400Regular, NotoSansHebrew_700Bold });
  // The splash and the saved session do not need the fonts, so they start at once. If the fonts fail, the system one is used.
  const loaded = fonts || fontError !== null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: palette.sand }}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <AuthProvider>
          {loaded ? <StackNav /> : null}
          <FpsMeter />
          <LaunchSplash />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
