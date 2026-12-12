import { useEffect, useState } from "react";
import { Linking, Switch, Text, View } from "react-native";
import { Card, PrimaryButton } from "@/components/ui";
import { t, type UiLang } from "@/lib/i18n";
import { enablePush, loadPushSettings, pushPermission, savePushSettings, type PushPermission } from "@/lib/push";
import { PUSH_KINDS, type PushKindSetting } from "@/lib/push-api";
import { usePalette } from "@/lib/theme";

/** Account → Notifications: turn push on for this iPhone (the only place permission is asked) and pick the kinds. */
export function PushCard({ lang }: { lang: UiLang }) {
  const palette = usePalette();
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [kinds, setKinds] = useState<Record<PushKindSetting, boolean> | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void pushPermission().then(setPermission);
    void loadPushSettings().then((s) => s && setKinds({ friends: s.friends, challenges: s.challenges, leagues: s.leagues, events: s.events }));
  }, []);

  if (permission === null || permission === "unavailable") return null;
  const body = { color: palette.inkSoft, fontSize: 15, lineHeight: 22 };

  async function turnOn() {
    setBusy(true);
    setPermission(await enablePush(lang));
    setBusy(false);
  }

  function toggle(kind: PushKindSetting, value: boolean) {
    if (!kinds) return;
    const next = { ...kinds, [kind]: value };
    setKinds(next);
    void savePushSettings(next).then((ok) => {
      if (!ok) setKinds(kinds);
    });
  }

  return (
    <Card gap={12} testID="push-card">
      <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 18, fontWeight: "700" }}>
        {t(lang, "social.notify.title")}
      </Text>
      {permission === "granted" ? (
        <>
          <Text testID="push-on" style={body}>{t(lang, "social.notify.on")}</Text>
          {kinds
            ? PUSH_KINDS.map((kind) => (
                <View key={kind} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44, gap: 12 }}>
                  <Text style={{ flex: 1, color: palette.ink, fontSize: 16 }}>{t(lang, `social.notify.${kind}`)}</Text>
                  <Switch testID={`push-${kind}`} accessibilityLabel={t(lang, `social.notify.${kind}`)} value={kinds[kind]} onValueChange={(v) => toggle(kind, v)} />
                </View>
              ))
            : null}
        </>
      ) : permission === "denied" ? (
        <>
          <Text testID="push-denied" style={body}>{t(lang, "social.notify.denied")}</Text>
          <PrimaryButton testID="push-settings" label={t(lang, "social.notify.enable")} onPress={() => void Linking.openSettings()} />
        </>
      ) : (
        <>
          <Text style={body}>{t(lang, "social.notify.body")}</Text>
          <PrimaryButton testID="push-enable" label={t(lang, "social.notify.enable")} disabled={busy} onPress={() => void turnOn()} />
        </>
      )}
    </Card>
  );
}
