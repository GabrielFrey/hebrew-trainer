import { useState } from "react";
import { Platform, Pressable, Share, Text, TextInput, View } from "react-native";
import { exportProgress, restoreProgress } from "@/lib/backup";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { usePalette } from "@/lib/theme";

/** Export progress through the share sheet (or a download on web) and restore it by pasting. */
export function BackupCard() {
  const palette = usePalette();
  const { lang, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<"idle" | "ok" | "failed">("idle");

  async function doExport() {
    const data = exportProgress();
    if (!data) return;
    if (Platform.OS === "web") {
      const doc = (globalThis as { document?: Document }).document;
      if (!doc) return;
      const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
      const a = doc.createElement("a");
      a.href = url;
      a.download = `biti-progress-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    await Share.share({ message: data, title: t(lang, "profile.backupTitle") });
  }

  async function doRestore() {
    const res = await restoreProgress(text);
    setStatus(res.ok ? "ok" : "failed");
    if (res.ok) {
      setText("");
      setOpen(false);
      await refresh();
    }
  }

  const button = { minHeight: 44, justifyContent: "center" as const, borderRadius: 999, paddingHorizontal: 16, borderWidth: 1, borderColor: palette.line };
  return (
    <View testID="backup-card" style={{ backgroundColor: palette.paper, borderRadius: 24, padding: 20, gap: 10 }}>
      <Text style={{ fontSize: 20, fontWeight: "700", color: palette.ink }}>{t(lang, "profile.backupTitle")}</Text>
      <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>{t(lang, "profile.backupNote")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Pressable testID="backup-export" accessibilityRole="button" onPress={() => void doExport()} style={button}>
          <Text style={{ color: palette.indigo, fontWeight: "600" }}>{t(lang, "profile.backupExport")}</Text>
        </Pressable>
        <Pressable testID="backup-restore" accessibilityRole="button" onPress={() => setOpen((v) => !v)} style={button}>
          <Text style={{ color: palette.indigo, fontWeight: "600" }}>{t(lang, "profile.backupRestore")}</Text>
        </Pressable>
      </View>
      {open ? (
        <View style={{ gap: 8 }}>
          <TextInput
            testID="backup-input"
            multiline
            value={text}
            onChangeText={setText}
            placeholder={t(lang, "profile.backupPaste")}
            placeholderTextColor={palette.inkSoft}
            accessibilityLabel={t(lang, "profile.backupPaste")}
            style={{ minHeight: 96, borderWidth: 1, borderColor: palette.line, borderRadius: 12, padding: 12, color: palette.ink, fontSize: 14 }}
          />
          <Pressable
            testID="backup-apply"
            accessibilityRole="button"
            disabled={!text.trim()}
            onPress={() => void doRestore()}
            style={[button, { backgroundColor: text.trim() ? palette.olive : palette.sandDeep, borderColor: text.trim() ? palette.olive : palette.line }]}
          >
            <Text style={{ color: text.trim() ? palette.paper : palette.ink, fontWeight: "700", textAlign: "center" }}>{t(lang, "profile.backupApply")}</Text>
          </Pressable>
        </View>
      ) : null}
      {status === "ok" ? <Text testID="backup-ok" style={{ color: palette.olive }}>{t(lang, "profile.backupRestored")}</Text> : null}
      {status === "failed" ? <Text testID="backup-failed" style={{ color: palette.pomegranate }}>{t(lang, "profile.backupFailed")}</Text> : null}
    </View>
  );
}
