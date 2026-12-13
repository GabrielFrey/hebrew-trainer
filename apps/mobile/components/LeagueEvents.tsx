import { Text, View } from "react-native";
import { Card } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { eventShare, type Badge, type BitiEvent } from "@/lib/events-api";
import { t } from "@/lib/i18n";
import { timeLeft } from "@/lib/league-api";
import { leftText } from "@/lib/left-text";
import { usePalette } from "@/lib/theme";

/** Running and upcoming events with progress to the goal, and the badges already earned. */
export function LeagueEvents({ events, badges }: { events: BitiEvent[]; badges: Badge[] }) {
  const palette = usePalette();
  const { lang } = useAuth();
  if (!events.length && !badges.length) return null;
  const body = { color: palette.inkSoft, fontSize: 14, lineHeight: 20 };
  return (
    <Card gap={14} testID="league-events">
      <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 18, fontWeight: "700" }}>
        {t(lang, "social.events.title")}
      </Text>
      {events.map((e) => {
        const share = eventShare(e);
        const left = timeLeft(e.state === "upcoming" ? e.starts_at : e.ends_at);
        return (
          <View key={e.id} testID={`event-${e.id}`} style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Text style={{ fontSize: 28, opacity: e.earned ? 1 : 0.45 }} accessibilityElementsHidden importantForAccessibility="no">
                {e.badge}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.ink, fontSize: 16, fontWeight: "700" }}>{e.title}</Text>
                <Text style={body}>{e.body}</Text>
              </View>
            </View>
            {e.state === "upcoming" ? (
              <Text style={body}>{leftText(lang, "social.events.startsIn", left)}</Text>
            ) : (
              <>
                <View
                  accessible
                  accessibilityRole="progressbar"
                  accessibilityValue={{ min: 0, max: e.goal_xp, now: e.progress }}
                  style={{ height: 8, borderRadius: 4, backgroundColor: palette.line, overflow: "hidden" }}
                >
                  <View style={{ width: `${Math.round(share * 100)}%`, height: 8, backgroundColor: e.earned ? palette.olive : palette.indigo }} />
                </View>
                <Text style={body}>
                  {e.earned
                    ? t(lang, "social.events.earned")
                    : e.state === "ended"
                      ? t(lang, "social.events.ended", { progress: e.progress, goal: e.goal_xp })
                      : leftText(lang, "social.events.progress", left, { progress: e.progress, goal: e.goal_xp })}
                </Text>
              </>
            )}
          </View>
        );
      })}
      {badges.length ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: palette.ink, fontSize: 16, fontWeight: "700" }}>{t(lang, "social.events.badges")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {badges.map((b) => (
              <Text key={b.event_id} accessibilityLabel={b.title} style={{ fontSize: 30 }}>
                {b.badge}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
    </Card>
  );
}
