/** Report and block dialogs, the same from the league table and from Friends. */
import { Alert } from "react-native";
import { reportPerson } from "./friends";
import { REPORT_REASONS, type ReportReason } from "./friends-api";
import { t, type UiLang } from "./i18n";

const REASON_KEY: Record<ReportReason, string> = {
  name: "social.report.reasonName",
  abuse: "social.report.reasonAbuse",
  cheating: "social.report.reasonCheating",
  other: "social.report.reasonOther",
};

export type ActionNote = { key: string; bad?: boolean };

/** Asks why, sends the report and hands back the text to show. */
export function askReport(lang: UiLang, handle: string, onDone: (note: ActionNote) => void): void {
  Alert.alert(t(lang, "social.report.title", { handle }), t(lang, "social.report.body"), [
    ...REPORT_REASONS.map((reason) => ({
      text: t(lang, REASON_KEY[reason]),
      onPress: () => {
        void reportPerson(handle, reason).then((res) => {
          if (res.ok) return onDone({ key: "social.report.sent" });
          const key = res.problem === "offline" ? "social.account.offline" : res.problem === "too_many_reports" ? "social.report.tooMany" : "social.friends.failed";
          onDone({ key, bad: true });
        });
      },
    })),
    { text: t(lang, "social.friends.close"), style: "cancel" as const },
  ]);
}

export function askBlock(lang: UiLang, handle: string, onConfirm: () => void): void {
  Alert.alert(t(lang, "social.friends.blockTitle", { handle }), t(lang, "social.report.blockBody"), [
    { text: t(lang, "social.friends.close"), style: "cancel" },
    { text: t(lang, "social.friends.block"), style: "destructive", onPress: onConfirm },
  ]);
}
