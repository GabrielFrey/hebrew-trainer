import { color } from "@biti/design-tokens";
import * as SplashScreen from "expo-splash-screen";
import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, Appearance, Platform, StyleSheet, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { LaunchBiti } from "@/components/LaunchBiti";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

/** `imageWidth` of expo-splash-screen in app.json: the logo's size on the static native splash. */
const NATIVE_LOGO = 200;
const START_SCALE = 0.85;
/** The logo ends at full size and starts at 0.85 of it, which is exactly the native size: no jump. */
const LOGO = NATIVE_LOGO / START_SCALE;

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
 * Animated continuation of the native splash. The app mounts and initialises underneath, so this
 * only covers it for a moment and never holds it back.
 */
export function LaunchSplash() {
  const [visible, setVisible] = useState(!played);
  const hide = useCallback(() => setVisible(false), []);
  return visible ? <Overlay onDone={hide} /> : null;
}

function Overlay({ onDone }: { onDone: () => void }) {
  const { ready, lang } = useAuth();
  const palette = usePalette();
  const [logoReady, setLogoReady] = useState(false);
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  const screen = useSharedValue(1);
  const theme = useSharedValue(0);
  const scale = useSharedValue(START_SCALE);
  const slogan = useSharedValue(0);
  const rise = useSharedValue(32);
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
    // Wait one frame so the copy of the logo is on screen before the native one goes.
    const frame = requestAnimationFrame(() => {
      played = true;
      void SplashScreen.hideAsync().catch(() => undefined);
      // Fades are the reduced-motion version itself, so Reanimated must not skip them.
      const fade = (duration: number) => ({ duration, reduceMotion: ReduceMotion.Never });
      theme.value = withTiming(1, fade(200));
      if (reduceMotion) {
        rise.value = 0;
        slogan.value = withTiming(1, fade(250));
      } else {
        // Biti first: grows, blinks, grins and waves the antenna. Then the slogan.
        scale.value = withSpring(1, { duration: 450, dampingRatio: 0.7 });
        const blink = () => withSequence(withTiming(0, { duration: 80 }), withTiming(1, { duration: 110 }));
        eyes.value = withDelay(400, withSequence(blink(), withDelay(560, blink())));
        smile.value = withDelay(620, withTiming(1, { duration: 180 }));
        const tilt = (deg: number) => withTiming(deg, { duration: 130 });
        wiggle.value = withDelay(500, withSequence(tilt(14), tilt(-11), tilt(7), tilt(-4), tilt(0)));
        rise.value = withDelay(700, withSpring(0, { duration: 400, dampingRatio: 0.85 }));
        slogan.value = withDelay(700, withTiming(1, fade(300)));
      }
      screen.value = withDelay(
        reduceMotion ? 700 : 1600,
        withTiming(0, fade(reduceMotion ? 250 : 300), () => {
          scheduleOnRN(onDone);
        }),
        ReduceMotion.Never,
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, logoReady, reduceMotion, onDone, screen, theme, scale, slogan, rise, eyes, smile, wiggle]);

  const screenStyle = useAnimatedStyle(() => ({ opacity: screen.value }));
  const themeStyle = useAnimatedStyle(() => ({ opacity: theme.value }));
  const logoStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const sloganStyle = useAnimatedStyle(() => ({ opacity: slogan.value, transform: [{ translateY: rise.value }] }));

  return (
    <Animated.View testID="launch-splash" accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: NATIVE_BACKGROUND }, screenStyle]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: palette.sand }, themeStyle]} />
      <View style={styles.center}>
        <Animated.View onLayout={() => setLogoReady(true)} style={logoStyle}>
          <LaunchBiti size={LOGO} eyes={eyes} smile={smile} wiggle={wiggle} />
        </Animated.View>
      </View>
      <Animated.View style={[styles.slogan, sloganStyle]}>
        <Animated.Text
          testID="launch-slogan"
          maxFontSizeMultiplier={1.4}
          style={[styles.sloganText, { color: palette.inkSoft }, lang === "he" ? styles.hebrew : null]}
        >
          {t(lang, "brand.slogan")}
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
  slogan: { position: "absolute", top: "50%", marginTop: LOGO / 2 + 8, left: 24, right: 24, alignItems: "center" },
  sloganText: { fontSize: 22, fontWeight: "600", textAlign: "center" },
  hebrew: { fontFamily: "NotoSansHebrew_700Bold", fontWeight: "normal", writingDirection: "rtl" },
});
