import { GlassView } from "expo-glass-effect";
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
import { glassBackend, GlassSurface } from "@/lib/glass";
import { t, type UiLang } from "@/lib/i18n";
import { usePalette, useScheme } from "@/lib/theme";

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
 * App frame. Phone: compact header + bottom tab bar. Wide (unfolded iPhone Duo, iPad): glass header and a
 * floating glass rail on the trailing edge, content centred.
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
  const { user, ready, lang } = useAuth();
  const { reduceMotion } = useA11y();
  const scrollRef = useRef<ShellScrollView>(null);
  const [offline, setOffline] = useState(false);
  const [due, setDue] = useState(0);
  /** Tab under a dragging finger: it takes the accent colour while the lens passes over it. */
  const [hovered, setHovered] = useState<number | null>(null);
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
  const maxWidth = wideContent ? 1100 : 760;
  const bottomPad = focused || wide ? 32 + bottomInset : bottomInset + 96;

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
          if (focused || wide) return;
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

  if (wide) {
    // Unfolded iPhone Duo, iPad, wide web: the system-app layout from iOS 26. A glass header on top and a
    // floating vertical glass rail on the trailing edge, so content keeps the full width of the screen.
    return (
      <View style={{ flex: 1, backgroundColor: palette.sand, paddingTop: topInset }}>
        <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 6, paddingEnd: RAIL_GUTTER }}>
          <GlassSurface testID="app-header" style={{ borderRadius: 26 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 8, minHeight: 56 }}>
              {brand}
              {stats}
            </View>
          </GlassSurface>
        </View>
        <StorageBanner lang={lang} />
        <View style={{ flex: 1, paddingEnd: RAIL_GUTTER }}>{content}</View>
        <View pointerEvents="box-none" style={{ position: "absolute", top: topInset, bottom: bottomInset, end: 14, justifyContent: "center" }}>
          <SideRail current={current} due={due} lang={lang} reduceMotion={reduceMotion} go={go} />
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
          <TabDrop
            index={current ? TABS.findIndex((tab) => tab.key === current) : -1}
            count={TABS.length}
            reduceMotion={reduceMotion}
            lens={TABS.map((tab) => (
              <LensCopy key={tab.key} tab={tab.key} label={t(lang, tab.label)} />
            ))}
            onPreview={setHovered}
            onCommit={(next) => {
              const tab = TABS[next];
              if (tab) go(tab.href);
            }}
          >
            {TABS.map((tab) => {
              const active = hovered !== null ? TABS[hovered]?.key === tab.key : current === tab.key;
              const color = active ? palette.indigo : palette.inkSoft;
              return (
                <Pressable
                  key={tab.key}
                  testID={`tab-${tab.key}`}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={t(lang, tab.label)}
                  onPress={() => go(tab.href)}
                  style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48, gap: 2 }}
                >
                  <View>
                    <NavIcon name={tab.key} color={color} />
                    {tab.key === "practice" && due ? (
                      <View style={{ position: "absolute", top: -4, right: -12 }}>
                        <Badge n={due} />
                      </View>
                    ) : null}
                  </View>
                  <Text allowFontScaling maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ fontSize: 11, lineHeight: 14, color, fontWeight: active ? "700" : "500" }}>
                    {t(lang, tab.label)}
                  </Text>
                </Pressable>
              );
            })}
          </TabDrop>
        </GlassSurface>
      </Animated.View>
    </View>
  );
}

const RAIL_ITEM = 52;
const RAIL_GUTTER = RAIL_ITEM + 40;

/** Floating glass rail for wide screens: icons only, a spring-driven drop marks the current tab. */
function SideRail({ current, due, lang, reduceMotion, go }: { current: NavKey | null; due: number; lang: UiLang; reduceMotion: boolean; go: (href: string) => void }) {
  const palette = usePalette();
  const index = current ? TABS.findIndex((tab) => tab.key === current) : -1;
  const y = useRef(new Animated.Value(Math.max(0, index) * RAIL_ITEM)).current;
  const stretch = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (index < 0) return;
    const toValue = index * RAIL_ITEM;
    if (reduceMotion) {
      y.setValue(toValue);
      return;
    }
    stretch.setValue(1.18);
    Animated.parallel([
      Animated.spring(y, { toValue, useNativeDriver: true, damping: 16, stiffness: 200, mass: 0.7 }),
      Animated.spring(stretch, { toValue: 1, useNativeDriver: true, damping: 10, stiffness: 160 }),
    ]).start();
  }, [index, reduceMotion, stretch, y]);

  return (
    <GlassSurface testID="side-nav" clip={false} style={{ borderRadius: RAIL_ITEM / 2 + 6 }}>
      <View accessibilityRole="tablist" style={{ padding: 6 }}>
        {index >= 0 ? (
          <Animated.View
            pointerEvents="none"
            style={{ position: "absolute", top: 6, start: 6, width: RAIL_ITEM, height: RAIL_ITEM, borderRadius: RAIL_ITEM / 2, overflow: "hidden", transform: [{ translateY: y }, { scaleY: stretch }] }}
          >
            <RailDrop />
          </Animated.View>
        ) : null}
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
              style={{ width: RAIL_ITEM, height: RAIL_ITEM, alignItems: "center", justifyContent: "center" }}
            >
              <NavIcon name={tab.key} color={active ? palette.indigo : palette.inkSoft} />
              {tab.key === "practice" && due ? (
                <View style={{ position: "absolute", top: 2, end: 0 }}>
                  <Badge n={due} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </GlassSurface>
  );
}

function RailDrop() {
  const palette = usePalette();
  const scheme = useScheme();
  const { reduceTransparency, increaseContrast } = useA11y();
  if (!reduceTransparency && !increaseContrast && glassBackend() === "liquid") {
    return <GlassView style={{ flex: 1 }} glassEffectStyle="clear" isInteractive colorScheme={scheme} />;
  }
  return <View style={{ flex: 1, backgroundColor: palette.sandDeep, borderWidth: 1.5, borderColor: palette.indigo, borderRadius: RAIL_ITEM / 2 }} />;
}

/** One cell of the accent copy shown inside the lifted lens; same box as the tab it covers. */
function LensCopy({ tab, label }: { tab: NavKey; label: string }) {
  const palette = usePalette();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48, gap: 2 }}>
      <NavIcon name={tab} color={palette.indigo} />
      <Text allowFontScaling maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ fontSize: 11, lineHeight: 14, color: palette.indigo, fontWeight: "700" }}>
        {label}
      </Text>
    </View>
  );
}

function Badge({ n }: { n: number }) {
  const palette = usePalette();
  return (
    <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: palette.olive }}>
      <Text style={{ fontSize: 11, fontWeight: "700", color: palette.paper }}>{n > 99 ? "99+" : n}</Text>
    </View>
  );
}
