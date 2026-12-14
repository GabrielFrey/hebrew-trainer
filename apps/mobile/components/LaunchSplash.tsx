import { color } from "@biti/design-tokens";
import * as SplashScreen from "expo-splash-screen";
import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, Appearance, Platform, StyleSheet, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { LaunchBiti } from "@/components/LaunchBiti";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

const LOGO = 235;
const START_SCALE = 0.85;

// The native splash follows the system appearance, not the in-app theme. Read it before the app overrides it.
const NATIVE_BACKGROUND = Appearance.getColorScheme() === "dark" ? color.dark.sand : color.light.sand;

/** Once per JS runtime: a cold start. Coming back from the background does not replay it. */
let played = Platform.OS === "web";

if (Platform.OS !== "web") {
  void SplashScreen.preventAutoHideAsync().catch(() => undefined);
  // Never leave the learner on the native splash if something above this screen fails.
  setTimeout(() => void SplashScreen.hideAsync().catch(() => undefined), 4000);
}

/**
 * The native splash is a bare background, so everything the learner sees is already moving. The app
 * mounts and initialises underneath, so this only covers it for a moment and never holds it back.
 */
export function LaunchSplash() {
  const [visible, setVisible] = useState(!played);
  const hide = useCallback(() => setVisible(false), []);
  return visible ? <Overlay onDone={hide} /> : null;
}

function Overlay({ onDone }: { onDone: () => void }) {
  const { ready, lang } = useAuth();
  const insets = useSafeAreaInsets();
  const palette = usePalette();
  const [logoReady, setLogoReady] = useState(false);
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  const screen = useSharedValue(1);
  const theme = useSharedValue(0);
  const scale = useSharedValue(START_SCALE);
  const appear = useSharedValue(0);
  const name = useSharedValue(0);
  const rise = useSharedValue(40);
  const eyes = useSharedValue(1);
  const smile = useSharedValue(0);
  const wiggle = useSharedValue(0);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduceMotion)
      .catch(() => setReduceMotion(false));
  }, []);

  useEffect(() => {
    if (!ready || !logoReady || reduceMotion === null) return;
    // Wait one frame so the overlay is on screen before the native splash goes.
    const frame = requestAnimationFrame(() => {
      played = true;
      void SplashScreen.hideAsync().catch(() => undefined);
      // Fades are the reduced-motion version itself, so Reanimated must not skip them.
      const fade = (duration: number) => ({ duration, reduceMotion: ReduceMotion.Never });
      theme.value = withTiming(1, fade(200));
      if (reduceMotion) {
        scale.value = 1;
        rise.value = 0;
        appear.value = withTiming(1, fade(250));
        name.value = withTiming(1, fade(250));
      } else {
        // Biti appears and grows, waves the antenna, blinks and grins; then the name slides up.
        appear.value = withTiming(1, fade(500));
        scale.value = withSpring(1, { duration: 800, dampingRatio: 0.65 });
        const blink = () => withSequence(withTiming(0, { duration: 110 }), withTiming(1, { duration: 150 }));
        eyes.value = withDelay(900, withSequence(blink(), withDelay(1300, blink()), withDelay(80, blink())));
        smile.value = withDelay(1400, withTiming(1, { duration: 300 }));
        const tilt = (deg: number) => withTiming(deg, { duration: 190 });
        wiggle.value = withDelay(800, withSequence(tilt(14), tilt(-11), tilt(8), tilt(-5), tilt(0)));
        rise.value = withDelay(1500, withSpring(0, { duration: 600, dampingRatio: 0.85 }));
        name.value = withDelay(1500, withTiming(1, fade(450)));
      }
      screen.value = withDelay(
        reduceMotion ? 800 : 3400,
        withTiming(0, fade(reduceMotion ? 250 : 400), () => {
          scheduleOnRN(onDone);
        }),
        ReduceMotion.Never,
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, logoReady, reduceMotion, onDone, screen, theme, scale, appear, name, rise, eyes, smile, wiggle]);

  const screenStyle = useAnimatedStyle(() => ({ opacity: screen.value }));
  const themeStyle = useAnimatedStyle(() => ({ opacity: theme.value }));
  const logoStyle = useAnimatedStyle(() => ({ opacity: appear.value, transform: [{ scale: scale.value }] }));
  const nameStyle = useAnimatedStyle(() => ({ opacity: name.value, transform: [{ translateY: rise.value }] }));

  return (
    <Animated.View testID="launch-splash" accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: NATIVE_BACKGROUND }, screenStyle]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: palette.sand }, themeStyle]} />
      <View style={styles.center}>
        <Animated.View onLayout={() => setLogoReady(true)} style={logoStyle}>
          <LaunchBiti size={LOGO} eyes={eyes} smile={smile} wiggle={wiggle} />
        </Animated.View>
      </View>
      <Animated.View style={[styles.footer, { bottom: insets.bottom + 32 }, nameStyle]}>
        <Animated.Text testID="launch-name" maxFontSizeMultiplier={1.4} style={[styles.name, { color: palette.ink }]}>
          {t(lang, "brand.name")}
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
  footer: { position: "absolute", left: 24, right: 24, alignItems: "center" },
  name: { fontSize: 34, fontWeight: "800", textAlign: "center" },
});
