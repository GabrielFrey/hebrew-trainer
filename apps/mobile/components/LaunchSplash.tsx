import * as SplashScreen from "expo-splash-screen";
import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { LaunchBiti } from "@/components/LaunchBiti";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { whenFirstScreen } from "@/lib/launch";
import { themeCached, usePrefsLoaded } from "@/lib/prefs";
import { usePalette } from "@/lib/theme";

const LOGO = 235;
const START_SCALE = 0.85;
/** The splash stays this long even when the app is ready sooner, so Biti's greeting plays to the end. */
const MIN_MS = 1500;
/** And no longer than this, whatever the first screen does. */
const MAX_MS = 3400;

/** Once per JS runtime: a cold start. Coming back from the background does not replay it. */
let played = Platform.OS === "web";

if (Platform.OS !== "web") {
  void SplashScreen.preventAutoHideAsync().catch(() => undefined);
  // Never leave the learner on the native splash if something above this screen fails.
  setTimeout(() => SplashScreen.hide(), 4000);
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
  const prefsLoaded = usePrefsLoaded();
  const [logoReady, setLogoReady] = useState(false);
  const [greetedAt, setGreetedAt] = useState<number | null>(null);
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  const screen = useSharedValue(1);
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
    // Prefs (or the synchronous theme cache) must win before the splash hides. A system-coloured
    // base with the app colour fading in on top flashes the wrong sand for the first frames.
    // The saved session is not waited for here: reading it can take seconds on a busy phone, and Biti greets meanwhile.
    if (!logoReady || reduceMotion === null || !(prefsLoaded || themeCached)) return;
    // Wait one frame so the overlay is on screen before the native splash goes.
    const frame = requestAnimationFrame(() => {
      played = true;
      SplashScreen.hide();
      // Fades are the reduced-motion version itself, so Reanimated must not skip them.
      const fade = (duration: number) => ({ duration, reduceMotion: ReduceMotion.Never });
      if (reduceMotion) {
        scale.value = 1;
        rise.value = 0;
        appear.value = withTiming(1, fade(250));
        name.value = withTiming(1, fade(250));
      } else {
        // Biti appears and grows, waves the antenna, blinks and grins; then the name slides up.
        appear.value = withTiming(1, fade(250));
        scale.value = withSpring(1, { duration: 600, dampingRatio: 0.65 });
        const blink = () => withSequence(withTiming(0, { duration: 90 }), withTiming(1, { duration: 120 }));
        eyes.value = withDelay(450, withSequence(blink(), withDelay(500, blink())));
        smile.value = withDelay(500, withTiming(1, { duration: 250 }));
        const tilt = (deg: number) => withTiming(deg, { duration: 130 });
        wiggle.value = withDelay(400, withSequence(tilt(14), tilt(-11), tilt(8), tilt(-5), tilt(0)));
        rise.value = withDelay(500, withSpring(0, { duration: 500, dampingRatio: 0.85 }));
        name.value = withDelay(500, withTiming(1, fade(350)));
      }
      setGreetedAt(Date.now());
    });
    return () => cancelAnimationFrame(frame);
  }, [logoReady, reduceMotion, prefsLoaded, scale, appear, name, rise, eyes, smile, wiggle]);

  // Leaves once the greeting has played and there is something under it. The limit counts from the moment the
  // session is known, so a slow start shows Biti and not an empty page.
  useEffect(() => {
    if (greetedAt === null || !ready) return;
    const fade = (duration: number) => ({ duration, reduceMotion: ReduceMotion.Never });
    const leave = () => {
      screen.value = withTiming(0, fade(reduceMotion ? 250 : 300), () => {
        scheduleOnRN(onDone);
      });
    };
    const min = reduceMotion ? 800 : MIN_MS;
    let cancelReady: (() => void) | undefined;
    const least = setTimeout(() => {
      cancelReady = whenFirstScreen(leave, MAX_MS - min);
    }, Math.max(0, min - (Date.now() - greetedAt)));
    return () => {
      clearTimeout(least);
      cancelReady?.();
    };
  }, [greetedAt, ready, reduceMotion, onDone, screen]);

  const screenStyle = useAnimatedStyle(() => ({ opacity: screen.value }));
  const logoStyle = useAnimatedStyle(() => ({ opacity: appear.value, transform: [{ scale: scale.value }] }));
  const nameStyle = useAnimatedStyle(() => ({ opacity: name.value, transform: [{ translateY: rise.value }] }));

  return (
    <Animated.View testID="launch-splash" accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: palette.sand }, screenStyle]}>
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
