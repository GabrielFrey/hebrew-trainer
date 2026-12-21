import { router, useFocusEffect } from "expo-router";
import { memo, useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Text, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { BitiMascot } from "@/components/BitiMascot";
import { LeagueBot } from "@/components/LeagueBot";
import { LeagueEvents } from "@/components/LeagueEvents";
import { Sheet } from "@/components/Sheet";
import { Shell } from "@/components/Shell";
import { Card, PrimaryButton } from "@/components/ui";
import { useA11y } from "@/lib/a11y";
import { useAuth } from "@/lib/auth";
import { sendChallenge } from "@/lib/challenges";
import { CHALLENGE_DAYS } from "@/lib/challenges-api";
import { loadBadges, loadEvents } from "@/lib/events";
import type { Badge, BitiEvent } from "@/lib/events-api";
import { answerFriend, askFriend, blockPerson, findFriend } from "@/lib/friends";
import type { FriendCard } from "@/lib/friends-api";
import { t, tp, type UiLang } from "@/lib/i18n";
import { leagueZone, timeLeft } from "@/lib/league-api";
import { useLeagueTier } from "@/lib/league-tier";
import { LEAGUE_HEBREW, LEAGUES, leagueId, leagueKey } from "@/lib/leagues";
import { leftText } from "@/lib/left-text";
import { cachedBoard, loadBoard, rememberResult, rememberXp, seenResult, seenXp, syncStage, loadProfileMore } from "@/lib/me";
import { boardPlaces, courseFlag, resultToShow, ribbonState, tierAfter, xpGain, zoneRows, type Board, type BoardMember } from "@/lib/me-api";
import { isOutfitId } from "@/lib/outfits";
import { askBlock, askReport } from "@/lib/player-actions";
import { sameData } from "@/lib/same";
import { afterDrop } from "@/lib/tab-switch";
import { uiDirection } from "@/lib/ui-language";
import { usePalette, useScheme } from "@/lib/theme";
import { TAB_TOUCH_MIN } from "@/lib/tab-drop";

type Load = { kind: "loading" } | { kind: "ready"; board: Board } | { kind: "problem"; key: string; action: "signup" | "account" | "retry" };

const KNOWN_STAGES = new Set(["starter", "beginner", "elementary", "intermediate", "upper"]);

let eventsCache: { events: BitiEvent[]; badges: Badge[] } = { events: [], badges: [] };
let stageChecked = false;

/**
 * The League tab: this week's league, the ladder of league robots, the standings with promotion and
 * demotion lines from the server, your row pinned when it scrolls away, and the result of a closed week.
 * The screen stays mounted; it loads after the drop settles and re-renders only on new data.
 */
export default function LeaguesTab() {
  const palette = usePalette();
  const { lang } = useAuth();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const localTier = useLeagueTier();
  const cached = cachedBoard();
  const [load, setLoad] = useState<Load>(cached ? { kind: "ready", board: cached } : { kind: "loading" });
  const [extra, setExtra] = useState(eventsCache);
  const [gain, setGain] = useState<{ xp: number; at: number } | null>(null);
  const [result, setResult] = useState<Board["last"]>(null);
  const [member, setMember] = useState<BoardMember | null>(null);
  const [pinned, setPinned] = useState(false);
  const geo = useRef({ table: 0, row: -1, rowH: 56, y: 0, h: 0, head: 0 });

  const refresh = useCallback(async () => {
    const res = await loadBoard();
    if (!res.ok) {
      const p = res.problem;
      const next: Load =
        p === "need_account"
          ? { kind: "problem", key: "social.me.guestBody", action: "signup" }
          : p === "need_profile"
            ? { kind: "problem", key: "social.friends.needProfile", action: "account" }
            : { kind: "problem", key: p === "offline" ? "social.account.offline" : "social.friends.failed", action: "retry" };
      // Offline with a board already on screen: keep showing it.
      setLoad((prev) => (prev.kind === "ready" && p === "offline" ? prev : next));
      return;
    }
    const board = res.value;
    if (!board) return setLoad({ kind: "problem", key: "social.friends.failed", action: "retry" });
    setLoad((prev) => (prev.kind === "ready" && sameData(prev.board, board) ? prev : { kind: "ready", board }));
    const me = board.members.find((m) => m.me);
    if (me) {
      const added = xpGain(await seenXp(), board.week_start, me.xp);
      rememberXp(board.week_start, me.xp);
      if (added > 0) setGain({ xp: added, at: Date.now() });
    }
    const show = resultToShow(board.last, await seenResult());
    if (show) setResult(show);
    const [ev, bd] = await Promise.all([loadEvents(lang), loadBadges(lang)]);
    const nextExtra = { events: ev.ok ? ev.value : eventsCache.events, badges: bd.ok ? bd.value : eventsCache.badges };
    if (!sameData(eventsCache, nextExtra)) {
      eventsCache = nextExtra;
      setExtra(nextExtra);
    }
    if (!stageChecked) {
      stageChecked = true;
      void loadProfileMore().then((more) => syncStage(more?.stage ?? null));
    }
  }, [lang]);

  useFocusEffect(
    useCallback(() => {
      const job = afterDrop(() => void refresh());
      return () => job.cancel();
    }, [refresh]),
  );

  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0);
  const bottomInset = Math.max(insets.bottom, initialWindowMetrics?.insets.bottom ?? 0);
  const checkPinned = useCallback(() => {
    const g = geo.current;
    if (g.row < 0) return setPinned(false);
    const height = g.h || window.height - topInset - 90 - g.head;
    const top = g.table + g.row;
    const visibleBottom = g.y + height - (TAB_TOUCH_MIN + bottomInset + 40);
    const off = top + g.rowH > visibleBottom || top < g.y;
    setPinned((prev) => (prev === off ? prev : off));
  }, [window.height, topInset, bottomInset]);

  const board = load.kind === "ready" ? load.board : null;
  const tier = board?.tier ?? localTier;
  const me = board?.members.find((m) => m.me) ?? null;
  const places = board ? boardPlaces(board.members.length, board.hidden) : null;
  const meRank = me && board && places ? places.ranks[board.members.indexOf(me)] : 0;

  const overlay =
    board?.joined && me && pinned ? (
      <View testID="league-pinned" style={{ borderRadius: 18, backgroundColor: palette.paper, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
        <Row m={me} rank={meRank} count={places?.total ?? 0} up={board.up} down={board.down} lang={lang} gain={gain} onPress={() => undefined} pinned />
      </View>
    ) : null;

  return (
    <Shell
      overlay={overlay}
      header={
        <View
          testID="leagues-top"
          onLayout={(e: LayoutChangeEvent) => {
            geo.current.head = e.nativeEvent.layout.height;
          }}
          style={{ paddingHorizontal: 16, paddingTop: 4, gap: 8, borderBottomWidth: 1, borderBottomColor: palette.sandDeep, width: "100%", maxWidth: 760, alignSelf: "center" }}
        >
          <Header tier={tier} endsAt={board?.ends_at ?? null} lang={lang} />
          <Ribbon tier={tier} lang={lang} />
        </View>
      }
      onScrollY={(y, h) => {
        geo.current.y = y;
        if (h) geo.current.h = h;
        checkPinned();
      }}
    >
      {load.kind === "loading" ? <ActivityIndicator color={palette.indigo} /> : null}
      {load.kind === "problem" ? (
        <Card gap={12} testID="leagues-problem">
          {load.action === "signup" ? <Text style={{ color: palette.ink, fontSize: 18, fontWeight: "800" }}>{t(lang, "social.me.guestTitle")}</Text> : null}
          <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22 }}>{t(lang, load.key)}</Text>
          {load.action === "signup" ? (
            <PrimaryButton testID="leagues-signup" label={t(lang, "social.me.guestButton")} onPress={() => router.push("/account")} />
          ) : load.action === "account" ? (
            <PrimaryButton testID="leagues-to-account" label={t(lang, "social.friends.goAccount")} onPress={() => router.push("/account")} />
          ) : (
            <PrimaryButton testID="leagues-retry" label={t(lang, "social.account.retry")} onPress={() => void refresh()} />
          )}
        </Card>
      ) : null}
      {board && !board.joined ? (
        <Card gap={12} testID="leagues-empty" inner={{ alignItems: "center" }}>
          <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 20, fontWeight: "800", textAlign: "center" }}>
            {t(lang, "social.board.emptyTitle")}
          </Text>
          <Text style={{ color: palette.inkSoft, fontSize: 15, lineHeight: 22, textAlign: "center" }}>{t(lang, "social.board.emptyBody")}</Text>
          <View style={{ alignSelf: "stretch" }}>
            <PrimaryButton testID="leagues-to-lessons" label={t(lang, "social.board.emptyButton")} onPress={() => router.navigate("/learn")} />
          </View>
        </Card>
      ) : null}
      {board?.joined ? (
        <View
          testID="leagues-table"
          onLayout={(e: LayoutChangeEvent) => {
            geo.current.table = e.nativeEvent.layout.y;
            checkPinned();
          }}
        >
          <Card gap={0} padding={10}>
            <Table
              board={board}
              lang={lang}
              gain={gain}
              onMember={setMember}
              onMyRow={(y, h) => {
                geo.current.row = y;
                geo.current.rowH = h;
                checkPinned();
              }}
            />
          </Card>
          <Text style={{ color: palette.inkSoft, fontSize: 13, lineHeight: 19, marginTop: 10, paddingHorizontal: 4 }}>
            {[board.up > 0 ? tp(lang, "social.leagueScreen.ruleUp", board.up) : "", board.down > 0 ? tp(lang, "social.leagueScreen.ruleDown", board.down) : "", t(lang, "social.leagueScreen.ruleTie")].filter(Boolean).join(" ")}
          </Text>
        </View>
      ) : null}
      {board ? <LeagueEvents events={extra.events} badges={extra.badges} /> : null}

      <Sheet visible={!!member} onClose={() => setMember(null)} closeLabel={t(lang, "social.friends.close")} testID="league-member">
        {member ? (
          <MemberInfo
            m={member}
            lang={lang}
            onBlocked={() => {
              setMember(null);
              void refresh();
            }}
          />
        ) : null}
      </Sheet>
      <WeekResult result={result} lang={lang} onClose={() => {
        if (result) rememberResult(result.week_start);
        setResult(null);
      }} />
    </Shell>
  );
}

function Header({ tier, endsAt, lang }: { tier: number; endsAt: string | null; lang: UiLang }) {
  const palette = usePalette();
  const left = endsAt ? timeLeft(endsAt) : null;
  const urgent = !!left && left.days === 0;
  return (
    <View testID="leagues-header" style={{ gap: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
        <Text accessibilityRole="header" testID="leagues" accessibilityLabel={`${t(lang, "social.board.caption")}: ${t(lang, leagueKey(tier))}`} style={{ color: palette.ink, fontSize: 26, fontWeight: "800" }}>
          {t(lang, leagueKey(tier))}
        </Text>
        {lang === "he" ? null : <Text style={{ color: palette.inkSoft, fontSize: 16, writingDirection: "rtl" }}>{LEAGUE_HEBREW[leagueId(tier)]}</Text>}
      </View>
      {left ? (
        <Text testID="leagues-timer" style={{ color: urgent ? palette.pomegranate : palette.inkSoft, fontSize: 14, fontWeight: urgent ? "800" : "600" }}>
          ⏱ {leftText(lang, "social.leagueScreen.endsIn", left)}
        </Text>
      ) : null}
    </View>
  );
}

const ITEM = 72;
const ITEM_CURRENT = 100;

/** All leagues as robots: passed ones in colour, the current one large, the rest grey. Centres itself on the current one. */
const Ribbon = memo(function Ribbon({ tier, lang }: { tier: number; lang: UiLang }) {
  const palette = usePalette();
  const scheme = useScheme();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  // From the language, not I18nManager: the native flag lags behind until the next launch.
  const rtl = uiDirection(lang) === "rtl";
  useEffect(() => {
    if (!width) return;
    // Visual position of the current robot from the left edge; in RTL the ladder runs right to left.
    const before = rtl ? LEAGUES.length - tier : tier - 1;
    const center = 12 + before * (ITEM + 8) + ITEM_CURRENT / 2;
    ref.current?.scrollTo({ x: Math.max(0, center - width / 2), animated: false });
  }, [tier, width, rtl]);
  return (
    <ScrollView
      ref={ref}
      testID="leagues-ribbon"
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      contentContainerStyle={{ paddingHorizontal: 12, gap: 8, alignItems: "flex-end" }}
      style={{ marginHorizontal: -16 }}
    >
      {LEAGUES.map((id, i) => {
        const n = i + 1;
        const state = ribbonState(n, tier);
        const name = t(lang, `social.league.${id}`);
        const size = state === "current" ? ITEM_CURRENT - 12 : 60;
        return (
          <View key={id} testID={`ribbon-${id}`} style={{ width: state === "current" ? ITEM_CURRENT : ITEM, alignItems: "center", gap: 4 }}>
            <LeagueBot
              tier={n}
              size={size}
              locked={state === "locked"}
              alive={state === "current"}
              silhouette={scheme === "dark" ? "#3A4757" : "#C4CCD8"}
              label={t(lang, state === "done" ? "social.board.ribbonDone" : state === "current" ? "social.board.ribbonCurrent" : "social.board.ribbonLocked", { league: name })}
            />
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: state === "locked" ? palette.inkSoft : palette.ink, fontSize: state === "current" ? 14 : 12, fontWeight: state === "current" ? "800" : "600", opacity: state === "locked" ? 0.7 : 1 }}>
              {name}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
});

function Table({ board, lang, gain, onMember, onMyRow }: { board: Board; lang: UiLang; gain: { xp: number; at: number } | null; onMember: (m: BoardMember) => void; onMyRow: (y: number, h: number) => void }) {
  const { ranks, total } = boardPlaces(board.members.length, board.hidden);
  const lines = zoneRows(ranks, total, board.up, board.down);
  return (
    <>
      {board.members.map((m, i) => (
        <View
          key={m.handle}
          onLayout={m.me ? (e: LayoutChangeEvent) => onMyRow(e.nativeEvent.layout.y, e.nativeEvent.layout.height) : undefined}
        >
          {lines.beforeDown === i ? <ZoneLine kind="down" lang={lang} /> : null}
          <Row m={m} rank={ranks[i]} count={total} up={board.up} down={board.down} lang={lang} gain={m.me ? gain : null} onPress={() => (m.me ? undefined : onMember(m))} />
          {lines.afterUp === i ? <ZoneLine kind="up" lang={lang} /> : null}
        </View>
      ))}
    </>
  );
}

function ZoneLine({ kind, lang }: { kind: "up" | "down"; lang: UiLang }) {
  const palette = usePalette();
  const color = kind === "up" ? palette.olive : palette.pomegranate;
  const arrows = kind === "up" ? "▲ ▲ ▲" : "▼ ▼ ▼";
  return (
    <View testID={`zone-${kind}`} accessibilityRole="text" style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 }}>
      <View style={{ flex: 1, height: 2, borderRadius: 1, backgroundColor: color, opacity: 0.5 }} />
      <Text style={{ color, fontSize: 12, fontWeight: "800" }}>
        {arrows} {t(lang, kind === "up" ? "social.board.zoneUp" : "social.board.zoneDown")} {arrows}
      </Text>
      <View style={{ flex: 1, height: 2, borderRadius: 1, backgroundColor: color, opacity: 0.5 }} />
    </View>
  );
}

const Row = memo(function Row({
  m,
  rank,
  count,
  up,
  down,
  lang,
  gain,
  onPress,
  pinned = false,
}: {
  m: BoardMember;
  rank: number;
  count: number;
  up: number;
  down: number;
  lang: UiLang;
  gain: { xp: number; at: number } | null;
  onPress: () => void;
  pinned?: boolean;
}) {
  const palette = usePalette();
  const zone = leagueZone(rank, count, up, down, m.xp);
  const tint = zone === "up" ? palette.olive : zone === "down" ? palette.pomegranate : palette.inkSoft;
  const name = m.me ? t(lang, "social.board.you") : m.display_name || `@${m.handle}`;
  const stage = m.stage && KNOWN_STAGES.has(m.stage) ? t(lang, `level.${m.stage}`) : null;
  const sub = [m.course_id ? courseFlag(m.course_id) : null, stage].filter(Boolean).join(" ");
  return (
    <Pressable
      testID={pinned ? "league-row-pinned" : `league-row-${m.handle}`}
      accessibilityRole={m.me ? undefined : "button"}
      accessibilityLabel={`${rank}. ${name}, ${t(lang, "social.leagueScreen.points", { xp: m.xp })}${zone === "stay" ? "" : ", " + t(lang, `social.leagueScreen.zone.${zone}`)}`}
      onPress={onPress}
      disabled={m.me}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingHorizontal: 8, borderRadius: 14, backgroundColor: m.me ? palette.sandDeep : "transparent" }}
    >
      <Text style={{ width: 26, textAlign: "center", color: tint, fontSize: 16, fontWeight: "800" }}>{rank}</Text>
      <BitiMascot size={38} lang={lang} outfit={isOutfitId(m.avatar) ? m.avatar : null} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: palette.ink, fontSize: 16, fontWeight: m.me ? "800" : "600" }}>
          {name}
        </Text>
        {sub ? (
          <Text numberOfLines={1} style={{ color: palette.inkSoft, fontSize: 12 }}>
            {sub}
          </Text>
        ) : null}
      </View>
      {gain ? <GainBadge key={gain.at} xp={gain.xp} lang={lang} /> : null}
      <Text style={{ color: m.me ? palette.indigo : palette.ink, fontSize: 15, fontWeight: "800" }}>{t(lang, "social.leagueScreen.points", { xp: m.xp })}</Text>
    </Pressable>
  );
});

/** "+N XP" next to your score: fades in, holds, fades out. Runs on the UI thread. */
function GainBadge({ xp, lang }: { xp: number; lang: UiLang }) {
  const palette = usePalette();
  const { reduceMotion } = useA11y();
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = reduceMotion
      ? withSequence(withTiming(1, { duration: 0 }), withDelay(2600, withTiming(0, { duration: 0 })))
      : withSequence(withTiming(1, { duration: 280 }), withDelay(2400, withTiming(0, { duration: 420 })));
  }, [v, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (1 - v.value) * 8 }, { scale: 0.9 + 0.1 * v.value }] }));
  return (
    <Animated.View testID="league-gain" style={[{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: palette.olive }, style]}>
      <Text style={{ color: palette.paper, fontSize: 12, fontWeight: "800" }}>{t(lang, "social.board.xpGain", { xp })}</Text>
    </Animated.View>
  );
}

function MemberInfo({ m, lang, onBlocked }: { m: BoardMember; lang: UiLang; onBlocked: () => void }) {
  const palette = usePalette();
  const [card, setCard] = useState<FriendCard | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void findFriend(m.handle).then((res) => {
      if (live && res.ok) setCard(res.value);
    });
    return () => {
      live = false;
    };
  }, [m.handle]);
  const stage = m.stage && KNOWN_STAGES.has(m.stage) ? t(lang, `level.${m.stage}`) : null;
  const state = card?.state ?? "none";

  async function add() {
    setBusy(true);
    const res = state === "incoming" ? await answerFriend(m.handle, true) : await askFriend(m.handle);
    setBusy(false);
    if (res.ok) {
      // The button turns into "Request sent" / "You are friends"; no second note.
      setCard(res.value ?? (card ? { ...card, state: state === "incoming" ? "friend" : "outgoing" } : null));
      setNote(null);
    } else setNote(t(lang, res.problem === "offline" ? "social.account.offline" : "social.friends.failed"));
  }

  async function block() {
    setBusy(true);
    const res = await blockPerson(m.handle);
    setBusy(false);
    if (res.ok) onBlocked();
    else setNote(t(lang, res.problem === "offline" ? "social.account.offline" : "social.friends.failed"));
  }

  function challenge() {
    Alert.alert(t(lang, "social.challenge.pickTitle", { handle: m.handle }), t(lang, "social.challenge.pickBody"), [
      ...CHALLENGE_DAYS.map((days) => ({
        text: tp(lang, "social.challenge.days", days),
        onPress: () => {
          setBusy(true);
          void sendChallenge(m.handle, days).then((res) => {
            setBusy(false);
            setNote(t(lang, res.ok ? "social.board.challengeSent" : res.key));
          });
        },
      })),
      { text: t(lang, "social.friends.close"), style: "cancel" as const },
    ]);
  }

  return (
    <View style={{ alignItems: "center", gap: 8 }}>
      <BitiMascot size={96} lang={lang} outfit={isOutfitId(m.avatar) ? m.avatar : null} />
      <Text style={{ color: palette.ink, fontSize: 20, fontWeight: "800" }}>{m.display_name || `@${m.handle}`}</Text>
      <Text style={{ color: palette.inkSoft, fontSize: 15 }}>
        {[`@${m.handle}`, m.course_id ? courseFlag(m.course_id) : null, stage ? t(lang, "social.board.stage", { stage }) : null].filter(Boolean).join(" · ")}
      </Text>
      <Text style={{ color: palette.indigo, fontSize: 15, fontWeight: "700" }}>{t(lang, "social.leagueScreen.points", { xp: m.xp })}</Text>
      {card && card.streak > 0 ? <Text style={{ color: palette.inkSoft, fontSize: 14 }}>🔥 {tp(lang, "social.friends.streak", card.streak)}</Text> : null}
      <View accessibilityLabel={t(lang, "social.board.memberActions", { handle: m.handle })} style={{ flexDirection: "row", gap: 10, alignSelf: "stretch", marginTop: 6 }}>
        <View style={{ flex: 1 }}>
          {state === "friend" ? (
            <Text style={{ color: palette.olive, fontSize: 15, fontWeight: "700", textAlign: "center", paddingVertical: 14 }}>{t(lang, "social.friends.already")}</Text>
          ) : state === "outgoing" ? (
            <Text style={{ color: palette.inkSoft, fontSize: 15, fontWeight: "700", textAlign: "center", paddingVertical: 14 }}>{t(lang, "social.friends.sent")}</Text>
          ) : (
            <PrimaryButton testID="member-add" label={t(lang, state === "incoming" ? "social.friends.accept" : "social.board.addFriend")} disabled={busy} onPress={() => void add()} fontSize={15} height={48} />
          )}
        </View>
        <View style={{ flex: 1 }}>
          <PrimaryButton testID="member-challenge" tone="gold" label={t(lang, "social.board.challenge")} disabled={busy} onPress={challenge} fontSize={15} height={48} />
        </View>
      </View>
      {note ? (
        <Text testID="member-note" accessibilityLiveRegion="polite" style={{ color: palette.inkSoft, fontSize: 14, textAlign: "center" }}>
          {note}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 24 }}>
        <Pressable testID="member-report" accessibilityRole="button" disabled={busy} onPress={() => askReport(lang, m.handle, (n) => setNote(t(lang, n.key)))} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
          <Text style={{ color: palette.inkSoft, fontSize: 15, fontWeight: "600" }}>{t(lang, "social.report.button")}</Text>
        </Pressable>
        <Pressable testID="member-block" accessibilityRole="button" disabled={busy} onPress={() => askBlock(lang, m.handle, () => void block())} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
          <Text style={{ color: palette.pomegranate, fontSize: 15, fontWeight: "600" }}>{t(lang, "social.friends.block")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Once per closed week: up, stayed or down, the place, and the robot of the league you are in now. */
function WeekResult({ result, lang, onClose }: { result: Board["last"]; lang: UiLang; onClose: () => void }) {
  const palette = usePalette();
  if (!result) return null;
  const now = tierAfter(result);
  const color = result.result === "up" ? palette.olive : result.result === "down" ? palette.pomegranate : palette.indigo;
  const title = result.result === "up" ? "social.board.resultUp" : result.result === "down" ? "social.board.resultDown" : "social.board.resultStay";
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(8,14,24,0.5)", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <View testID="league-result" style={{ width: "100%", maxWidth: 420, borderRadius: 28, backgroundColor: palette.paper, padding: 24, alignItems: "center", gap: 12 }}>
          <LeagueBot tier={now} size={150} alive label={t(lang, leagueKey(now))} />
          <Text accessibilityRole="header" style={{ color, fontSize: 24, fontWeight: "800", textAlign: "center" }}>
            {t(lang, title)}
          </Text>
          <Text style={{ color: palette.inkSoft, fontSize: 16, lineHeight: 23, textAlign: "center" }}>
            {t(lang, "social.board.resultBody", { rank: result.rank, league: t(lang, leagueKey(now)) })}
          </Text>
          <View style={{ alignSelf: "stretch" }}>
            <PrimaryButton testID="league-result-ok" label={t(lang, "social.board.resultOk")} onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
