import type { Metadata } from "next";
import { t } from "@biti/i18n";
import { LegalPage } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy policy · Biti",
  description: "What Biti stores, who can see it, and how to delete it.",
};

const KEYS = ["intro", "device", "network", "account", "visible", "delete", "analytics", "children", "contact"] as const;

export default function PrivacyPage() {
  return (
    <LegalPage title={t("en", "privacy.title")}>
      {KEYS.map((key) => (
        <p key={key}>{t("en", `privacy.${key}`)}</p>
      ))}
      <p className="text-sm text-ink-soft">The app shows this policy in the interface language you pick.</p>
    </LegalPage>
  );
}
