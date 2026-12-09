import { goTab } from "@/lib/tab-switch";
import { Redirect, router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { BitiMascot } from "@/components/BitiMascot";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { useAuth } from "@/lib/auth";
import { entitlementProvider, paywallOn, purchase, restorePurchases, useEntitlement } from "@/lib/entitlements";
import { isActive, type Product } from "@/lib/entitlements-core";
import { t } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

/** Biti Plus screen (feature flag `paywall`, OFF in 1.0). No prices are invented: they come from the store provider. */
export default function Plus() {
  const palette = usePalette();
  const { lang } = useAuth();
  const state = useEntitlement();
  const [products, setProducts] = useState<Product[]>([]);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void entitlementProvider().products().then(setProducts);
  }, []);

  if (!paywallOn()) return <Redirect href="/learn" />;

  const active = isActive(state);
  const close = () => (router.canGoBack() ? router.back() : goTab("/learn"));
  const benefits = ["plus.benefitStages", "plus.benefitSections", "plus.benefitOffline", "plus.benefitFree"] as const;

  async function buy(id: string) {
    const r = await purchase(id);
    setNote(r.ok ? t(lang, "plus.active") : t(lang, r.reason === "store_not_configured" ? "plus.storeUnavailable" : "plus.failed"));
  }

  async function restore() {
    const next = await restorePurchases();
    setNote(isActive(next) ? t(lang, "plus.active") : t(lang, "plus.nothingToRestore"));
  }

  return (
    <Shell focused>
      <View testID="plus" style={{ gap: 16 }}>
        <Pressable testID="plus-close" accessibilityRole="button" accessibilityLabel={t(lang, "plus.notNow")} onPress={close} style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}>
          <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>✕ {t(lang, "plus.notNow")}</Text>
        </Pressable>
        <View style={{ alignItems: "center", gap: 8 }}>
          <BitiMascot lang={lang} mood="happy" size={120} />
          <ScreenTitle center>{t(lang, "plus.title")}</ScreenTitle>
          <Text style={{ color: palette.inkSoft, fontSize: 17, lineHeight: 24, textAlign: "center" }}>{t(lang, active ? "plus.active" : "plus.subtitle")}</Text>
        </View>
        <View style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 18, gap: 10 }}>
          {benefits.map((key) => (
            <Text key={key} style={{ color: palette.ink, fontSize: 16, lineHeight: 23 }}>
              ✓ {t(lang, key)}
            </Text>
          ))}
        </View>
        {!active
          ? products.map((p) => (
              <Pressable
                key={p.id}
                testID={`plus-product-${p.period}`}
                accessibilityRole="button"
                onPress={() => void buy(p.id)}
                style={{ minHeight: 56, borderRadius: 18, backgroundColor: p.period === "P1Y" ? palette.olive : palette.paper, borderWidth: 1, borderColor: palette.olive, padding: 14, gap: 2 }}
              >
                <Text style={{ color: p.period === "P1Y" ? palette.paper : palette.ink, fontSize: 17, fontWeight: "700" }}>{t(lang, p.period === "P1Y" ? "plus.yearly" : "plus.monthly")}</Text>
                <Text style={{ color: p.period === "P1Y" ? palette.paper : palette.inkSoft, fontSize: 14 }}>{p.displayPrice || t(lang, "plus.priceFromStore")}</Text>
              </Pressable>
            ))
          : null}
        {note ? (
          <Text testID="plus-note" accessibilityRole="alert" style={{ color: palette.ink, fontSize: 15, textAlign: "center" }}>
            {note}
          </Text>
        ) : null}
        <Pressable testID="plus-restore" accessibilityRole="button" onPress={() => void restore()} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>{t(lang, "plus.restore")}</Text>
        </Pressable>
        <Text style={{ color: palette.inkSoft, fontSize: 13, lineHeight: 19, textAlign: "center" }}>{t(lang, "plus.terms")}</Text>
      </View>
    </Shell>
  );
}
