import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  boxesOverlap,
  connectorSegments,
  labelBox,
  labelWidthFor,
  layoutPath,
  nodeBox,
  wrapLines,
  type PathLayoutItem,
} from "../../../apps/mobile/lib/path-layout.ts";
import { PATH_SUBTITLES } from "../../../apps/mobile/lib/path-subtitles.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const mobile = join(root, "apps/mobile");

function read(rel: string): string {
  return readFileSync(join(mobile, rel), "utf8");
}

const published = JSON.parse(read("content/published.json")) as {
  lessons: Array<{ slug: string; title: Record<string, string> }>;
};
const curriculum = JSON.parse(read("content/curriculum.json")) as {
  stages: Array<{ lessons: Array<{ title: Record<string, string> }> }>;
};

const titles: Record<string, string[]> = { ru: [], uk: [], he: [], es: [], fr: [], en: [] };
for (const lesson of published.lessons) {
  for (const lang of Object.keys(titles)) if (lesson.title[lang]) titles[lang].push(lesson.title[lang]);
}
for (const stage of curriculum.stages) {
  for (const lesson of stage.lessons) {
    for (const lang of Object.keys(titles)) if (lesson.title?.[lang]) titles[lang].push(lesson.title[lang]);
  }
}

/** Phone content width after the shell's 16px side padding. */
const TRAILS = [
  ["se", 375 - 32],
  ["plus", 430 - 32],
  ["narrow", 320 - 32],
  ["duo", 540 - 32],
] as const;

test("russian and ukrainian titles fit on two lines, other languages on three", () => {
  for (const [, width] of TRAILS) {
    const label = labelWidthFor(width);
    for (const text of titles.ru) assert.ok(wrapLines(text, label) <= 2, `ru ${width} ${text}`);
    for (const text of titles.uk) assert.ok(wrapLines(text, label) <= 2, `uk ${width} ${text}`);
    for (const lang of ["en", "he", "es", "fr"] as const) {
      for (const text of titles[lang]) assert.ok(wrapLines(text, label) <= 3, `${lang} ${width} ${text}`);
    }
  }
});

function trailOf(lang: "ru" | "uk" | "he" | "fr" | "es", width: number, rtl = false) {
  const pool = titles[lang].slice().sort((a, b) => [...b].length - [...a].length);
  const items: PathLayoutItem[] = pool.slice(0, 8).map((title, index) => ({
    id: `${lang}-${index}`,
    title,
    subtitle: index === 2 ? (lang === "ru" ? "Точка в букве и курсив" : "A short note") : undefined,
    status: index === 0 ? (lang === "ru" ? "Здесь" : lang === "uk" ? "Тут" : "Here") : undefined,
    current: index === 0,
    gate: index === 7,
  }));
  return layoutPath(items, width, rtl);
}

test("wrapped labels, the status line and the mascot do not overlap", () => {
  for (const lang of ["ru", "uk", "he", "fr", "es"] as const) {
    for (const [, width] of TRAILS) {
      const layout = trailOf(lang, width, lang === "he");
      const boxes = layout.nodes.map(nodeBox);
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          assert.equal(boxesOverlap(boxes[i], boxes[j], 2), false, `${lang} ${width} ${i} overlaps ${j}`);
        }
      }
      for (const points of connectorSegments(layout)) {
        for (const [x, y] of points) {
          for (const node of layout.nodes) {
            const label = labelBox(node);
            const inside = x > label.x + 2 && x < label.x + label.w - 2 && y > label.y + 2 && y < label.y + label.h - 2;
            assert.equal(inside, false, `${lang} line through ${node.id}`);
          }
        }
      }
      assert.ok(layout.nodes[0].height > layout.nodes[1].height, "the current node reserves the mascot and the status");
    }
  }
});

test("a jargon subtitle keeps the label within three lines", () => {
  const label = labelWidthFor(320 - 32);
  const bySlug = new Map(published.lessons.map((lesson) => [lesson.slug, lesson.title]));
  for (const [slug, row] of Object.entries(PATH_SUBTITLES)) {
    const title = bySlug.get(slug);
    assert.ok(title, slug);
    for (const [lang, text] of Object.entries(row)) {
      const lines = wrapLines(title[lang] || title.en, label) + wrapLines(text, label);
      assert.ok(lines <= 3, `${lang} ${slug} ${lines}`);
      if (lang === "ru" || lang === "uk") assert.equal(wrapLines(text, label), 1, `${lang} ${text}`);
    }
  }
});

test("hebrew flips the trail to the other side", () => {
  const ltr = trailOf("ru", 360, false);
  const rtl = trailOf("ru", 360, true);
  assert.ok(ltr.nodes[0].x < ltr.width / 2);
  assert.ok(rtl.nodes[0].x > rtl.width / 2);
});

test("the path does not ellipsize labels and the header is a glass pill", () => {
  const path = read("components/LearningPath.tsx");
  const shell = read("components/Shell.tsx");
  assert.match(path, /layoutPath/);
  assert.doesNotMatch(path, /numberOfLines/);
  assert.match(shell, /testID="app-header"/);
  assert.match(shell, /GlassSurface/);
  assert.doesNotMatch(shell, /mobile-chrome[\s\S]{0,180}borderBottomWidth/);
});

test("mascots stand on the free side, about one per three lessons, clear of lessons, labels and the line", async () => {
  const { mascotSlots, mascotBox, pathNodeBoxes, MASCOT_EVERY } = await import("../../../apps/mobile/lib/path-layout.ts");
  let placed = 0;
  for (const lang of ["ru", "uk", "he", "fr", "es"] as const) {
    for (const [, width] of TRAILS) {
      const layout = trailOf(lang, width, lang === "he");
      const slots = mascotSlots(layout);
      placed += slots.length;
      assert.ok(slots.length <= Math.ceil(layout.nodes.length / MASCOT_EVERY), `${lang} ${width} too many`);
      const line = connectorSegments(layout).flat();
      for (const slot of slots) {
        const box = mascotBox(slot);
        assert.ok(box.x >= 0 && box.x + box.w <= layout.width, `${lang} ${width} inside the trail`);
        for (const node of layout.nodes) for (const b of pathNodeBoxes(node)) assert.equal(boxesOverlap(box, b, 2), false, `${lang} ${width} ${slot.id} on ${node.id}`);
        for (const [x, y] of line) assert.equal(x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h, false, `${lang} ${width} ${slot.id} on the line`);
        const node = layout.nodes.find((n) => n.id === slot.id)!;
        assert.equal(slot.x > layout.width / 2, node.x < layout.width / 2, "opposite side of its lesson");
        assert.equal(slot.faceLeft, node.x > layout.width / 2, "faces its lesson");
      }
      assert.deepEqual(mascotSlots(layout, 3, new Set(layout.nodes.map((n) => n.id))), [], "skipped lessons get none");
    }
  }
  assert.ok(placed > 0, "phones of every width get some mascots");
});

test("path mascots move only on screen and stay out of VoiceOver", async () => {
  const { inView } = await import("../../../apps/mobile/lib/path-viewport.ts");
  assert.equal(inView(100, 76, 800), true);
  assert.equal(inView(-70, 76, 800), true, "partly above the top");
  assert.equal(inView(-80, 76, 800), false, "scrolled away above");
  assert.equal(inView(800, 76, 800), false, "below the screen");
  assert.equal(inView(100, 0, 800), false, "not laid out yet");
  const biti = read("components/PathBiti.tsx");
  assert.match(biti, /accessibilityElementsHidden/);
  assert.match(biti, /importantForAccessibility="no-hide-descendants"/);
  assert.match(biti, /still=\{!visible\}/);
  assert.match(read("components/AnimatedBiti.tsx"), /const onScreen = useIsFocused\(\) && !still;/);
  assert.match(read("app/(tabs)/learn.tsx"), /<Shell onScrollY=\{pathScrolled\}>/);
});
