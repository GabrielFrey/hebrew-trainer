import { Text } from "react-native";
import { LeagueBot } from "@/components/LeagueBot";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Shell } from "@/components/Shell";
import { Card } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { useLeagueTier } from "@/lib/league-tier";
import { leagueKey } from "@/lib/leagues";
import { usePalette } from "@/lib/theme";

/** The League tab. Draws from the phone only; the standings arrive with the league screen. */
export default function LeaguesTab() {
  const palette = usePalette();
  const { lang } = useAuth();
  const tier = useLeagueTier();
  return (
    <Shell>
      <ScreenTitle testID="leagues">{t(lang, leagueKey(tier))}</ScreenTitle>
      <Card gap={12} inner={{ alignItems: "center" }}>
        <LeagueBot tier={tier} size={120} />
        <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22, textAlign: "center" }}>{t(lang, "social.board.emptyBody")}</Text>
      </Card>
    </Shell>
  );
}
