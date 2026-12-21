import type { Metadata } from "next";
import { t } from "@biti/i18n";
import { LegalPage } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Support · Biti",
  description: "Help and contact for Biti, the Modern Hebrew course.",
};

export default function SupportPage() {
  return (
    <LegalPage title="Support">
      <p>{t("en", "privacy.contact")}</p>
      <p>Account and data: an account is optional and only needed for friends, weekly leagues and moving progress to a new phone.</p>
      <p>{t("en", "privacy.delete")}</p>
      <p>To report or block a player, tap them in the league or in Friends.</p>
    </LegalPage>
  );
}
