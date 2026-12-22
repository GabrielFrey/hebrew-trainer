import { router } from "expo-router";
import { type ComponentRef, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFromLeft } from "@/lib/from-left";
import { AnimatedBiti } from "@/components/AnimatedBiti";
import { PathBiti } from "@/components/PathBiti";
import { GlassProgress } from "@/components/ui";
import { GlassSurface } from "@/lib/glass";
import { useShellContentTop, useShellScroll } from "@/components/Shell";
import Svg, { Path } from "@/components/svg";
import type { PathNode, PathStage, UiLang } from "@/lib/api";
import { isolateHebrew } from "@/lib/bidi";
import { loc, t, tp } from "@/lib/i18n";
import { unlockedOutfits } from "@/lib/outfits";
import { dressMascots } from "@/lib/path-dress";
import { markFirstScreen } from "@/lib/launch";
import { bandLine, drawnRange, inRange, lineBands, layoutPath, mascotSlots, type PathLayoutItem, type PathRange } from "@/lib/path-layout";
import { onPathMove, pathPosition } from "@/lib/path-viewport";
import { useWordsInMemory } from "@/lib/words-in-memory";
import { PATH_SUBTITLES } from "@/lib/path-subtitles";
import { lessonColumns } from "@/lib/fold-posture";
import { useGlassTokens, usePalette } from "@/lib/theme";
import { useFoldPosture } from "@/lib/use-fold";

type NodeState = "locked" | "available" | "current" | "completed";

function nodeState(node: PathNode, currentSlug: string | null): NodeState {
  if (node.completed) return "completed";
  if (!node.unlocked || node.status === "planned") return "locked";
  if (node.slug === currentSlug) return "current";
  return "available";
}

function nodeWord(node: PathNode, currentSlug: string | null, lang: UiLang): string {
  const state = nodeState(node, currentSlug);
  const gate = node.kind === "checkpoint" || node.kind === "boss" || node.kind === "legendary";
  if (node.kind === "exam") {
    if (state === "completed") return t(lang, "exam.passed");
    return node.exam_scope === "level" ? t(lang, "exam.levelBadge") : t(lang, "exam.badge");
  }
  if (state === "completed") return t(lang, "path.completed");
  if (state === "current") return t(lang, "path.current");
  if (state === "available") return t(lang, gate ? "path.testOut" : "path.available");
  return t(lang, "path.locked");
}

export function LearningPath({
  stages,
  currentSlug,
  lang,
}: {
  stages: PathStage[];
  currentSlug: string | null;
  lang: UiLang;
}) {
  const palette = usePalette();
  const glass = useGlassTokens();
  const posture = useFoldPosture();
  // From the language: the native flag lags behind until the next launch.
  const rtl = lang === "he";
  const fromLeft = useFromLeft();
  const scroll = useShellScroll();
  const contentTop = useShellContentTop();
  const { width: screenW, height: screenH, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const trailWidth = Math.max(280, Math.min(screenW - 32 - insets.left - insets.right, 560));
  const [forced, setForced] = useState<Record<string, boolean>>({});
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const containsCurrent = (stage: PathStage) =>
    Boolean(currentSlug && (stage.nodes.some((n) => n.slug === currentSlug) || stage.checkpoint?.slug === currentSlug));
  const expanded = (stage: PathStage) => forced[stage.id] ?? containsCurrent(stage);
  // Only the lessons near the screen are drawn (a stage can hold 500). The rest is empty space of the right height.
  const [ranges, setRanges] = useState<Record<string, PathRange>>({});
  // Trail mascots wear outfits the learner has unlocked; the count is read again after each finished lesson.
  const words = useWordsInMemory(currentSlug);
  const outfits = useMemo(() => unlockedOutfits(words), [words]);
  const layout = useMemo(() => {
    let dressed = 0;
    return stages.map((stage) => {
      const all = [...stage.nodes, stage.checkpoint].filter(Boolean);
      const items = expanded(stage) ? all : [];
      const specs: PathLayoutItem[] = items.map((node) => ({
        id: node.slug,
        title: loc(node.title, lang),
        subtitle: PATH_SUBTITLES[node.slug]?.[lang] || PATH_SUBTITLES[node.slug]?.en,
        status: node.kind === "exam" || node.slug === currentSlug ? nodeWord(node, currentSlug, lang) : undefined,
        current: node.slug === currentSlug,
        gate: node.kind === "checkpoint" || node.kind === "boss" || node.kind === "legendary",
        measured: measured[node.slug],
      }));
      const trail = layoutPath(specs, trailWidth, rtl, fontScale);
      // The current lesson already has Biti above it.
      const mascots = dressMascots(mascotSlots(trail, undefined, new Set(currentSlug ? [currentSlug] : [])), outfits, dressed);
      dressed += mascots.length;
      const height = items.length ? trail.height + (stage.planned_count ? 28 : 0) : 0;
      return { stage, items, height, trail, mascots };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stages, forced, measured, currentSlug, lang, trailWidth, rtl, fontScale, outfits]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const trails = useRef(new Map<string, ComponentRef<typeof View>>());
  /** Top of each open trail in the scrolled content. */
  const tops = useRef(new Map<string, number>());
  const arrivedAt = useRef<string | null>(null);

  const currentPlace = useCallback(() => {
    for (const block of layoutRef.current) {
      const node = block.trail.nodes.find((n) => n.id === currentSlug);
      if (node) return { stage: block.stage.id, y: node.y };
    }
    return null;
  }, [currentSlug]);

  const updateRanges = useCallback(
    (y: number) => {
      setRanges((prev) => {
        let next = prev;
        for (const [id, top] of tops.current) {
          const range = drawnRange(y - top, screenH);
          const was = prev[id];
          if (was && was.from === range.from && was.to === range.to) continue;
          if (next === prev) next = { ...prev };
          next[id] = range;
        }
        return next;
      });
    },
    [screenH],
  );

  /** Brings the current lesson into view, once per lesson. Far away it jumps: a glide would draw every lesson between. */
  const showCurrent = useCallback((): number | null => {
    if (arrivedAt.current === currentSlug) return null;
    const place = currentPlace();
    const top = place ? tops.current.get(place.stage) : undefined;
    if (!place || top === undefined || !scroll?.current) return null;
    const first = arrivedAt.current === null;
    arrivedAt.current = currentSlug;
    const target = Math.max(0, top + place.y - screenH / 3);
    const near = Math.abs(target - pathPosition().y) < screenH * 2;
    scroll.current.scrollTo({ y: target, animated: near && !first });
    return near && !first ? null : target;
  }, [currentPlace, currentSlug, screenH, scroll]);

  const measureTrails = useCallback(() => {
    // Both places are read together, so a scroll that is under way (or not reported yet) cancels out.
    let origin: number | null = null;
    contentTop?.current?.measureInWindow((_x, y) => {
      origin = y;
    });
    for (const [id, view] of trails.current) {
      view.measureInWindow((_x, y) => {
        if (origin === null || !Number.isFinite(y - origin)) return;
        tops.current.set(id, y - origin);
        const jumped = showCurrent();
        updateRanges(jumped ?? pathPosition().y);
        markFirstScreen();
      });
    }
  }, [contentTop, showCurrent, updateRanges]);

  // A folded stage has no place; when it opens again it is measured anew.
  useEffect(() => {
    for (const block of layout) if (!block.items.length) tops.current.delete(block.stage.id);
  }, [layout]);
  useEffect(() => onPathMove(() => updateRanges(pathPosition().y)), [updateRanges]);
  useEffect(() => {
    showCurrent();
  }, [showCurrent]);
  // Nothing to scroll to (every stage folded, or the board of an unfolded phone): the screen is ready as it is.
  useEffect(() => {
    if (!currentPlace() || posture === "landscape" || posture === "portrait") markFirstScreen();
  }, [currentPlace, posture]);

  /** A label taller than its estimate pushes the rest down; anything shorter already has its room. */
  const onNodeHeight = useCallback((slug: string, height: number) => {
    const box = layoutRef.current.flatMap((block) => block.trail.nodes).find((n) => n.id === slug);
    if (!box || height <= box.height + 1) return;
    setMeasured((prev) => ({ ...prev, [slug]: height }));
  }, []);

  if (posture === "landscape" || posture === "portrait") {
    return <DuoBoard stages={stages} currentSlug={currentSlug} lang={lang} columns={lessonColumns(posture)} />;
  }

  return (
    <View testID="path-trail" onLayout={measureTrails} style={{ gap: 18 }}>
      {layout.map(({ stage, items, height, trail, mascots }) => {
        const near = trail.nodes.find((n) => n.id === currentSlug);
        const range = ranges[stage.id] ?? drawnRange(near ? near.y - screenH / 3 : 0, screenH);
        const done = stage.progress.completed;
        const total = Math.max(1, stage.progress.published);
        const pct = Math.round((done / total) * 100);
        const openTrail = expanded(stage);
        const count = stage.nodes.length + (stage.checkpoint ? 1 : 0);
        const opener = stage.opens_after ? stages.find((row) => row.id === stage.opens_after) : undefined;
        return (
          <View key={stage.id} testID={`stage-${stage.id}`} onLayout={measureTrails}>
            <GlassSurface testID={`stage-header-${stage.id}`} variant="content" style={{ borderRadius: 24 }}>
            <View style={{ padding: 16, gap: 4 }}>
              <Text style={{ color: palette.inkSoft, fontSize: 13, fontWeight: "600", letterSpacing: 0.4, textTransform: "uppercase" }}>
                {stage.section ? t(lang, "path.section") : stage.ulpan} · {stage.cefr}
              </Text>
              <Text style={{ color: palette.ink, fontSize: 22, fontWeight: "700" }}>{loc(stage.title, lang)}</Text>
              {stage.plus ? (
                <Pressable testID={`plus-badge-${stage.id}`} accessibilityRole="button" onPress={() => router.push("/plus")} style={{ alignSelf: "flex-start", backgroundColor: palette.gold, borderRadius: 999, minHeight: 44, justifyContent: "center", paddingHorizontal: 16 }}>
                  <Text style={{ color: palette.ink, fontSize: 13, fontWeight: "700" }}>{t(lang, "plus.badge")}</Text>
                </Pressable>
              ) : null}
              <Text style={{ color: palette.inkSoft, fontSize: 18 }} {...({ lang: "he" } as object)}>
                {stage.title.he}
              </Text>
              <Text style={{ color: palette.inkSoft, marginTop: 6 }}>
                {done}/{stage.progress.published} · {pct}%
                {stage.badge ? ` · ♛ ${t(lang, "path.badge")}` : ""}
              </Text>
              {stage.section && stage.opens_after ? (
                <Text style={{ color: palette.inkSoft }}>
                  {t(lang, "path.opensAfter", { stage: loc(opener?.title, lang) || stage.opens_after })}
                </Text>
              ) : null}
              <View style={{ marginTop: 10 }}>
                <GlassProgress pct={pct} height={8} />
              </View>
              <Pressable
                testID={`stage-toggle-${stage.id}`}
                accessibilityRole="button"
                accessibilityLabel={openTrail ? t(lang, "path.hideLessons") : t(lang, "path.showLessons", { count })}
                onPress={() => setForced((prev) => ({ ...prev, [stage.id]: !openTrail }))}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={{ color: palette.indigo, fontWeight: "600" }}>
                  {openTrail ? t(lang, "path.hideLessons") : t(lang, "path.showLessons", { count })}
                </Text>
              </Pressable>
            </View>
            </GlassSurface>
            <View
              ref={(view) => {
                if (view && openTrail) trails.current.set(stage.id, view);
                else trails.current.delete(stage.id);
              }}
              collapsable={false}
              onLayout={measureTrails}
              style={{ height, marginTop: openTrail ? 8 : 0 }}
            >
              {/* The line is drawn in bands of LINE_BAND points: one SVG as tall as a long stage (up to ~100 000 pt)
                  is far over the largest layer iOS can draw, so the trail flickered empty while scrolling. */}
              {lineBands(height).filter((band) => inRange(range, band.top, band.height)).map((band) => (
                <Svg
                  key={band.top}
                  width={trailWidth}
                  height={band.height}
                  viewBox={`0 ${band.top} ${trailWidth} ${band.height}`}
                  style={{ position: "absolute", [fromLeft]: 0, top: band.top }}
                  pointerEvents="none"
                >
                  <Path
                    d={bandLine(trail, band)}
                    fill="none"
                    stroke={glass.pathBase}
                    strokeWidth={4}
                    strokeLinecap="round"
                    strokeDasharray={stage.open ? undefined : "10 12"}
                  />
                </Svg>
              ))}
              {items.map((node, i) => {
                const box = trail.nodes[i];
                if (!box || !inRange(range, box.top, box.height)) return null;
                return (
                  <TrailItem
                    key={node.slug}
                    node={node}
                    current={node.slug === currentSlug}
                    lang={lang}
                    side={fromLeft}
                    start={box.x - box.labelWidth / 2}
                    top={box.top}
                    width={box.labelWidth}
                    onHeight={onNodeHeight}
                  />
                );
              })}
              {mascots.filter((slot) => inRange(range, slot.y - slot.size / 2, slot.size)).map((slot) => (
                <PathBiti key={`biti-${slot.id}`} slot={slot} lang={lang} side={fromLeft} trailWidth={trail.width} />
              ))}
              {stage.planned_count > 0 ? (
                <Text style={{ position: "absolute", bottom: 4, alignSelf: "center", color: palette.inkSoft, fontSize: 13 }}>
                  ··· {tp(lang, "path.morePlanned", stage.planned_count)}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** One lesson at its place on the trail. Memoised: a scroll adds and removes lessons without drawing the others again. */
const TrailItem = memo(function TrailItem({
  node,
  current,
  lang,
  side,
  start,
  top,
  width,
  onHeight,
}: {
  node: PathNode;
  current: boolean;
  lang: UiLang;
  side: "left" | "right";
  start: number;
  top: number;
  width: number;
  onHeight: (slug: string, height: number) => void;
}) {
  return (
    <View
      onLayout={(event) => onHeight(node.slug, Math.ceil(event.nativeEvent.layout.height))}
      style={{ position: "absolute", [side]: start, top, width, alignItems: "center", zIndex: 1 }}
    >
      <TrailNode node={node} currentSlug={current ? node.slug : null} lang={lang} />
    </View>
  );
});

function DuoBoard({
  stages,
  currentSlug,
  lang,
  columns,
}: {
  stages: PathStage[];
  currentSlug: string | null;
  lang: UiLang;
  columns: number;
}) {
  const palette = usePalette();
  const glass = useGlassTokens();
  const flat = stages.flatMap((stage) => [...stage.nodes, stage.checkpoint].filter(Boolean));
  const current = flat.find((node) => node.slug === currentSlug) || flat.find((node) => node.unlocked && !node.completed) || flat[0];
  const home = stages.find((stage) => stage.nodes.some((node) => node.slug === current?.slug) || stage.checkpoint?.slug === current?.slug);
  const [stageId, setStageId] = useState(home?.id || stages[0]?.id || "");
  const stage = stages.find((row) => row.id === stageId) || stages[0];
  const lessons = stage ? [...stage.nodes, stage.checkpoint].filter(Boolean) : [];
  const basis = columns >= 4 ? "22%" : "47%";
  return (
    <View testID="path-board" style={{ gap: 16 }}>
      {current ? (
        <Pressable
          testID="path-hero"
          accessibilityRole="button"
          accessibilityLabel={`${loc(current.title, lang)} ${t(lang, "lesson.continue")}`}
          onPress={() => current.unlocked !== false && router.push(`/learn/${current.slug}`)}
          style={{ minHeight: 200, borderRadius: 28, backgroundColor: palette.olive, padding: 22, gap: 10, justifyContent: "flex-end" }}
        >
          <AnimatedBiti size={72} mood="idle" lang={lang} state="idle" />
          <Text style={{ color: palette.paper, fontSize: 13, fontWeight: "700" }}>{t(lang, "path.current")}</Text>
          <Text style={{ color: palette.paper, fontSize: 32, lineHeight: 40, fontWeight: "700" }}>{isolateHebrew(loc(current.title, lang))}</Text>
          <Text style={{ color: palette.paper, fontSize: 18, fontWeight: "700" }}>{t(lang, "lesson.continue")}</Text>
        </Pressable>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 2 }}>
        {stages.map((row) => {
          const selected = row.id === stage?.id;
          return (
            <Pressable
              key={row.id}
              testID={`stage-chip-${row.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setStageId(row.id)}
              style={{ minHeight: 64, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, justifyContent: "center", backgroundColor: selected ? palette.correctBg : palette.paper, borderWidth: 2, borderColor: selected ? palette.olive : palette.line }}
            >
              <Text style={{ color: palette.ink, fontWeight: "700" }}>{isolateHebrew(loc(row.title, lang))}</Text>
              <Text style={{ color: palette.inkSoft, fontSize: 13 }}>{row.ulpan} · {row.cefr}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {lessons.map((node) => {
          const state = nodeState(node, currentSlug);
          const open = state !== "locked";
          return (
            <Pressable
              key={node.slug}
              testID={`path-${node.slug}`}
              accessibilityRole="button"
              accessibilityState={{ disabled: !open }}
              disabled={!open}
              onPress={() => open && router.push(`/learn/${node.slug}`)}
              style={{ flexBasis: basis, flexGrow: 1, minHeight: 108, borderRadius: 22, padding: 14, justifyContent: "space-between", backgroundColor: palette.paper, borderWidth: 2, borderColor: state === "current" ? palette.olive : state === "completed" ? palette.gold : palette.line }}
            >
              <Text style={{ color: open ? palette.ink : palette.inkSoft, fontSize: 16, lineHeight: 22, fontWeight: "700" }}>{isolateHebrew(loc(node.title, lang))}</Text>
              <Text style={{ color: state === "current" ? palette.olive : palette.inkSoft, fontWeight: "600" }}>{nodeWord(node, currentSlug, lang)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function TrailNode({
  node,
  currentSlug,
  lang,
}: {
  node: PathNode;
  currentSlug: string | null;
  lang: UiLang;
}) {
  const palette = usePalette();
  const glass = useGlassTokens();
  const state = nodeState(node, currentSlug);
  const gate = node.kind === "checkpoint" || node.kind === "boss" || node.kind === "legendary";
  const open = state !== "locked";
  const exam = node.kind === "exam";
  const word = nodeWord(node, currentSlug, lang);
  const subtitle = PATH_SUBTITLES[node.slug]?.[lang] || PATH_SUBTITLES[node.slug]?.en;
  // Colour rule: olive = the next thing to do, gold = achieved / tests, indigo = open, grey = locked. Rust is kept for errors.
  const border = state === "completed" ? palette.gold : state === "current" ? palette.olive : state === "available" ? (exam || gate ? palette.gold : palette.indigo) : glass.pathBase;
  const fill = state === "current" ? palette.olive : open ? glass.cardFill : glass.trackBg;
  return (
    <View style={{ width: "100%", alignItems: "center" }}>
      {state === "current" ? <AnimatedBiti size={48} mood="idle" lang={lang} state="idle" /> : null}
      <Pressable
        testID={`path-${node.slug}`}
        accessibilityRole="button"
        accessibilityState={{ disabled: !open }}
        accessibilityLabel={`${loc(node.title, lang)} ${word}`}
        disabled={!open}
        onPress={() => open && router.push(`/learn/${node.slug}`)}
        style={{
          width: gate ? 76 : 64,
          height: gate ? 76 : 64,
          borderRadius: 999,
          borderWidth: 4,
          borderColor: border,
          backgroundColor: fill,
          borderBottomWidth: 7,
          shadowColor: state === "current" ? glass.mintGlow : "#000",
          shadowOpacity: state === "current" ? 0.6 : 0.25,
          shadowRadius: state === "current" ? 14 : 8,
          shadowOffset: { width: 0, height: state === "current" ? 0 : 4 },
          elevation: open ? 4 : 0,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: state === "current" ? glass.mintText : palette.ink, fontSize: 22, fontWeight: "700" }}>
          {(exam || gate) && state !== "completed" ? "🏆" : state === "completed" ? "✓" : state === "locked" ? "🔒" : "★"}
        </Text>
      </Pressable>
      <Text style={{ textAlign: "center", fontSize: 13, lineHeight: 18, color: open ? palette.ink : palette.inkSoft, marginTop: 6, fontWeight: state === "current" ? "700" : "500", alignSelf: "stretch" }}>
        {isolateHebrew(loc(node.title, lang))}
      </Text>
      {subtitle ? (
        <Text style={{ textAlign: "center", fontSize: 12, lineHeight: 18, color: palette.inkSoft, alignSelf: "stretch" }}>{isolateHebrew(subtitle)}</Text>
      ) : null}
      {exam || state === "current" ? (
        <Text testID={exam ? `exam-badge-${node.slug}` : undefined} style={{ textAlign: "center", fontSize: 13, lineHeight: 18, color: exam ? palette.gold : palette.olive, fontWeight: "700", alignSelf: "stretch" }}>{word}</Text>
      ) : null}
    </View>
  );
}
