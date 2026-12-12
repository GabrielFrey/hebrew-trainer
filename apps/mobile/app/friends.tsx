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
import { leagueKey } from "@/lib/leagues";
import { isOutfitId } from "@/lib/outfits";
import { knownHandle, loadAccount } from "@/lib/social";
import { usePalette } from "@/lib/theme";

type Load = { kind: "loading" } | { kind: "ready"; list: FriendList } | { kind: "problem"; key: string; toAccount?: boolean };

const PROBLEM_KEY: Record<string, string> = {
  need_account: "social.friends.needAccount",
  need_profile: "social.friends.needProfile",
  not_found: "social.friends.notFound",
  too_many: "social.friends.tooMany",
  too_many_requests: "social.friends.tooManyRequests",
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
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === "ios" ? 54 : 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const { lang } = useAuth();
  const params = useLocalSearchParams<{ add?: string }>();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [query, setQuery] = useState(params.add ? cleanHandle(String(params.add)) : "");
  const [found, setFound] = useState<FriendCard | null>(null);
  const [note, setNote] = useState<{ key: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<string | null>(knownHandle());

  const refresh = useCallback(async () => {
    const result = await listFriends();
    // Opened from an invite link the profile may not be loaded yet: fetch it for the own nickname.
    if (result.ok && !knownHandle()) await loadAccount();
    setMe(knownHandle());
    if (result.ok) setLoad({ kind: "ready", list: result.value });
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
      { text: t(lang, "social.friends.remove"), onPress: () => void plain(() => removeFriend(card.handle)) },
      { text: t(lang, "social.friends.block"), style: "destructive", onPress: () => confirmBlock(card.handle) },
      { text: t(lang, "social.friends.close"), style: "cancel" },
    ]);
  }

  function confirmBlock(handle: string) {
    Alert.alert(t(lang, "social.friends.blockTitle", { handle }), t(lang, "social.friends.blockBody"), [
      { text: t(lang, "social.friends.close"), style: "cancel" },
      { text: t(lang, "social.friends.block"), style: "destructive", onPress: () => void plain(() => blockPerson(handle)) },
    ]);
  }

  async function invite() {
    if (!me) return;
    await Share.share({ message: t(lang, "social.friends.inviteMessage", { handle: me, link: friendInviteLink(me) }) });
  }

  const body = { color: palette.inkSoft, fontSize: 15, lineHeight: 22 };
  const list = load.kind === "ready" ? load.list : null;
  const incoming = list?.people.filter((p) => p.state === "incoming") ?? [];
  const friends = list?.people.filter((p) => p.state === "friend") ?? [];
  const outgoing = list?.people.filter((p) => p.state === "outgoing") ?? [];

  const actionsFor = (card: FriendCard) =>
    card.state === "incoming" ? (
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Chip testID={`friend-accept-${card.handle}`} label={t(lang, "social.friends.accept")} on onPress={() => void act(() => answerFriend(card.handle, true))} />
        <Chip testID={`friend-decline-${card.handle}`} label={t(lang, "social.friends.decline")} onPress={() => void act(() => answerFriend(card.handle, false))} />
      </View>
    ) : card.state === "outgoing" ? (
      <Chip testID={`friend-cancel-${card.handle}`} label={t(lang, "social.friends.cancel")} onPress={() => void plain(() => removeFriend(card.handle))} />
    ) : card.state === "friend" ? (
      <Chip testID={`friend-more-${card.handle}`} label="⋯" accessibilityLabel={t(lang, "social.friends.actions", { handle: card.handle })} onPress={() => openActions(card)} />
    ) : (
      <Chip testID={`friend-add-${card.handle}`} label={t(lang, "social.friends.add")} on onPress={() => void act(() => askFriend(card.handle))} />
    );

  return (
    <ScrollView
      testID="friends"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: palette.sand }}
      contentContainerStyle={{ paddingTop: topInset + 20, paddingBottom: bottomInset + 32, paddingHorizontal: 16, gap: 16 }}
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

          {incoming.length ? (
            <Section title={t(lang, "social.friends.requests")}>
              {incoming.map((c) => <Person key={c.handle} card={c} lang={lang} action={actionsFor(c)} />)}
            </Section>
          ) : null}

          <Section title={t(lang, "social.friends.list")}>
            {friends.length ? friends.map((c) => <Person key={c.handle} card={c} lang={lang} action={actionsFor(c)} />) : <Text style={body}>{t(lang, "social.friends.empty")}</Text>}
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
function Person({ card, lang, action }: { card: FriendCard; lang: UiLang; action: React.ReactNode }) {
  const palette = usePalette();
  return (
    <View testID={`friend-${card.handle}`} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <BitiMascot size={44} lang={lang} outfit={isOutfitId(card.avatar) ? card.avatar : null} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: palette.ink, fontSize: 16, fontWeight: "700" }} numberOfLines={1}>
          {card.display_name || `@${card.handle}`}
        </Text>
        <Text style={{ color: palette.inkSoft, fontSize: 13 }} numberOfLines={1}>
          @{card.handle}
        </Text>
        <Text style={{ color: palette.inkSoft, fontSize: 13 }} numberOfLines={1} accessibilityLabel={`${t(lang, leagueKey(card.league_tier))}, ${tp(lang, "social.friends.streak", card.streak)}`}>
          {t(lang, leagueKey(card.league_tier))} · 🔥 {card.streak}
        </Text>
      </View>
      {action}
    </View>
  );
}
