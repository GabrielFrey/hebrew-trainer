import { Link, usePathname, useRouter } from "expo-router";
import { createContext, type ComponentRef, type ReactNode, type RefObject, useContext, useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { BitiMascot } from "@/components/BitiMascot";
import { StorageBanner } from "@/components/StorageBanner";
import { connectionState } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { GlassSurface } from "@/lib/glass";
import { t } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

const LINKS = [
  ["/learn", "nav.learn"],
  ["/review", "nav.review"],
  ["/alphabet", "nav.alphabet"],
  ["/verbs", "nav.verbs"],
  ["/practice", "nav.practice"],
  ["/profile", "nav.profile"],
] as const;

type ShellScrollView = ComponentRef<typeof ScrollView>;

const ShellScrollCtx = createContext<RefObject<ShellScrollView | null> | null>(null);

export function useShellScroll() {
  return useContext(ShellScrollCtx);
}

export function Shell({ children }: { children: ReactNode }) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const path = usePathname();
  const router = useRouter();
  const { user, ready, lang } = useAuth();
  const scrollRef = useRef<ShellScrollView>(null);
  const [offline, setOffline] = useState(connectionState() === "offline");

  useEffect(() => {
    const tick = () => setOffline(connectionState() === "offline");
    tick();
    const id = setInterval(tick, 1500);
    return () => clearInterval(id);
  }, [path]);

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

  return (
    <View style={{ flex: 1, backgroundColor: palette.sand, paddingTop: topInset }}>
      <GlassSurface
        testID="mobile-chrome"
        style={{ marginHorizontal: 12, marginTop: 8, paddingHorizontal: 14, paddingVertical: 10 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <BitiMascot size={40} lang={lang} />
            <View>
              <Text testID="brand-name" style={{ fontSize: 18, fontWeight: "700", color: palette.ink }}>
                {t(lang, "brand.name")}
              </Text>
              <Text style={{ fontSize: 12, color: palette.inkSoft }} {...({ lang: "he" } as object)}>
                ביתי עברית
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {offline ? (
              <Text
                testID="offline-badge"
                accessibilityLabel={t(lang, "states.offlineBadge")}
                style={{ color: palette.ink, fontSize: 11, borderWidth: 1, borderColor: palette.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}
              >
                {t(lang, "states.offlineBadge")}
              </Text>
            ) : null}
            <Text accessibilityLabel={`${user.xp_total} ${t(lang, "progress.xp")}`} style={{ color: palette.ink, fontSize: 12 }}>
              {user.xp_total} XP
            </Text>
            <Text accessibilityLabel={`${user.streak} ${t(lang, "progress.streak")}`} style={{ color: palette.ink, fontSize: 12 }}>
              🔥 {user.streak}
            </Text>
            <Text accessibilityLabel={`${user.hearts} ${t(lang, "progress.hearts")}`} style={{ color: palette.ink, fontSize: 12 }}>
              ❤ {user.hearts}
            </Text>
          </View>
        </View>
      </GlassSurface>
      <StorageBanner lang={lang} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10, gap: 8, alignItems: "center" }}
      >
        {LINKS.map(([href, key]) => {
          const active = path === href || (href !== "/learn" && path.startsWith(href));
          return (
            <Link key={href} href={href} asChild>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={t(lang, key)}
                style={{
                  height: 44,
                  borderRadius: 22,
                  paddingHorizontal: 14,
                  justifyContent: "center",
                  alignItems: "center",
                  alignSelf: "center",
                  flexGrow: 0,
                  flexShrink: 0,
                  backgroundColor: active ? palette.indigo : palette.paper,
                  borderWidth: 1,
                  borderColor: palette.line,
                }}
              >
                <Text numberOfLines={1} style={{ color: active ? palette.paper : palette.ink, fontSize: 14, lineHeight: 20 }}>{t(lang, key)}</Text>
              </Pressable>
            </Link>
          );
        })}
      </ScrollView>
      <ShellScrollCtx.Provider value={scrollRef}>
        <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 12 }}>
          {children}
        </ScrollView>
      </ShellScrollCtx.Provider>
    </View>
  );
}
