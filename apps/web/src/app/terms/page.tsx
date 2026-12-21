import type { Metadata } from "next";
import { t } from "@biti/i18n";
import { LegalPage } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of use · Biti",
  description: "Rules for accounts, friends and leagues in Biti.",
};

const KEYS = ["intro", "conduct", "fair", "moderation", "account", "content"] as const;

export default function TermsPage() {
  return (
    <LegalPage title={t("en", "social.terms.title")}>
      {KEYS.map((key) => (
        <p key={key}>{t("en", `social.terms.${key}`)}</p>
      ))}
      <p>{t("en", "privacy.contact")}</p>
    </LegalPage>
  );
}
