import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Share, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BitiMascot } from "@/components/BitiMascot";
import { LeagueBot } from "@/components/LeagueBot";
import { Sheet, Sym } from "@/components/Sheet";
import { Card, PrimaryButton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { listChallenges } from "@/lib/challenges";
import type { Challenge } from "@/lib/challenges-api";
import { loadBadges } from "@/lib/events";
import type { Badge } from "@/lib/events-api";
import { listFriends } from "@/lib/friends";
import { friendInviteLink } from "@/lib/friends-api";
import { t, tp } from "@/lib/i18n";
import { loadXp } from "@/lib/league";
import { timeLeft } from "@/lib/league-api";
import { leagueBot, leagueKey } from "@/lib/leagues";
import { leftText } from "@/lib/left-text";
import { loadLeagueTier, loadProfileMore, setLeagueTier, syncStage, useLeagueTier } from "@/lib/me";
import { sinceParts } from "@/lib/me-api";
import { isOutfitId } from "@/lib/outfits";
import { loadAccount, type AccountState } from "@/lib/social";
import type { SocialProfile } from "@/lib/social-api";
import { usePalette, useScheme } from "@/lib/theme";
import { goTab } from "@/lib/tab-switch";
import { useSideInsets } from "@/lib/from-left";

type Social = {
  profile: SocialProfile;
  since: string | null;
  friends: number | null;
  requests: number | null;
  xp: number | null;
  challenges: Challenge[];
  badges: Badge[];
};

type View_ = { kind: "loading" } | { kind: "guest" } | { kind: "offline" } | { kind: "noProfile" } | { kind: "member"; social: Social };

// Last answer on this run: reopening the profile, or opening it offline, shows it at once.
let cache: View_ | null = null;
let wordsCache: number | null = null;

/** Profile from the Biti picture in the header: who you are, friends, overview, challenges, badges. */
export default function MeScreen() {
  const palette = usePalette();
  const scheme = useScheme();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const { user, lang } = useAuth();
  const tier = useLeagueTier();
  const [view, setView] = useState<View_>(cache ?? { kind: "loading" });
  const [words, setWords] = useState<number | null>(wordsCache);
  const [open, setOpen] = useState<Challenge | null>(null);

  const refresh = useCallback(async () => {
    loadLeagueTier();
    api<{ words: number }>("/me/stats")
      .then((s) => {
        wordsCache = s.words;
        setWords(s.words);
      })
      .catch(() => undefined);
    const account: AccountState = await loadAccount();
    let next: View_;
    if (account.kind === "guest" || account.kind === "off" || account.kind === "paused") next = { kind: "guest" };
    else if (account.kind === "offline") next = cache?.kind === "member" ? cache : { kind: "offline" };
    else if (!account.profile) next = { kind: "noProfile" };
    else {
      const profile = account.profile;
      setLeagueTier(profile.league_tier);
      const [more, friends, xp, challenges, badges] = await Promise.all([loadProfileMore(), listFriends(), loadXp(), listChallenges(), loadBadges(lang)]);
      void syncStage(more?.stage ?? null);
      const people = friends.ok ? friends.value.people : null;
      next = {
        kind: "member",
        social: {
          profile,
          since: more?.created_at ?? null,
          friends: people ? people.filter((p) => p.state === "friend").length : null,
          requests: people ? people.filter((p) => p.state === "incoming").length : null,
          xp: xp.ok ? xp.value.total : null,
          challenges: challenges.ok ? challenges.value.filter((c) => c.status === "active" || c.status === "pending") : [],
          badges: badges.ok ? badges.value : [],
        },
      };
    }
    cache = next;
    setView(next);
  }, [lang]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!user) return null;
  const social = view.kind === "member" ? view.social : null;
  const look = leagueBot(tier);
  const backdrop = scheme === "dark" ? `${look.body}40` : look.backdrop;
  const name = social ? social.profile.display_name || `@${social.profile.handle}` : user.display_name || t(lang, "social.me.nameless");
  const leagueName = t(lang, leagueKey(tier));
  const sinceText = (() => {
    const parts = social?.since ? sinceParts(social.since) : null;
    return parts ? t(lang, "social.me.since", { month: t(lang, `social.me.months.m${parts.month}`), year: parts.year }) : null;
  })();

  async function invite() {
    if (!social) return;
    const handle = social.profile.handle;
    await Share.share({ message: t(lang, "social.friends.inviteMessage", { handle, link: friendInviteLink(handle) }) });
  }

  const title = { color: palette.ink, fontSize: 20, fontWeight: "800" as const };
  const soft = { color: palette.inkSoft, fontSize: 14, lineHeight: 20 };

  return (
    <View testID="me" style={{ flex: 1, backgroundColor: palette.sand, paddingLeft: side.left, paddingRight: side.right }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 12, paddingBottom: 6, backgroundColor: backdrop }}>
        <Pressable testID="me-close" accessibilityRole="button" accessibilityLabel={t(lang, "social.me.close")} onPress={() => router.back()} hitSlop={8} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
          <Sym name="xmark" fallback="✕" color={palette.ink} />
        </Pressable>
        <View style={{ width: 48 }} />
        <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, textAlign: "center", color: palette.ink, fontSize: 17, fontWeight: "700" }}>
          {name}
        </Text>
        <Pressable testID="me-wardrobe" accessibilityRole="button" accessibilityLabel={t(lang, "social.me.wardrobe")} onPress={() => router.replace("/biti")} hitSlop={8} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
          <Sym name="tshirt.fill" fallback="👕" color={palette.ink} />
        </Pressable>
        <Pressable testID="me-settings" accessibilityRole="button" accessibilityLabel={t(lang, "social.me.settings")} onPress={() => goTab("/profile")} hitSlop={8} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
          <Sym name="gearshape.fill" fallback="⚙" color={palette.ink} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32, gap: 16 }}>
        <View testID="me-hero" style={{ height: 210, backgroundColor: backdrop, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <BitiMascot size={170} lang={lang} mood="happy" outfit={social && isOutfitId(social.profile.avatar) ? social.profile.avatar : undefined} />
          <View style={{ position: "absolute", end: 14, bottom: 12 }}>
            <LeagueBot tier={tier} size={72} alive label={t(lang, "social.board.ribbonCurrent", { league: leagueName })} />
          </View>
        </View>
        <View style={{ paddingHorizontal: 16, gap: 16 }}>

        {social ? (
          <Text testID="me-handle" style={soft}>
            {[`@${social.profile.handle}`, sinceText].filter(Boolean).join(" · ")}
          </Text>
        ) : null}

        {view.kind === "loading" ? <ActivityIndicator color={palette.indigo} /> : null}

        {view.kind === "guest" ? (
          <Card testID="me-guest" gap={12}>
            <Text style={title}>{t(lang, "social.me.guestTitle")}</Text>
            <Text style={soft}>{t(lang, "social.me.guestBody")}</Text>
            <PrimaryButton testID="me-signup" label={t(lang, "social.me.guestButton")} onPress={() => router.push("/account")} />
          </Card>
        ) : null}

        {view.kind === "noProfile" ? (
          <Card testID="me-no-profile" gap={12}>
            <Text style={soft}>{t(lang, "social.friends.needProfile")}</Text>
            <PrimaryButton testID="me-to-account" label={t(lang, "social.friends.goAccount")} onPress={() => router.push("/account")} />
          </Card>
        ) : null}

        {view.kind === "offline" ? (
          <Card gap={8}>
            <Text style={soft}>{t(lang, "social.account.offline")}</Text>
          </Card>
        ) : null}

        {social ? (
          <>
            <View testID="me-counters" style={{ flexDirection: "row", gap: 10 }}>
              <Counter testID="me-course" top="🇮🇱" label={t(lang, "social.me.hebrew")} />
              <Counter testID="me-friends" top={social.friends == null ? "–" : String(social.friends)} label={t(lang, "social.me.friends")} onPress={() => router.push("/friends")} />
              <Counter testID="me-requests" top={social.requests == null ? "–" : String(social.requests)} label={t(lang, "social.me.requests")} onPress={() => router.push("/friends")} accent={!!social.requests} />
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                testID="me-add-friends"
                accessibilityRole="button"
                onPress={() => router.push("/friends")}
                style={{ flex: 1, minHeight: 52, borderRadius: 18, backgroundColor: palette.indigo, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}
              >
                <Sym name="person.badge.plus" fallback="+" color={palette.paper} size={18} />
                <Text style={{ color: palette.paper, fontSize: 16, fontWeight: "700" }}>{t(lang, "social.me.addFriends")}</Text>
              </Pressable>
              <Pressable
                testID="me-invite"
                accessibilityRole="button"
                accessibilityLabel={t(lang, "social.me.invite")}
                onPress={() => void invite()}
                style={{ width: 52, height: 52, borderRadius: 18, borderWidth: 2, borderColor: palette.indigo, alignItems: "center", justifyContent: "center" }}
              >
                <Sym name="square.and.arrow.up" fallback="↗" color={palette.indigo} size={20} />
              </Pressable>
            </View>
          </>
        ) : null}

        <Card testID="me-outfits" gap={10}>
          <Text style={{ color: palette.ink, fontSize: 17, fontWeight: "800", lineHeight: 23 }}>{t(lang, "social.me.outfitsTitle")}</Text>
          <PrimaryButton testID="me-outfits-open" label={t(lang, "social.me.outfitsButton")} onPress={() => router.replace("/biti")} />
        </Card>

        <Text accessibilityRole="header" style={title}>
          {t(lang, "social.me.overview")}
        </Text>
        <View testID="me-overview" style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Stat icon={<Text style={{ fontSize: 22 }}>🔥</Text>} value={String(user.streak)} label={t(lang, "social.me.streak")} />
          <Stat icon={<LeagueBot tier={tier} size={30} mini />} value={leagueName} label={t(lang, "social.me.league")} onPress={() => goTab("/leagues")} />
          <Stat icon={<Text style={{ fontSize: 22 }}>⚡</Text>} value={String(social?.xp ?? user.xp_total)} label={t(lang, "social.me.xp")} />
          <Stat icon={<Text style={{ fontSize: 22 }}>🧠</Text>} value={words == null ? "–" : String(words)} label={t(lang, "social.me.words")} />
        </View>

        {social ? (
          <>
            <Text accessibilityRole="header" style={title}>
              {t(lang, "social.me.challenges")}
            </Text>
            {social.challenges.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 4 }} testID="me-challenges">
                {social.challenges.map((c) => (
                  <Pressable key={c.id} testID={`me-challenge-${c.id}`} accessibilityRole="button" accessibilityLabel={t(lang, "social.me.challengeWith", { handle: c.handle })} onPress={() => setOpen(c)} style={{ alignItems: "center", width: 72, gap: 4 }}>
                    <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: palette.paper, borderWidth: 3, borderColor: c.status === "active" ? palette.olive : palette.gold, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                      <BitiMascot size={56} lang={lang} outfit={isOutfitId(c.avatar) ? c.avatar : null} />
                    </View>
                    <Text numberOfLines={1} style={{ color: palette.ink, fontSize: 12, fontWeight: "600" }}>
                      {c.display_name || `@${c.handle}`}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : (
              <Text style={soft}>{t(lang, "social.me.challengesEmpty")}</Text>
            )}

            <Text accessibilityRole="header" style={title}>
              {t(lang, "social.me.badges")}
            </Text>
            {social.badges.length ? (
              <View testID="me-badges" style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                {social.badges.map((b) => (
                  <View key={b.event_id} accessible accessibilityLabel={b.title} style={{ alignItems: "center", width: 76, gap: 2 }}>
                    <Text style={{ fontSize: 34 }}>{b.badge}</Text>
                    <Text numberOfLines={2} style={{ color: palette.inkSoft, fontSize: 11, textAlign: "center" }}>
                      {b.title}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={soft}>{t(lang, "social.me.badgesEmpty")}</Text>
            )}
          </>
        ) : null}
        </View>
      </ScrollView>

      <Sheet visible={!!open} onClose={() => setOpen(null)} closeLabel={t(lang, "social.friends.close")} testID="me-challenge-sheet">
        {open ? <ChallengeInfo c={open} /> : null}
      </Sheet>
    </View>
  );
}

function Counter({ top, label, onPress, testID, accent }: { top: string; label: string; onPress?: () => void; testID: string; accent?: boolean }) {
  const palette = usePalette();
  const body = (
    <>
      <Text style={{ color: accent ? palette.pomegranate : palette.ink, fontSize: 20, fontWeight: "800" }}>{top}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: palette.inkSoft, fontSize: 13 }}>
        {label}
      </Text>
    </>
  );
  const style = { flex: 1, minHeight: 64, borderRadius: 18, backgroundColor: palette.paper, alignItems: "center" as const, justifyContent: "center" as const, gap: 2, paddingHorizontal: 6 };
  return onPress ? (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${top} ${label}`} onPress={onPress} style={style}>
      {body}
    </Pressable>
  ) : (
    <View testID={testID} accessible accessibilityLabel={`${top} ${label}`} style={style}>
      {body}
    </View>
  );
}

function Stat({ icon, value, label, onPress }: { icon: React.ReactNode; value: string; label: string; onPress?: () => void }) {
  const palette = usePalette();
  return (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${value} ${label}`}
      onPress={onPress}
      style={{ flexBasis: "47%", flexGrow: 1, minHeight: 72, borderRadius: 18, borderWidth: 1.5, borderColor: palette.sandDeep, backgroundColor: palette.paper, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 }}
    >
      <View style={{ width: 32, alignItems: "center" }}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: palette.ink, fontSize: 18, fontWeight: "800" }}>
          {value}
        </Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: palette.inkSoft, fontSize: 13 }}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function ChallengeInfo({ c }: { c: Challenge }) {
  const palette = usePalette();
  const { lang } = useAuth();
  const vars = { handle: c.handle, days: tp(lang, "social.challenge.days", c.days), mine: c.my_xp ?? 0, theirs: c.their_xp ?? 0 };
  const soft = { color: palette.inkSoft, fontSize: 15, lineHeight: 22 };
  return (
    <View style={{ alignItems: "center", gap: 8 }}>
      <BitiMascot size={88} lang={lang} outfit={isOutfitId(c.avatar) ? c.avatar : null} />
      <Text style={{ color: palette.ink, fontSize: 18, fontWeight: "800" }}>{t(lang, "social.me.challengeWith", { handle: c.handle })}</Text>
      {c.status === "pending" ? (
        <Text style={soft}>{t(lang, c.sent ? "social.challenge.waiting" : "social.challenge.incoming", vars)}</Text>
      ) : (
        <>
          <Text style={{ color: palette.ink, fontSize: 16, fontWeight: "700" }}>{t(lang, "social.challenge.score", vars)}</Text>
          {c.ends_at ? <Text style={soft}>{leftText(lang, "social.challenge.endsIn", timeLeft(c.ends_at))}</Text> : null}
        </>
      )}
      <Pressable testID="me-challenge-friends" accessibilityRole="button" onPress={() => router.push("/friends")} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>{t(lang, "social.friends.open")}</Text>
      </Pressable>
    </View>
  );
}
