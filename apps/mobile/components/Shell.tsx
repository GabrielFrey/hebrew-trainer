import { usePathname, useRouter } from "expo-router";
import { createContext, type ComponentRef, type ReactNode, type RefObject, useContext, useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { BitiMascot } from "@/components/BitiMascot";
import { NavIcon, type NavKey } from "@/components/NavIcon";
import { TabDrop } from "@/components/TabDrop";
import { StorageBanner } from "@/components/StorageBanner";
import { useA11y } from "@/lib/a11y";
import { api, connectionState, remoteEnabled } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { GlassSurface } from "@/lib/glass";
import { t } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";
import { useFoldPosture } from "@/lib/use-fold";

/** Five destinations; Review lives inside Practice (and is reached from the path). */
const TABS: Array<{ key: NavKey; href: string; label: string; match: string[] }> = [
  { key: "learn", href: "/learn", label: "nav.learn", match: ["/learn"] },
  { key: "practice", href: "/practice", label: "nav.practice", match: ["/practice", "/review"] },
  { key: "alphabet", href: "/alphabet", label: "nav.alphabet", match: ["/alphabet"] },
  { key: "verbs", href: "/verbs", label: "nav.verbs", match: ["/verbs"] },
  { key: "profile", href: "/profile", label: "nav.profile", match: ["/profile", "/privacy"] },
];

/** Width from which the app uses a side navigation and two-pane layouts (iPad, wide web). */
export const WIDE = 768;

export function useWide(): boolean {
  return useWindowDimensions().width >= WIDE;
}

type ShellScrollView = ComponentRef<typeof ScrollView>;

const ShellScrollCtx = createContext<RefObject<ShellScrollView | null> | null>(null);

export function useShellScroll() {
  return useContext(ShellScrollCtx);
}

function activeTab(path: string): NavKey | null {
  for (const tab of TABS) if (tab.match.some((m) => path === m || path.startsWith(`${m}/`))) return tab.key;
  return null;
}

/**
 * App frame. Phone: compact header + bottom tab bar. Wide (iPad): side navigation, content centred.
 * `focused` (lessons): no navigation at all, the screen owns its own close button and progress.
 */
export function Shell({ children, focused = false, wideContent = false }: { children: ReactNode; focused?: boolean; wideContent?: boolean }) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const path = usePathname();
  const router = useRouter();
  const wide = useWide();
  const posture = useFoldPosture();
  const rail = posture === "landscape";
  const spread = posture === "landscape" || posture === "portrait" || posture === "book";
  const { user, ready, lang } = useAuth();
  const { reduceMotion } = useA11y();
  const scrollRef = useRef<ShellScrollView>(null);
  const [offline, setOffline] = useState(false);
  const [due, setDue] = useState(0);
  const tabShift = useRef(new Animated.Value(0)).current;
  const scrollY = useRef(0);
  const tabHidden = useRef(false);

  useEffect(() => {
    // The connection badge only matters when a server is configured; the offline 1.0 build never shows it.
    if (!remoteEnabled()) return;
    const tick = () => setOffline(connectionState() === "offline");
    tick();
    const id = setInterval(tick, 1500);
    return () => clearInterval(id);
  }, [path]);

  useEffect(() => {
    if (!user || focused) return;
    api<{ due_cards: number }>("/practice")
      .then((d) => setDue(d.due_cards || 0))
      .catch(() => undefined);
  }, [path, user, focused]);

  useEffect(() => {
    if (ready && !user) router.replace("/");
  }, [ready, user, router]);

  if (!ready || !user) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.sand, padding: 24 }}>
        <Text style={{ color: palette.inkSoft }}>{t(lang, "states.loading")}</Text>
      </View>
    );
  }

  const current = activeTab(path);
  const go = (href: string) => router.navigate(href as never);
  const maxWidth = spread ? 1280 : wideContent ? 1100 : 760;
  const bottomPad = focused || rail || (wide && posture === "compact") ? 32 + bottomInset : bottomInset + 96;

  const setTabHidden = (next: boolean) => {
    if (tabHidden.current === next) return;
    tabHidden.current = next;
    const toValue = next ? 140 : 0;
    if (reduceMotion) {
      tabShift.setValue(toValue);
      return;
    }
    Animated.spring(tabShift, { toValue, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
  };

  const content = (
    <ShellScrollCtx.Provider value={scrollRef}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: wide ? 28 : 16, paddingBottom: bottomPad, gap: 16, width: "100%", maxWidth, alignSelf: "center" }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(event) => {
          if (focused || wide || rail) return;
          const y = event.nativeEvent.contentOffset.y;
          const dy = y - scrollY.current;
          scrollY.current = y;
          if (y < 12) setTabHidden(false);
          else if (dy > 12) setTabHidden(true);
          else if (dy < -12) setTabHidden(false);
        }}
      >
        {children}
      </ScrollView>
    </ShellScrollCtx.Provider>
  );

  if (focused) {
    return (
      <View testID="focused-shell" style={{ flex: 1, backgroundColor: palette.sand, paddingTop: topInset }}>
        <StorageBanner lang={lang} />
        {content}
      </View>
    );
  }

  const stats = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      {offline ? (
        <Text testID="offline-badge" accessibilityLabel={t(lang, "states.offlineBadge")} style={{ color: palette.ink, fontSize: 13, borderWidth: 1, borderColor: palette.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
          {t(lang, "states.offlineBadge")}
        </Text>
      ) : null}
      <GlassSurface style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
        <Text testID="header-streak" accessibilityLabel={`${user.streak} ${t(lang, "progress.streak")}`} style={{ color: palette.ink, fontSize: 13, fontWeight: "700" }}>
          🔥{user.streak}
        </Text>
      </GlassSurface>
      <GlassSurface style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
        <Text testID="header-hearts" accessibilityLabel={`${user.hearts} ${t(lang, "progress.hearts")}`} style={{ color: palette.pomegranate, fontSize: 13, fontWeight: "700" }}>
          ♥{user.hearts}
        </Text>
      </GlassSurface>
    </View>
  );

  const brand = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <BitiMascot size={wide ? 48 : 36} lang={lang} />
      <View>
        <Text testID="brand-name" style={{ fontSize: wide ? 20 : 18, fontWeight: "700", color: palette.ink }}>
          {t(lang, "brand.name")}
        </Text>
      </View>
    </View>
  );

  const tabs = (vertical: boolean) => (
    <TabDrop
      axis={vertical ? "vertical" : "horizontal"}
      index={current ? TABS.findIndex((tab) => tab.key === current) : -1}
      count={TABS.length}
      reduceMotion={reduceMotion}
      lens={current ? <LensCopy tab={current} /> : null}
      onCommit={(next) => {
        const tab = TABS[next];
        if (tab) go(tab.href);
      }}
    >
      {TABS.map((tab) => {
        const active = current === tab.key;
        const color = active ? palette.indigo : palette.inkSoft;
        return (
          <Pressable
            key={tab.key}
            testID={`tab-${tab.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={t(lang, tab.label)}
            onPress={() => go(tab.href)}
            style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: vertical ? 52 : 48, gap: 2 }}
          >
            <View>
              <NavIcon name={tab.key} color={color} />
              {tab.key === "practice" && due ? (
                <View style={{ position: "absolute", top: -4, right: -12 }}>
                  <Badge n={due} />
                </View>
              ) : null}
            </View>
            {vertical ? null : (
              <Text allowFontScaling maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ fontSize: 11, lineHeight: 14, color, fontWeight: active ? "700" : "500" }}>
                {t(lang, tab.label)}
              </Text>
            )}
          </Pressable>
        );
      })}
    </TabDrop>
  );

  if (rail) {
    return (
      <View testID="duo-landscape" style={{ flex: 1, flexDirection: "row", backgroundColor: palette.sand, paddingTop: topInset }}>
        <View style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: 12, paddingTop: 4, paddingBottom: 6 }}>
            <GlassSurface testID="app-header" style={{ borderRadius: 24 }}>
              <View testID="mobile-chrome" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 8, minHeight: 52 }}>
                {brand}
                {stats}
              </View>
            </GlassSurface>
          </View>
          <StorageBanner lang={lang} />
          {content}
        </View>
        <View style={{ width: 88, paddingTop: 8, paddingBottom: Math.max(bottomInset, 12), paddingEnd: 12, justifyContent: "center" }}>
          <GlassSurface testID="tab-rail" clip={false} style={{ borderRadius: 32 }}>
            {tabs(true)}
          </GlassSurface>
        </View>
      </View>
    );
  }

  if (wide && posture === "compact") {
    return (
      <View style={{ flex: 1, flexDirection: "row", backgroundColor: palette.sand, paddingTop: topInset }}>
        <View testID="side-nav" accessibilityRole="tablist" style={{ width: 240, paddingHorizontal: 16, paddingVertical: 20, gap: 8, backgroundColor: palette.paper, borderRightWidth: 1, borderRightColor: palette.line }}>
          <View style={{ marginBottom: 18 }}>{brand}</View>
          {TABS.map((tab) => {
            const active = current === tab.key;
            return (
              <Pressable
                key={tab.key}
                testID={`nav-${tab.key}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(lang, tab.label)}
                onPress={() => go(tab.href)}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: active ? palette.sandDeep : "transparent" }}
              >
                <NavIcon name={tab.key} color={active ? palette.indigo : palette.inkSoft} />
                <Text allowFontScaling maxFontSizeMultiplier={1.4} style={{ fontSize: 16, fontWeight: active ? "700" : "500", color: active ? palette.indigo : palette.ink, flex: 1 }}>{t(lang, tab.label)}</Text>
                {tab.key === "practice" && due ? <Badge n={due} /> : null}
              </Pressable>
            );
          })}
          <View style={{ flex: 1 }} />
          {stats}
        </View>
        <View style={{ flex: 1 }}>
          <StorageBanner lang={lang} />
          {content}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.sand, paddingTop: topInset }}>
      <View style={{ paddingHorizontal: 12, paddingTop: 4, paddingBottom: 6 }}>
        <GlassSurface testID="app-header" style={{ borderRadius: 24 }}>
          <View testID="mobile-chrome" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 8, minHeight: 52 }}>
            {brand}
            {stats}
          </View>
        </GlassSurface>
      </View>
      <StorageBanner lang={lang} />
      {content}
      <Animated.View pointerEvents="box-none" style={{ position: "absolute", left: 12, right: 12, bottom: Math.max(bottomInset, 8), transform: [{ translateY: tabShift }] }}>
        <GlassSurface testID="tab-bar" clip={false} style={{ borderRadius: 28 }}>
          {tabs(false)}
        </GlassSurface>
      </Animated.View>
    </View>
  );
}

function LensCopy({ tab }: { tab: NavKey }) {
  const palette = usePalette();
  return <NavIcon name={tab} color={palette.indigo} />;
}

function Badge({ n }: { n: number }) {
  const palette = usePalette();
  return (
    <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: palette.olive }}>
      <Text style={{ fontSize: 11, fontWeight: "700", color: palette.paper }}>{n > 99 ? "99+" : n}</Text>
    </View>
  );
}
