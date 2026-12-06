import { GlassMotionProvider } from "@/lib/glass-motion";
import { NotoSansHebrew_400Regular, NotoSansHebrew_700Bold, useFonts } from "@expo-google-fonts/noto-sans-hebrew";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { I18nManager, Pressable, Text, View } from "react-native";
import { BitiMascot } from "@/components/BitiMascot";
import { deviceUiLang } from "@/lib/device-lang";
import { t } from "@/lib/i18n";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@/lib/auth";
import { registerRecordedAudio } from "@/lib/audio-native";
import { registerLocalReminders } from "@/lib/notifications";
import { usePalette, useScheme } from "@/lib/theme";

registerLocalReminders();
registerRecordedAudio();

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

const TAB_ROUTES = ["learn/index", "practice", "alphabet", "verbs", "profile"];

function StackNav() {
  const palette = usePalette();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.sand },
      }}
    >
      {/* Tabs swap instantly: no slide-in, so a tap on the bar is not followed by a 350 ms transition. */}
      {TAB_ROUTES.map((name) => (
        <Stack.Screen key={name} name={name} options={{ animation: "none" }} />
      ))}
    </Stack>
  );
}

export default function Layout() {
  const scheme = useScheme();
  const palette = usePalette();
  const [loaded] = useFonts({ NotoSansHebrew_400Regular, NotoSansHebrew_700Bold });
  if (!loaded) return <View style={{ flex: 1, backgroundColor: palette.sand }} />;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <AuthProvider>
          <GlassMotionProvider>
            <StackNav />
          </GlassMotionProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
