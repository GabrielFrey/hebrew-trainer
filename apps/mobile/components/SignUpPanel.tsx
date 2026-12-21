import { useEffect, useState } from "react";
import { Text } from "react-native";
import { CloudSyncCard } from "@/components/CloudSyncCard";
import { TermsLine } from "@/components/TermsLine";
import { Card } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { t, type UiLang } from "@/lib/i18n";
import { appleAvailable, signInWithApple } from "@/lib/social";
import { usePalette } from "@/lib/theme";

/**
 * Sign up or sign in: Apple, or an email code. Used first thing in onboarding and on the Account screen.
 * onDone runs once the device holds a registered session (a new account, or an existing one restored).
 */
export function SignUpPanel({ lang, onDone }: { lang: UiLang; onDone: () => void }) {
  const palette = usePalette();
  const { refresh } = useAuth();
  const [apple, setApple] = useState(false);
  const [note, setNote] = useState<{ key: string; bad?: boolean } | null>(null);

  useEffect(() => {
    void appleAvailable().then(setApple);
  }, []);

  async function onApple() {
    setNote(null);
    const result = await signInWithApple();
    if (result === "cancelled") return;
    if (result === "failed") {
      setNote({ key: "social.apple.failed", bad: true });
      return;
    }
    await refresh();
    onDone();
  }

  const body = { color: palette.inkSoft, fontSize: 16, lineHeight: 23 };
  return (
    <>
      <Card gap={12}>
        <Text style={{ color: palette.ink, fontSize: 20, fontWeight: "700" }}>{t(lang, "social.guest.title")}</Text>
        <Text style={body}>{t(lang, "social.guest.body")}</Text>
        {apple ? <AppleButton onPress={() => void onApple()} /> : null}
        {note ? (
          <Text testID="signup-note" style={{ color: note.bad ? palette.pomegranate : palette.olive, fontSize: 15 }}>
            {t(lang, note.key)}
          </Text>
        ) : null}
        <TermsLine lang={lang} />
        <Text style={body}>{t(lang, "social.guest.emailHint")}</Text>
      </Card>
      <CloudSyncCard lang={lang} onDone={onDone} />
    </>
  );
}

function AppleButton({ onPress }: { onPress: () => void }) {
  const palette = usePalette();
  const [Apple, setApple] = useState<typeof import("expo-apple-authentication") | null>(null);
  useEffect(() => {
    void import("expo-apple-authentication").then(setApple).catch(() => setApple(null));
  }, []);
  if (!Apple) return null;
  const dark = palette.sand.toLowerCase() === "#101820" || palette.sand === "#000000";
  return (
    <Apple.AppleAuthenticationButton
      buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={dark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={999}
      style={{ height: 52, width: "100%" }}
      onPress={onPress}
    />
  );
}
