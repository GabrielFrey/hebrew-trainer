import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { cloudSyncAvailable, confirmProgressCode, sendProgressEmail } from "@/lib/progress-cloud";
import { t, type UiLang } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

/**
 * Optional email link. Hidden when Supabase is not configured, so a normal install stays offline.
 */
export function CloudSyncCard({ onDone, lang: langProp }: { onDone?: () => void; lang?: UiLang } = {}) {
  const palette = usePalette();
  const auth = useAuth();
  const { refresh } = auth;
  // Onboarding passes the language picked on its first screen: there is no user yet.
  const lang = langProp ?? auth.lang;
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"idle" | "linked" | "sent" | "invalid" | "restored" | "failed">("idle");
  if (!cloudSyncAvailable()) return null;

  async function send() {
    setBusy(true);
    const result = await sendProgressEmail(email, lang);
    setStatus(result === "sent" || result === "linked" || result === "invalid" ? result : "failed");
    if (result === "linked") onDone?.();
    setBusy(false);
  }

  async function confirm() {
    setBusy(true);
    const result = await confirmProgressCode(email, code);
    setStatus(result === "restored" ? "restored" : "failed");
    if (result === "restored") {
      await refresh();
      onDone?.();
    }
    setBusy(false);
  }

  const button = { minHeight: 44, justifyContent: "center" as const, borderRadius: 999, paddingHorizontal: 16, borderWidth: 1, borderColor: palette.line };
  const field = { minHeight: 48, borderWidth: 1, borderColor: palette.line, borderRadius: 12, paddingHorizontal: 12, color: palette.ink, fontSize: 16 };
  const message =
    status === "linked" ? "profile.syncLinked" : status === "sent" ? "profile.syncSent" : status === "invalid" ? "profile.syncEmailInvalid" : status === "restored" ? "profile.syncRestored" : status === "failed" ? "profile.syncFailed" : "";

  return (
    <View testID="cloud-sync" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 10 }}>
      <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "profile.syncTitle")}</Text>
      <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>{t(lang, "profile.syncNote")}</Text>
      <TextInput
        testID="cloud-email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder={t(lang, "profile.syncEmail")}
        placeholderTextColor={palette.inkSoft}
        accessibilityLabel={t(lang, "profile.syncEmail")}
        style={field}
      />
      <Pressable testID="cloud-send" accessibilityRole="button" accessibilityLabel={t(lang, "profile.syncSend")} disabled={busy} onPress={() => void send()} style={button}>
        <Text style={{ color: palette.indigo, fontWeight: "700", textAlign: "center" }}>{t(lang, "profile.syncSend")}</Text>
      </Pressable>
      <TextInput
        testID="cloud-code"
        value={code}
        onChangeText={setCode}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={t(lang, "profile.syncCode")}
        placeholderTextColor={palette.inkSoft}
        accessibilityLabel={t(lang, "profile.syncCode")}
        style={field}
      />
      <Pressable testID="cloud-confirm" accessibilityRole="button" accessibilityLabel={t(lang, "profile.syncConfirm")} disabled={busy || !code.trim()} onPress={() => void confirm()} style={[button, { backgroundColor: code.trim() ? palette.olive : palette.sandDeep, borderColor: code.trim() ? palette.olive : palette.line }]}>
        <Text style={{ color: code.trim() ? palette.paper : palette.ink, fontWeight: "700", textAlign: "center" }}>{t(lang, "profile.syncConfirm")}</Text>
      </Pressable>
      {message ? (
        <Text testID="cloud-status" style={{ color: status === "failed" || status === "invalid" ? palette.pomegranate : palette.olive, fontSize: 15, lineHeight: 22 }}>
          {t(lang, message)}
        </Text>
      ) : null}
    </View>
  );
}
