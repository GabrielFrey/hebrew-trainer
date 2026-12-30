import { useIsFocused, usePathname, useRoute, useRouter } from "expo-router";
import { createContext, type ComponentRef, type ReactElement, memo, type ReactNode, type RefObject, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, FlatList, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { AmbientBackground } from "@/components/AmbientBackground";
import { AnimatedBiti } from "@/components/AnimatedBiti";
import { NavIcon, type NavKey } from "@/components/NavIcon";
import { TabDrop } from "@/components/TabDrop";
import { useSimpleDrop } from "@/lib/fps-store";
import { StorageBanner } from "@/components/StorageBanner";
import { Pill } from "@/components/ui";
import { useA11y } from "@/lib/a11y";
import { connectionState, remoteEnabled } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { GlassSurface } from "@/lib/glass";
import { t, type UiLang } from "@/lib/i18n";
import { LENS_SCALE, TAB_BAR_INSET, TAB_TOUCH_MIN, DROP_LENS_LABEL, tabPressSuppressed } from "@/lib/tab-drop";
import { usePalette } from "@/lib/theme";
import { goTab, markTabTap, markTabVisible, TAB_SCREENS } from "@/lib/tab-switch";
import { useFoldPosture } from "@/lib/use-fold";
import { useFromLeft, useSideInsets } from "@/lib/from-left";
import { sideTabs } from "@/lib/fold-posture";

/** Six destinations; Review lives inside Practice (and is reached from the path). Profile is the last, on the right. */
const TABS: Array<{ key: NavKey; href: string; label: string; match: string[] }> = [
  { key: "learn", href: "/learn", label: "nav.learn", match: ["/learn"] },
  { key: "practice", href: "/practice", label: "nav.practice", match: ["/practice", "/review", "/speak"] },
  { key: "alphabet", href: "/alphabet", label: "nav.alphabet", match: ["/alphabet"] },
  { key: "verbs", href: "/verbs", label: "nav.verbs", match: ["/verbs"] },
  { key: "leagues", href: "/leagues", label: "nav.league", match: ["/leagues"] },
  { key: "profile", href: "/profile", label: "nav.profile", match: ["/profile", "/privacy", "/terms", "/biti"] },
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

/** A mark at the very top of the scrolled content: distances from it do not depend on the scroll position. */
const ShellContentTopCtx = createContext<RefObject<ComponentRef<typeof View> | null> | null>(null);

export function useShellContentTop() {
  return useContext(ShellContentTopCtx);
}

type FooterSetter = (node: ReactNode | null) => void;
const ShellFooterCtx = createContext<FooterSetter | null>(null);

/**
 * Pins content to the bottom of a focused (lesson) shell, above the safe area.
 * The setter is stable, so a screen can call it from an effect without a render loop.
 */
export function useShellFooter(node: ReactNode | null): boolean {
  const set = useContext(ShellFooterCtx);
  useEffect(() => {
    set?.(node);
  });
  useEffect(() => () => set?.(null), [set]);
  return set != null;
}

function activeTab(path: string): NavKey | null {
  for (const tab of TABS) if (tab.match.some((m) => path === m || path.startsWith(`${m}/`))) return tab.key;
  return null;
}

/**
 * App frame. Phone: compact header + bottom tab bar. Wide (iPad): side navigation, content centred.
 * `focused` (lessons): no navigation at all, the screen owns its own close button and progress.
 */
/** A long list the shell scrolls itself, so only the rows near the screen are mounted (Verbs: 167 cards). */
export type ShellList = {
  data: readonly unknown[];
  keyExtractor: (item: never) => string;
  renderItem: (item: never) => ReactElement;
  header: ReactNode;
  /** Anything the rows depend on besides `data`, so an opened row re-renders. */
  extra?: unknown;
  gap?: number;
  /** Rendered after the last row. */
  footer?: ReactNode;
};

type ScrollEvent = { nativeEvent: { contentOffset: { y: number }; layoutMeasurement?: { height: number } } };
type ScrollEvents = { onScroll: (event: ScrollEvent) => void; onScrollBeginDrag: () => void; onScrollEndDrag: () => void };
const NO_SCROLL_EVENTS: ScrollEvents = { onScroll: () => undefined, onScrollBeginDrag: () => undefined, onScrollEndDrag: () => undefined };

/**
 * The scroller and everything in it. Memoised on what it draws, so the frame around it can re-render on a tab switch
 * (new path, new focus) without rebuilding the rows of the list.
 */
const ShellContent = memo(function ShellContent({
  children,
  list,
  scrollRef,
  contentTop,
  handlers,
  bleedLeft,
  bleedRight,
  pad,
  bottomPad,
  maxWidth,
}: {
  children?: ReactNode;
  list?: ShellList;
  scrollRef: RefObject<ShellScrollView | null>;
  contentTop: RefObject<ComponentRef<typeof View> | null>;
  handlers: ScrollEvents;
  bleedLeft: number;
  bleedRight: number;
  pad: number;
  bottomPad: number;
  maxWidth: number;
}) {
  const gap = list?.gap ?? 10;
  // A component made inside the render would be a new type each time, and every separator would mount again.
  const Separator = useCallback(() => <View style={{ height: gap }} />, [gap]);
  const scrollStyle = { flex: 1, marginLeft: -bleedLeft, marginRight: -bleedRight };
  const contentStyle = { paddingTop: pad, paddingLeft: pad + bleedLeft, paddingRight: pad + bleedRight, paddingBottom: bottomPad, gap: 16, width: "100%" as const, maxWidth, alignSelf: "center" as const };
  return (
    <ShellScrollCtx.Provider value={scrollRef}>
      {list ? (
        <FlatList
          data={list.data as unknown[]}
          extraData={list.extra}
          keyExtractor={list.keyExtractor as (item: unknown) => string}
          renderItem={({ item }) => (list.renderItem as (item: unknown) => ReactElement)(item)}
          ListHeaderComponent={<View style={{ gap: 10, marginBottom: gap }}>{list.header}</View>}
          ListFooterComponent={list.footer ? <View style={{ marginTop: 16, gap: 12 }}>{list.footer}</View> : undefined}
          ItemSeparatorComponent={Separator}
          style={scrollStyle}
          contentContainerStyle={{ ...contentStyle, gap: 0 }}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          {...handlers}
          initialNumToRender={6}
          maxToRenderPerBatch={4}
          updateCellsBatchingPeriod={30}
          windowSize={7}
        />
      ) : (
        <ScrollView ref={scrollRef} style={scrollStyle} contentContainerStyle={contentStyle} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} {...handlers}>
          <View ref={contentTop} collapsable={false} pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, width: 1, height: 1 }} />
          <ShellContentTopCtx.Provider value={contentTop}>{children}</ShellContentTopCtx.Provider>
        </ScrollView>
      )}
    </ShellScrollCtx.Provider>
  );
});

/**
 * Inside the tabs navigator a switch jumps to the kept screen. From a stack screen over the tabs
 * (review, privacy, Biti) it pops back to the one tabs navigator instead of stacking a second.
 */
function goFrom(ownRoute: string, router: ReturnType<typeof useRouter>, href: string): void {
  if (TAB_SCREENS.has(ownRoute)) router.navigate(href as never);
  else goTab(href);
}

/** The tab bar's buttons and drop, memoised: returning to a tab shows the bar it already has. */
const ShellTabs = memo(function ShellTabs({ vertical, routeIndex, ownRoute, measureKey, lang, reduceMotion }: { vertical: boolean; routeIndex: number; ownRoute: string; measureKey: string; lang: UiLang; reduceMotion: boolean }) {
  const palette = usePalette();
  const router = useRouter();
  const selectRef = useRef<(index: number) => void>(() => {});
  const routeRef = useRef(-1);
  routeRef.current = routeIndex;
  /**
   * The route changes in this turn. The pill glides on the UI thread and survives the remount
   * on the shared edges. A drag owns the press, so the tab under the finger's start does not also fire.
   */
  const pressTab = (i: number) => {
    if (tabPressSuppressed()) return;
    const tab = TABS[i];
    if (tab && routeRef.current !== i) {
      selectRef.current(i);
    }
  };
  const tabGlyph = (i: number, active: boolean) => {
    const tab = TABS[i];
    // The loupe copy is drawn at LENS_SCALE times the size instead of being transform-scaled,
    // so its text and icon are re-rasterised sharp at the larger size.
    const k = active ? LENS_SCALE : 1;
    const color = active ? palette.indigo : palette.inkSoft;
    return (
      <>
        <View>
          <NavIcon name={tab.key} color={color} size={24 * k} />
        </View>
        {vertical ? null : (
          <Text
            allowFontScaling
            maxFontSizeMultiplier={1.3}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={active ? 0.6 : 0.8}
            style={{
              fontSize: 11 * k,
              lineHeight: 14 * k,
              color,
              fontWeight: active ? "700" : "500",
              textAlign: "center",
              width: active ? `${Math.round(DROP_LENS_LABEL * 100)}%` : "100%",
            }}
          >
            {t(lang, tab.label)}
          </Text>
        )}
      </>
    );
  };

  return (
    <TabDrop
      // Folding or unfolding resizes the bar in steps and the drop can stop between tabs: measure it from scratch.
      key={measureKey}
      axis={vertical ? "vertical" : "horizontal"}
      index={routeIndex}
      own={TAB_SCREENS.has(ownRoute) ? TABS.findIndex((tab) => tab.key === ownRoute) : routeIndex}
      count={TABS.length}
      reduceMotion={reduceMotion}
      selectRef={selectRef}
      faces={TABS.map((tab, i) => (
        <View key={tab.key} style={{ width: "100%", alignItems: "center", justifyContent: "center", gap: 2 * LENS_SCALE }}>
          {tabGlyph(i, true)}
        </View>
      ))}
      onCommit={(next) => {
        const tab = TABS[next];
        if (!tab) return;
        // Taps and drag releases both land here, so the meter counts every switch.
        if (routeRef.current !== next) markTabTap(tab.href);
        goFrom(ownRoute, router, tab.href);
      }}
    >
      {TABS.map((tab, i) => (
        <Pressable
          key={tab.key}
          testID={`tab-${tab.key}`}
          accessibilityRole="tab"
          accessibilityState={{ selected: routeIndex === i }}
          accessibilityLabel={t(lang, tab.label)}
          onPress={() => pressTab(i)}
          style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: TAB_TOUCH_MIN, gap: 2 }}
        >
          {tabGlyph(i, false)}
        </Pressable>
      ))}
    </TabDrop>
  );
});

export function Shell({
  children,
  focused = false,
  wideContent = false,
  list,
  onScrollY,
  overlay,
header,
  }: {
  children?: ReactNode;
  focused?: boolean;
  wideContent?: boolean;
  list?: ShellList;
  /** Scroll offset and visible height of the content, for a screen that pins a row (League). */
  onScrollY?: (y: number, height: number) => void;
  /** Floats over the content, just above the tab bar (League: your own row when it is off screen). */
  overlay?: ReactNode;
  /** Stays above the scrolling content (the league title and ribbon). */
  header?: ReactNode;
}) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  // Live values only: a foldable moves its side cutout when the posture changes.
  const sides = { paddingLeft: side.left, paddingRight: side.right };
  const fromLeft = useFromLeft();
  const path = usePathname();
  const screenFocused = useIsFocused();
  // The pathname is global: the screen being left still sees the new path for a moment while it is focused.
  // Only the screen that owns the route reports the switch as done.
  const ownRoute = useRoute().name;
  const raisedBar = useSimpleDrop() >= 3;
  const routeKey = activeTab(path);
  const routeIndex = routeKey ? TABS.findIndex((tab) => tab.key === routeKey) : -1;
  const router = useRouter();
  const wide = useWide();
  const posture = useFoldPosture();
  const rail = posture === "landscape";
  const spread = posture === "landscape" || posture === "portrait" || posture === "book";
  const { width, height } = useWindowDimensions();
  // Duo, folded or open: the bar stands in the column on the right instead of floating at the bottom.
  const sideBar = !rail && sideTabs(insets.left, insets.right);
  const { user, ready, lang } = useAuth();
  const { reduceMotion } = useA11y();
  const scrollRef = useRef<ShellScrollView>(null);
  const contentTop = useRef<ComponentRef<typeof View>>(null);
  const [offline, setOffline] = useState(false);
  const tabShift = useRef(new Animated.Value(0)).current;
  const scrollY = useRef(0);
  const tabHidden = useRef(false);
  const fingerScrolling = useRef(false);
  const frozen = useRef<ReactElement | null>(null);
  // The scroller is memoised, so it gets handlers that never change and always run the latest ones.
  const scrollEvents = useRef<ScrollEvents>(NO_SCROLL_EVENTS);
  const scrollHandlers = useRef<ScrollEvents>({
    onScroll: (event) => scrollEvents.current.onScroll(event),
    onScrollBeginDrag: () => scrollEvents.current.onScrollBeginDrag(),
    onScrollEndDrag: () => scrollEvents.current.onScrollEndDrag(),
  }).current;
  const [footer, setFooterState] = useState<ReactNode | null>(null);
  // A bar hidden by scrolling comes back when the phone changes between the side and the bottom bar.
  useEffect(() => {
    tabHidden.current = false;
    tabShift.setValue(0);
  }, [sideBar, tabShift]);
  const setFooter = useCallback<FooterSetter>((node) => setFooterState((prev) => (prev === node ? prev : node)), []);

  useEffect(() => {
    // Hidden preloaded tabs don't poll. The badge only matters when a server is configured.
    if (!remoteEnabled()) return;
    if (!screenFocused) return;
    const tick = () => setOffline(connectionState() === "offline");
    tick();
    const id = setInterval(tick, 1500);
    return () => clearInterval(id);
  }, [path, screenFocused]);

  useEffect(() => {
    if (screenFocused && routeKey && ownRoute === routeKey) markTabVisible(routeKey);
  }, [screenFocused, routeKey, ownRoute]);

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

  // A tab screen that is not on top keeps the element it last rendered. React skips an identical element,
  // so the five hidden shells do not rebuild their header, mascot and tab bar on every tab change.
  // The screen being left sees the new path while it is still focused: it keeps its element from that moment on.
  const leaving = TAB_SCREENS.has(ownRoute) && routeKey !== null && routeKey !== ownRoute;
  if (!focused && (!screenFocused || leaving) && frozen.current) return frozen.current;
  const keep = (tree: ReactElement) => {
    if (!focused) frozen.current = tree;
    return tree;
  };
  const current = activeTab(path);
  const go = (href: string) => goFrom(ownRoute, router, href);
  const maxWidth = spread ? 1280 : wideContent ? 1100 : 760;
  // The phone bar floats over the scroller, including a wide Duo or Fold in portrait, book,
  // or tabletop. The landscape rail and the wide compact side nav do not.
  const floatingBar = !focused && !rail && !sideBar && !(wide && posture === "compact");
  const bottomPad = floatingBar ? Math.max(bottomInset, 8) + TAB_TOUCH_MIN + 96 : 32 + bottomInset;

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

  scrollEvents.current = {
    onScrollBeginDrag: () => {
      fingerScrolling.current = true;
    },
    // Only while the finger is down: iOS reports an animated scrollTo as momentum too.
    onScrollEndDrag: () => {
      fingerScrolling.current = false;
    },
    onScroll: (event: ScrollEvent) => {
    onScrollY?.(event.nativeEvent.contentOffset.y, event.nativeEvent.layoutMeasurement?.height ?? 0);
    if (focused || wide || rail || sideBar) return;
    const y = event.nativeEvent.contentOffset.y;
    const dy = y - scrollY.current;
    scrollY.current = y;
    if (y < 12) setTabHidden(false);
    // Only the finger hides the bar. A programmatic scroll (Learn centring the current lesson) leaves it up.
    else if (!fingerScrolling.current) return;
    else if (dy > 12) setTabHidden(true);
    else if (dy < -12) setTabHidden(false);
    },
  };
  // The scroller reaches the screen edges and insets its content instead, so card shadows are not cut at the cutout.
  // Not beside the rail or the side nav: there it would run under them.
  const bleed = !rail && !(wide && posture === "compact" && !sideBar);
  const pad = wide ? 28 : 16;
  const content = (
    <ShellContent
      list={list}
      scrollRef={scrollRef}
      contentTop={contentTop}
      handlers={scrollHandlers}
      bleedLeft={bleed ? side.left : 0}
      bleedRight={bleed ? side.right : 0}
      pad={pad}
      bottomPad={bottomPad}
      maxWidth={maxWidth}
    >
      {children}
    </ShellContent>
  );

  if (focused) {
    return (
      <ShellFooterCtx.Provider value={setFooter}>
        <View testID="focused-shell" style={{ flex: 1, backgroundColor: palette.sand, paddingTop: topInset, ...sides }}>
          <AmbientBackground />
          <StorageBanner lang={lang} />
          {content}
          {footer ? (
            <View testID="shell-footer" style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(bottomInset, 12), width: "100%", maxWidth, alignSelf: "center" }}>
              {footer}
            </View>
          ) : null}
        </View>
      </ShellFooterCtx.Provider>
    );
  }

  const stats = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      {offline ? (
        <Text testID="offline-badge" accessibilityLabel={t(lang, "states.offlineBadge")} style={{ color: palette.ink, fontSize: 13, borderWidth: 1, borderColor: palette.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
          {t(lang, "states.offlineBadge")}
        </Text>
      ) : null}
      <Pill testID="header-streak" icon="🔥" value={user.streak} color={palette.gold} accessibilityLabel={`${user.streak} ${t(lang, "progress.streak")}`} />
      <Pill testID="header-hearts" icon="♥" value={user.hearts} color={palette.pomegranate} accessibilityLabel={`${user.hearts} ${t(lang, "progress.hearts")}`} />
    </View>
  );

  const brand = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      {/* The Biti picture opens the profile (a modal over every tab). */}
      <Pressable testID="header-biti" accessibilityRole="button" accessibilityLabel={t(lang, "social.me.openProfile")} hitSlop={6} onPress={() => router.push("/me" as never)}>
        <AnimatedBiti size={wide ? 48 : 36} lang={lang} state="idle" grounded={false} />
      </Pressable>
      <View>
        <Text testID="brand-name" style={{ fontSize: wide ? 20 : 18, fontWeight: "700", color: palette.ink }}>
          {t(lang, "brand.name")}
        </Text>
      </View>
    </View>
  );

  const tabs = (vertical: boolean) => (
    <ShellTabs vertical={vertical} routeIndex={routeIndex} ownRoute={ownRoute} measureKey={`${width}x${height}:${insets.left}:${insets.right}`} lang={lang} reduceMotion={reduceMotion} />
  );

  if (rail) {
    return keep(
      <View testID="duo-landscape" style={{ flex: 1, flexDirection: "row", backgroundColor: palette.sand, paddingTop: topInset, ...sides }}>
        <AmbientBackground />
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
          {header}
          {content}
          {overlay ? <View pointerEvents="box-none" style={{ position: "absolute", left: 16 + side.left, right: 16 + side.right, bottom: Math.max(bottomInset, 12) }}>{overlay}</View> : null}
        </View>
        <View style={{ width: 88, paddingTop: 8, paddingBottom: Math.max(bottomInset, 12), paddingEnd: 12, justifyContent: "center" }}>
          <GlassSurface testID="tab-rail" clip={false} raised={raisedBar} style={{ borderRadius: 32 }}>
            {tabs(true)}
          </GlassSurface>
        </View>
      </View>,
    );
  }

  if (wide && posture === "compact" && !sideBar) {
    return keep(
      <View style={{ flex: 1, flexDirection: "row", backgroundColor: palette.sand, paddingTop: topInset, ...sides }}>
        <AmbientBackground />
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
              </Pressable>
            );
          })}
          <View style={{ flex: 1 }} />
          {stats}
        </View>
        <View style={{ flex: 1 }}>
          <StorageBanner lang={lang} />
          {header}
          {content}
          {overlay ? <View pointerEvents="box-none" style={{ position: "absolute", left: 16 + side.left, right: 16 + side.right, bottom: Math.max(bottomInset, 12) }}>{overlay}</View> : null}
        </View>
      </View>,
    );
  }

  return keep(
    <View style={{ flex: 1, backgroundColor: palette.sand, paddingTop: topInset, ...sides }}>
      <AmbientBackground />
      <View style={{ paddingHorizontal: 12, paddingTop: 4, paddingBottom: 6 }}>
        <GlassSurface testID="app-header" style={{ borderRadius: 24 }}>
          <View testID="mobile-chrome" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 8, minHeight: 52 }}>
            {brand}
            {stats}
          </View>
        </GlassSurface>
      </View>
      <StorageBanner lang={lang} />
      {header}
      {content}
      {overlay ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 16 + side.left, right: 16 + side.right, bottom: sideBar ? Math.max(bottomInset, 12) : Math.max(bottomInset, 8) + TAB_TOUCH_MIN + 18 }}>
          {overlay}
        </View>
      ) : null}
      {sideBar ? (
        <View pointerEvents="box-none" style={{ position: "absolute", [fromLeft === "left" ? "right" : "left"]: 6, width: insets.right, bottom: Math.max(bottomInset, 12), paddingHorizontal: 6 }}>
          <GlassSurface testID="tab-rail" clip={false} raised={raisedBar} style={{ borderRadius: 32 }}>
            {tabs(true)}
          </GlassSurface>
        </View>
      ) : (
        <Animated.View pointerEvents="box-none" style={{ position: "absolute", left: TAB_BAR_INSET + side.left, right: TAB_BAR_INSET + side.right, bottom: Math.max(bottomInset, 8), transform: [{ translateY: tabShift }] }}>
          <GlassSurface testID="tab-bar" clip={false} raised={raisedBar} style={{ borderRadius: 32 }}>
            {tabs(false)}
          </GlassSurface>
        </Animated.View>
      )}
    </View>,
  );
}

