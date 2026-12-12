import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { BitiMascot } from "@/components/BitiMascot";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Card, PrimaryButton } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { t, tp } from "@/lib/i18n";
import { leftText } from "@/lib/left-text";
import { loadBadges, loadEvents } from "@/lib/events";
import { eventShare, type Badge, type BitiEvent } from "@/lib/events-api";
import { loadLeague, loadXp } from "@/lib/league";
import { leagueZone, timeLeft, type League, type XpSummary } from "@/lib/league-api";
import { leagueKey } from "@/lib/leagues";
import { isOutfitId } from "@/lib/outfits";
import { usePalette } from "@/lib/theme";

type Load = { kind: "loading" } | { kind: "ready"; league: League; xp: XpSummary } | { kind: "problem"; key: string; toAccount?: boolean };

const PROBLEM_KEY: Record<string, string> = {
  need_account: "social.friends.needAccount",
  need_profile: "social.friends.needProfile",
  offline: "social.account.offline",
};

/** This week's league: the group of up to 30, who goes up and down, time left, last week's result. Opened from Profile. */
export default function LeagueScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const { lang } = useAuth();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [events, setEvents] = useState<BitiEvent[]>([]);
  const [badges, setBadges] = useState<Badge[]>([]);

  const refresh = useCallback(async () => {
    const [league, xp, ev, bd] = await Promise.all([loadLeague(), loadXp(), loadEvents(lang), loadBadges(lang)]);
    if (ev.ok) setEvents(ev.value);
    if (bd.ok) setBadges(bd.value);
    if (!league.ok) {
      setLoad({ kind: "problem", key: PROBLEM_KEY[league.problem] || "social.friends.failed", toAccount: league.problem === "need_account" || league.problem === "need_profile" });
      return;
    }
    if (!league.value) return setLoad({ kind: "problem", key: "social.friends.failed" });
    setLoad({ kind: "ready", league: league.value, xp: xp.ok ? xp.value : { total: 0, week: 0, today: 0 } });
  }, [lang]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const body = { color: palette.inkSoft, fontSize: 15, lineHeight: 22 };

  return (
    <ScrollView
      testID="league"
      style={{ backgroundColor: palette.sand }}
      contentContainerStyle={{ paddingTop: topInset + 20, paddingBottom: bottomInset + 32, paddingHorizontal: 16, gap: 16 }}
    >
      <ScreenTitle>{t(lang, "social.leagueScreen.title")}</ScreenTitle>
      {load.kind === "loading" ? (
        <ActivityIndicator color={palette.indigo} />
      ) : load.kind === "problem" ? (
        <Card gap={12}>
          <Text style={body}>{t(lang, load.key)}</Text>
          {load.toAccount ? (
            <PrimaryButton testID="league-to-account" label={t(lang, "social.friends.goAccount")} onPress={() => router.replace("/account")} />
          ) : (
            <PrimaryButton testID="league-retry" label={t(lang, "social.account.retry")} onPress={() => void refresh()} />
          )}
        </Card>
      ) : (
        <>
          <Standings league={load.league} xp={load.xp} />
          <Events events={events} badges={badges} />
        </>
      )}
      <Pressable testID="league-friends" accessibilityRole="button" onPress={() => router.push("/friends")} style={{ minHeight: 48, justifyContent: "center" }}>
        <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>{t(lang, "social.friends.open")}</Text>
      </Pressable>
      <Pressable testID="league-back" accessibilityRole="button" onPress={() => router.back()} style={{ minHeight: 48, justifyContent: "center" }}>
        <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>{t(lang, "social.account.back")}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Standings({ league, xp }: { league: League; xp: XpSummary }) {
  const palette = usePalette();
  const { lang } = useAuth();
  const left = timeLeft(league.ends_at);
  const name = t(lang, leagueKey(league.tier));
  const body = { color: palette.inkSoft, fontSize: 15, lineHeight: 22 };
  const last = league.last;
  const lastTier = last ? last.tier + (last.result === "up" ? 1 : last.result === "down" ? -1 : 0) : 0;
  const count = league.members.length;

  return (
    <>
      {last ? (
        <Card gap={6} testID="league-last">
          <Text style={{ color: last.result === "down" ? palette.pomegranate : palette.olive, fontSize: 16, fontWeight: "700" }}>
            {t(lang, `social.leagueScreen.last.${last.result}`, { league: t(lang, leagueKey(lastTier)) })}
          </Text>
          <Text style={body}>{t(lang, "social.leagueScreen.lastRank", { rank: last.rank })}</Text>
        </Card>
      ) : null}
      <Card gap={8} testID="league-head">
        <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 24, fontWeight: "800" }}>
          {t(lang, "social.leagueScreen.name", { league: name })}
        </Text>
        <Text style={body}>
          {leftText(lang, "social.leagueScreen.endsIn", left)}
        </Text>
        <Text style={body}>{t(lang, "social.leagueScreen.xp", { week: xp.week, today: xp.today, total: xp.total })}</Text>
        {league.joined ? (
          <Text style={body}>
            {[
              league.up > 0 ? tp(lang, "social.leagueScreen.ruleUp", league.up) : "",
              league.down > 0 ? tp(lang, "social.leagueScreen.ruleDown", league.down) : "",
              t(lang, "social.leagueScreen.ruleTie"),
            ]
              .filter(Boolean)
              .join(" ")}
          </Text>
        ) : (
          <Text testID="league-not-joined" style={body}>{t(lang, "social.leagueScreen.join")}</Text>
        )}
      </Card>
      {league.joined ? (
        <Card gap={10} testID="league-table">
          {league.members.map((m, i) => {
            const zone = leagueZone(i + 1, count, league.up, league.down, m.xp);
            const tint = zone === "up" ? palette.olive : zone === "down" ? palette.pomegranate : palette.inkSoft;
            return (
              <View
                key={m.handle}
                testID={`league-row-${m.handle}`}
                accessibilityLabel={`${i + 1}. ${m.display_name || "@" + m.handle}, ${t(lang, "social.leagueScreen.points", { xp: m.xp })}${zone === "stay" ? "" : ", " + t(lang, `social.leagueScreen.zone.${zone}`)}`}
                style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 }}
              >
                <Text style={{ width: 28, textAlign: "center", color: tint, fontSize: 16, fontWeight: "800" }}>{i + 1}</Text>
                <BitiMascot size={36} lang={lang} outfit={isOutfitId(m.avatar) ? m.avatar : null} />
                <Text numberOfLines={1} style={{ flex: 1, color: palette.ink, fontSize: 16, fontWeight: m.me ? "800" : "500" }}>
                  {m.display_name || `@${m.handle}`}
                </Text>
                <Text style={{ color: tint, fontSize: 15, fontWeight: "700" }}>{t(lang, "social.leagueScreen.points", { xp: m.xp })}</Text>
              </View>
            );
          })}
        </Card>
      ) : null}
    </>
  );
}

/** Running and upcoming events with progress to the goal, and the badges already earned. */
function Events({ events, badges }: { events: BitiEvent[]; badges: Badge[] }) {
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
