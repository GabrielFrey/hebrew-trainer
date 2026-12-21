import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Share, Text, TextInput, View } from "react-native";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { BitiMascot } from "@/components/BitiMascot";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Card, Chip, PrimaryButton } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { answerFriend, askFriend, blockPerson, findFriend, listFriends, removeFriend, unblockPerson, type FriendResult } from "@/lib/friends";
import { cleanHandle, friendInviteLink, looksLikeHandle, type FriendCard, type FriendList } from "@/lib/friends-api";
import { t, tp, type UiLang } from "@/lib/i18n";
import { leftText } from "@/lib/left-text";
import { answerChallenge, cancelChallenge, listChallenges, sendChallenge } from "@/lib/challenges";
import { CHALLENGE_DAYS, type Challenge } from "@/lib/challenges-api";
import { loadRating } from "@/lib/league";
import { timeLeft } from "@/lib/league-api";
import { leagueKey } from "@/lib/leagues";
import { isOutfitId } from "@/lib/outfits";
import { knownHandle, loadAccount } from "@/lib/social";
import { askBlock, askReport } from "@/lib/player-actions";
import { usePalette } from "@/lib/theme";
import { useSideInsets } from "@/lib/from-left";

type Load = { kind: "loading" } | { kind: "ready"; list: FriendList; rating: FriendCard[] } | { kind: "problem"; key: string; toAccount?: boolean };

const PROBLEM_KEY: Record<string, string> = {
  need_account: "social.friends.needAccount",
  need_profile: "social.friends.needProfile",
  not_found: "social.friends.notFound",
  too_many: "social.friends.tooMany",
  too_many_requests: "social.friends.tooManyRequests",
  slow_down: "social.friends.slowDown",
  offline: "social.account.offline",
  failed: "social.friends.failed",
};

function problemKey<T>(result: FriendResult<T>): string {
  return result.ok ? "" : PROBLEM_KEY[result.problem] || PROBLEM_KEY.failed;
}

/** Friends: find by exact nickname or invite link, requests both ways, remove and block. Opened from Account or biti://friends?add=<nickname>. */
export default function Friends() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const { lang } = useAuth();
  const params = useLocalSearchParams<{ add?: string }>();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [query, setQuery] = useState(params.add ? cleanHandle(String(params.add)) : "");
  const [found, setFound] = useState<FriendCard | null>(null);
  const [note, setNote] = useState<{ key: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [me, setMe] = useState<string | null>(knownHandle());

  const refresh = useCallback(async () => {
    const [result, rating, duels] = await Promise.all([listFriends(), loadRating(), listChallenges()]);
    if (duels.ok) setChallenges(duels.value);
    // Opened from an invite link the profile may not be loaded yet: fetch it for the own nickname.
    if (result.ok && !knownHandle()) await loadAccount();
    setMe(knownHandle());
    if (result.ok) setLoad({ kind: "ready", list: result.value, rating: rating.ok ? rating.value : [] });
    else setLoad({ kind: "problem", key: problemKey(result), toAccount: result.problem === "need_account" || result.problem === "need_profile" });
  }, []);

  const search = useCallback(async (input: string) => {
    setNote(null);
    setFound(null);
    if (!input.trim()) return;
    if (!looksLikeHandle(input)) {
      setNote({ key: "social.friends.notFound", bad: true });
      return;
    }
    setBusy(true);
    const result = await findFriend(input);
    setBusy(false);
    if (!result.ok) return setNote({ key: problemKey(result), bad: true });
    if (!result.value) return setNote({ key: "social.friends.notFound", bad: true });
    setFound(result.value);
  }, []);

  useEffect(() => {
    void refresh();
    // An invite link opens this screen with the nickname: look it up right away.
    if (params.add) void search(String(params.add));
  }, [refresh, search, params.add]);

  async function act(run: () => Promise<FriendResult<FriendCard | null>>) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    const result = await run();
    setBusy(false);
    if (!result.ok) return setNote({ key: problemKey(result), bad: true });
    if (result.value && found && result.value.handle === found.handle) setFound(result.value);
    await refresh();
  }

  async function plain(run: () => Promise<FriendResult<null>>) {
    if (busy) return;
    setBusy(true);
    const result = await run();
    setBusy(false);
    if (!result.ok) setNote({ key: problemKey(result), bad: true });
    setFound(null);
    await refresh();
  }

  function openActions(card: FriendCard) {
    Alert.alert(t(lang, "social.friends.actions", { handle: card.handle }), undefined, [
      ...(card.state === "friend"
        ? [
            { text: t(lang, "social.challenge.send"), onPress: () => pickDays(card.handle) },
            { text: t(lang, "social.friends.remove"), onPress: () => void plain(() => removeFriend(card.handle)) },
          ]
        : []),
      { text: t(lang, "social.report.button"), onPress: () => askReport(lang, card.handle, setNote) },
      { text: t(lang, "social.friends.block"), style: "destructive", onPress: () => askBlock(lang, card.handle, () => void plain(() => blockPerson(card.handle))) },
      { text: t(lang, "social.friends.close"), style: "cancel" },
    ]);
  }

  function pickDays(handle: string) {
    Alert.alert(t(lang, "social.challenge.pickTitle", { handle }), t(lang, "social.challenge.pickBody"), [
      ...CHALLENGE_DAYS.map((days) => ({ text: tp(lang, "social.challenge.days", days), onPress: () => void duel(() => sendChallenge(handle, days), "social.challenge.sent") })),
      { text: t(lang, "social.friends.close"), style: "cancel" as const },
    ]);
  }

  async function duel(run: () => Promise<{ ok: true; value: unknown } | { ok: false; key: string }>, okKey?: string) {
    if (busy) return;
    setBusy(true);
    const result = await run();
    setBusy(false);
    setNote(result.ok ? (okKey ? { key: okKey } : null) : { key: result.key, bad: true });
    await refresh();
  }

  async function invite() {
    if (!me) return;
    await Share.share({ message: t(lang, "social.friends.inviteMessage", { handle: me, link: friendInviteLink(me) }) });
  }

  const body = { color: palette.inkSoft, fontSize: 15, lineHeight: 22 };
  const list = load.kind === "ready" ? load.list : null;
  const incoming = list?.people.filter((p) => p.state === "incoming") ?? [];
  const friends = list?.people.filter((p) => p.state === "friend") ?? [];
  // This week's rating: me and friends by weekly XP; falls back to the plain list if the rating failed.
  const rating = load.kind === "ready" && load.rating.length ? load.rating : friends;
  const outgoing = list?.people.filter((p) => p.state === "outgoing") ?? [];

  const more = (card: FriendCard) => (
    <Chip testID={`friend-more-${card.handle}`} label="⋯" accessibilityLabel={t(lang, "social.friends.actions", { handle: card.handle })} onPress={() => openActions(card)} />
  );
  const actionsFor = (card: FriendCard) =>
    card.state === "me" ? null : card.state === "incoming" ? (
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Chip testID={`friend-accept-${card.handle}`} label={t(lang, "social.friends.accept")} on onPress={() => void act(() => answerFriend(card.handle, true))} />
        <Chip testID={`friend-decline-${card.handle}`} label={t(lang, "social.friends.decline")} onPress={() => void act(() => answerFriend(card.handle, false))} />
        {more(card)}
      </View>
    ) : card.state === "outgoing" ? (
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Chip testID={`friend-cancel-${card.handle}`} label={t(lang, "social.friends.cancel")} onPress={() => void plain(() => removeFriend(card.handle))} />
        {more(card)}
      </View>
    ) : card.state === "friend" ? (
      more(card)
    ) : (
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Chip testID={`friend-add-${card.handle}`} label={t(lang, "social.friends.add")} on onPress={() => void act(() => askFriend(card.handle))} />
        {more(card)}
      </View>
    );

  return (
    <ScrollView
      testID="friends"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      style={{ backgroundColor: palette.sand }}
      contentContainerStyle={{ paddingTop: topInset + 20, paddingBottom: bottomInset + 32, paddingLeft: 16 + side.left, paddingRight: 16 + side.right, gap: 16 }}
    >
      <ScreenTitle>{t(lang, "social.friends.title")}</ScreenTitle>
      {load.kind === "loading" ? (
        <ActivityIndicator color={palette.indigo} />
      ) : load.kind === "problem" ? (
        <Card gap={12}>
          <Text style={body}>{t(lang, load.key)}</Text>
          {load.toAccount ? (
            <PrimaryButton testID="friends-to-account" label={t(lang, "social.friends.goAccount")} onPress={() => router.replace("/account")} />
          ) : (
            <PrimaryButton testID="friends-retry" label={t(lang, "social.account.retry")} onPress={() => void refresh()} />
          )}
        </Card>
      ) : (
        <>
          <Card gap={12}>
            <Text style={{ color: palette.ink, fontSize: 18, fontWeight: "700" }}>{t(lang, "social.friends.addTitle")}</Text>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <TextInput
                testID="friends-query"
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => void search(query)}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                placeholder={t(lang, "social.friends.addPlaceholder")}
                placeholderTextColor={palette.inkSoft}
                accessibilityLabel={t(lang, "social.friends.addPlaceholder")}
                style={{ flex: 1, minHeight: 48, borderWidth: 1, borderColor: palette.line, borderRadius: 12, paddingHorizontal: 12, color: palette.ink, fontSize: 16, writingDirection: "ltr", textAlign: "left" }}
              />
              <Chip testID="friends-find" label={t(lang, "social.friends.find")} height={48} onPress={() => void search(query)} />
            </View>
            {note ? (
              <Text testID="friends-note" accessibilityLiveRegion="polite" style={{ color: note.bad ? palette.pomegranate : palette.olive, fontSize: 15 }}>
                {t(lang, note.key)}
              </Text>
            ) : null}
            {found ? <Person card={found} lang={lang} action={found.state === "friend" ? <Text style={body}>{t(lang, "social.friends.already")}</Text> : actionsFor(found)} /> : null}
            {me ? (
              <>
                <Text testID="friends-me" style={body}>{t(lang, "social.friends.me", { handle: me })}</Text>
                <PrimaryButton testID="friends-invite" label={t(lang, "social.friends.invite")} onPress={() => void invite()} />
              </>
            ) : null}
          </Card>

          {challenges.length ? (
            <Section title={t(lang, "social.challenge.title")}>
              {challenges.map((c) => (
                <ChallengeRow
                  key={c.id}
                  c={c}
                  lang={lang}
                  onAnswer={(accept) => void duel(() => answerChallenge(c.id, accept))}
                  onCancel={() => void duel(() => cancelChallenge(c.id))}
                />
              ))}
            </Section>
          ) : null}

          {incoming.length ? (
            <Section title={t(lang, "social.friends.requests")}>
              {incoming.map((c) => <Person key={c.handle} card={c} lang={lang} action={actionsFor(c)} />)}
            </Section>
          ) : null}

          <Section title={t(lang, "social.friends.list")}>
            {friends.length ? (
              rating.map((c, i) => <Person key={c.handle} card={c} lang={lang} rank={i + 1} action={actionsFor(c)} />)
            ) : (
              <Text style={body}>{t(lang, "social.friends.empty")}</Text>
            )}
          </Section>

          {outgoing.length ? (
            <Section title={t(lang, "social.friends.waiting")}>
              {outgoing.map((c) => <Person key={c.handle} card={c} lang={lang} action={actionsFor(c)} />)}
            </Section>
          ) : null}

          {list?.blocked.length ? (
            <Section title={t(lang, "social.friends.blocked")}>
              {list.blocked.map((b) => (
                <View key={b.handle} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <BitiMascot size={36} lang={lang} outfit={isOutfitId(b.avatar) ? b.avatar : null} />
                  <Text style={{ flex: 1, color: palette.ink, fontSize: 16 }}>@{b.handle}</Text>
                  <Chip testID={`friend-unblock-${b.handle}`} label={t(lang, "social.friends.unblock")} onPress={() => void plain(() => unblockPerson(b.handle))} />
                </View>
              ))}
            </Section>
          ) : null}
        </>
      )}
      <Pressable testID="friends-back" accessibilityRole="button" onPress={() => router.back()} style={{ minHeight: 48, justifyContent: "center" }}>
        <Text style={{ color: palette.indigo, fontSize: 16, fontWeight: "600" }}>{t(lang, "social.account.back")}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const palette = usePalette();
  return (
    <Card gap={14}>
      <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 18, fontWeight: "700" }}>
        {title}
      </Text>
      {children}
    </Card>
  );
}

/** One learner: only the public card (nickname, name, avatar, league, streak). */
function Person({ card, lang, action, rank }: { card: FriendCard; lang: UiLang; action: React.ReactNode; rank?: number }) {
  const palette = usePalette();
  return (
    // Two buttons (accept and decline) move to their own line instead of cutting the nickname and level.
    <View testID={`friend-${card.handle}`} style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: 12 }}>
      {rank ? <Text style={{ width: 24, textAlign: "center", color: palette.inkSoft, fontSize: 16, fontWeight: "800" }}>{rank}</Text> : null}
      <BitiMascot size={44} lang={lang} outfit={isOutfitId(card.avatar) ? card.avatar : null} />
      <View style={{ flex: 1, minWidth: 110, gap: 2 }}>
        <Text style={{ color: palette.ink, fontSize: 16, fontWeight: card.state === "me" ? "800" : "700" }} numberOfLines={1}>
          {card.display_name || `@${card.handle}`}
        </Text>
        <Text style={{ color: palette.inkSoft, fontSize: 13 }} numberOfLines={1}>
          @{card.handle}
        </Text>
        <Text style={{ color: palette.inkSoft, fontSize: 13 }} numberOfLines={1} accessibilityLabel={`${t(lang, leagueKey(card.league_tier))}, ${tp(lang, "social.friends.streak", card.streak)}${card.weekly_xp !== null ? ", " + t(lang, "social.leagueScreen.points", { xp: card.weekly_xp }) : ""}`}>
          {t(lang, leagueKey(card.league_tier))} · 🔥 {card.streak}
          {card.weekly_xp !== null ? ` · ${t(lang, "social.leagueScreen.points", { xp: card.weekly_xp })}` : ""}
        </Text>
      </View>
      {action}
    </View>
  );
}

/** One challenge: who, how long, live score or result, and the buttons that apply. */
function ChallengeRow({ c, lang, onAnswer, onCancel }: { c: Challenge; lang: UiLang; onAnswer: (accept: boolean) => void; onCancel: () => void }) {
  const palette = usePalette();
  const days = tp(lang, "social.challenge.days", c.days);
  const vars = { handle: c.handle, days, mine: c.my_xp ?? 0, theirs: c.their_xp ?? 0 };
  const left = c.ends_at ? timeLeft(c.ends_at) : null;
  const line =
    c.status === "pending"
      ? t(lang, c.sent ? "social.challenge.waiting" : "social.challenge.incoming", vars)
      : c.status === "finished"
        ? t(lang, `social.challenge.${c.result || "draw"}`, vars)
        : c.status === "active"
          ? t(lang, "social.challenge.score", vars)
          : t(lang, `social.challenge.${c.status}`, vars);
  const color = c.result === "won" ? palette.olive : c.result === "lost" ? palette.pomegranate : palette.ink;
  return (
    <View testID={`challenge-${c.id}`} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <BitiMascot size={36} lang={lang} outfit={isOutfitId(c.avatar) ? c.avatar : null} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color, fontSize: 15, fontWeight: "600" }}>{line}</Text>
        {c.status === "active" && left ? (
          <Text style={{ color: palette.inkSoft, fontSize: 13 }}>
            {leftText(lang, "social.challenge.endsIn", left)}
          </Text>
        ) : null}
        {c.status === "finished" ? <Text style={{ color: palette.inkSoft, fontSize: 13 }}>{t(lang, "social.challenge.score", vars)}</Text> : null}
      </View>
      {c.status === "pending" && !c.sent ? (
        <View style={{ gap: 6 }}>
          <Chip testID={`challenge-accept-${c.id}`} label={t(lang, "social.friends.accept")} on onPress={() => onAnswer(true)} />
          <Chip testID={`challenge-decline-${c.id}`} label={t(lang, "social.friends.decline")} onPress={() => onAnswer(false)} />
        </View>
      ) : c.status === "pending" ? (
        <Chip testID={`challenge-cancel-${c.id}`} label={t(lang, "social.friends.cancel")} onPress={onCancel} />
      ) : null}
    </View>
  );
}
