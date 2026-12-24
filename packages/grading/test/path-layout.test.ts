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

test("path mascots wear the learner's unlocked outfits, never a locked one, and every second holds a gift", async () => {
  const { dressMascots, nextCheer, CHEER_COUNT } = await import("../../../apps/mobile/lib/path-dress.ts");
  const { unlockedOutfits } = await import("../../../apps/mobile/lib/outfits.ts");
  const slots = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, x: 40, y: 100 * i, size: 64, mood: "idle" as const, faceLeft: false }));
  assert.ok(dressMascots(slots, []).every((m) => m.outfit === null), "nothing unlocked: plain Biti");
  const few = unlockedOutfits(120);
  const dressed = dressMascots(slots, few);
  assert.ok(dressed.every((m) => m.outfit === null || few.includes(m.outfit)), "only unlocked outfits");
  assert.ok(dressed.some((m) => m.outfit === null), "few unlocked: some go without a main outfit");
  assert.deepEqual(new Set(dressed.flatMap((m) => [m.outfit, ...m.extras]).filter(Boolean)), new Set(few), "few unlocked: every one appears");
  for (let i = 1; i < dressed.length; i++) assert.notEqual(dressed[i].outfit, dressed[i - 1].outfit, "neighbours differ");
  const gifts = dressMascots(slots, []).map((m) => m.gift);
  assert.deepEqual(gifts, [false, true, false, true, false, true, false, true], "plain Biti: every second holds a gift");
  assert.ok(dressed.every((m, i) => !m.gift || i % 2 === 1), "never two gifts side by side");
  const chest = dressMascots(slots, ["scarf", "medal", "bowtie"]);
  assert.ok(chest.every((m) => !(m.gift && m.outfit)), "a chest outfit keeps the hands free");
  for (const set of [few, ["scarf", "medal", "bowtie"] as const, unlockedOutfits(5000)]) {
    assert.deepEqual(dressMascots(slots, [...set]).map((m) => m.gift), [false, true, false, true, false, true, false, true], "every second holds a gift, whatever is unlocked");
  }
  assert.deepEqual(dressMascots(slots.slice(0, 2), few, 3).map((m) => m.outfit), dressMascots(slots, few).slice(3, 5).map((m) => m.outfit), "order continues across stages");
  const many = unlockedOutfits(5000);
  const combos = dressMascots(Array.from({ length: 24 }, (_, i) => ({ ...slots[0], id: `m${i}` })), many);
  const { wornItems } = await import("../../../apps/mobile/lib/path-dress.ts");
  const place = (id: string) => (["glasses", "shades"].includes(id) ? "face" : ["scarf", "medal", "bowtie"].includes(id) ? "chest" : id === "stars" ? "aura" : "head");
  for (const m of [...dressed, ...combos]) {
    const items = wornItems(m);
    assert.ok(items.every((id) => many.includes(id)), "extras are outfits too");
    assert.equal(new Set(items.map(place)).size, items.length, "one outfit per place");
    if (m.gift) assert.ok(!items.some((id) => place(id) === "chest"), "a gift Biti wears nothing on the chest");
  }
  assert.ok(dressMascots(slots, few).every((m) => wornItems(m).every((id) => few.includes(id))), "extras only from unlocked outfits");
  assert.ok(dressMascots(slots, []).every((m) => m.extras.length === 0), "nothing unlocked: no extras");
  assert.ok(combos.some((m) => wornItems(m).length >= 2), "some wear a combination");
  assert.ok(new Set(combos.map((m) => wornItems(m).join("+"))).size >= 12, "combinations vary");
  for (let i = 1; i < combos.length; i++) assert.notDeepEqual(combos[i].look, combos[i - 1].look, "neighbouring looks differ");
  assert.ok(new Set(combos.map((m) => m.look.sex)).size === 2 && new Set(combos.map((m) => m.look.hair)).size >= 4, "looks vary, whatever the learner picked");
  assert.ok(combos.every((m) => m.look.sex === "boy" || m.look.face === "none"), "no facial hair on girls");
  assert.deepEqual(dressMascots(slots, few), dressMascots(slots, few), "the same trail every visit");
  let prev: number | null = null;
  const seen = new Set<number>();
  for (let i = 0; i < 400; i++) {
    const c = nextCheer(prev);
    assert.ok(c >= 1 && c <= CHEER_COUNT && c !== prev);
    seen.add(c);
    prev = c;
  }
  assert.equal(seen.size, CHEER_COUNT, "every phrase comes up");
});

test("every word of support exists in all six languages", async () => {
  const { CHEER_COUNT } = await import("../../../apps/mobile/lib/path-dress.ts");
  const dicts: Record<string, { path: Record<string, string> }> = {};
  for (const lang of ["en", "ru", "uk", "he", "es", "fr"]) dicts[lang] = (await import(`../../i18n/src/${lang}.ts`))[lang];
  for (const [lang, dict] of Object.entries(dicts)) {
    for (let i = 1; i <= CHEER_COUNT; i++) {
      const text = dict.path[`cheer${i}`];
      assert.ok(text, `${lang} path.cheer${i}`);
      if (lang !== "en") assert.notEqual(text, dicts.en.path[`cheer${i}`], `${lang} path.cheer${i} is translated`);
    }
  }
});

test("the trail line is drawn in bands short enough for iOS, covering the whole trail", async () => {
  const { lineBands, LINE_BAND } = await import("../../../apps/mobile/lib/path-layout.ts");
  assert.deepEqual(lineBands(0), []);
  assert.deepEqual(lineBands(500), [{ top: 0, height: 500 }]);
  for (const h of [1024, 1025, 45096, 98088.5]) {
    const bands = lineBands(h);
    assert.ok(bands.every((b) => b.height > 0 && b.height <= LINE_BAND && b.height * 3 <= 8192));
    for (let i = 1; i < bands.length; i++) assert.equal(bands[i].top, bands[i - 1].top + bands[i - 1].height, "no gap or overlap");
    const last = bands[bands.length - 1];
    assert.equal(last.top + last.height, h);
  }
  const src = readFileSync(join(import.meta.dirname, "../../../apps/mobile/components/LearningPath.tsx"), "utf8");
  assert.match(src, /lineBands\(height\)\.filter\(/);
  assert.doesNotMatch(src, /<Svg width=\{trailWidth\} height=\{height\}/, "no single SVG as tall as the stage");
});

function longTrail(count: number, rtl = false) {
  const items: PathLayoutItem[] = Array.from({ length: count }, (_, i) => ({ id: `n${i}`, title: i % 7 === 0 ? "Бет: итоговый экзамен 42" : `Бет · ${i}`, status: i % 7 === 0 ? "Итоговый экзамен" : undefined, gate: i === count - 1 }));
  return layoutPath(items, 361, rtl);
}

test("each band draws its own piece of the line, and the pieces add up to the whole line", async () => {
  const { bandLine, lineBands } = await import("../../../apps/mobile/lib/path-layout.ts");
  for (const rtl of [false, true]) {
    const layout = longTrail(120, rtl);
    const bands = lineBands(layout.height).map((band) => ({ band, line: bandLine(layout, band) }));
    for (const points of connectorSegments(layout)) {
      const d = points.map((p, k) => `${k === 0 ? "M" : "L"} ${p[0]} ${p[1]}`).join(" ");
      const top = Math.min(...points.map((p) => p[1]));
      const bottom = Math.max(...points.map((p) => p[1]));
      for (const { band, line } of bands) {
        if (bottom >= band.top && top <= band.top + band.height) assert.ok(line.includes(d), "a connector is in every band it crosses");
      }
    }
  }
  const total = (n: number) => {
    const layout = longTrail(n);
    return lineBands(layout.height).reduce((sum, band) => sum + bandLine(layout, band).length, 0);
  };
  assert.ok(total(500) < total(100) * 6, "five times the lessons cost about five times the line, not twenty-five");
});

test("a 500-lesson stage draws only the lessons near the screen", async () => {
  const { drawnRange, inRange, mascotSlots, PATH_OVERSCAN } = await import("../../../apps/mobile/lib/path-layout.ts");
  const layout = longTrail(550);
  const slots = mascotSlots(layout);
  for (const screen of [667, 852, 1366]) {
    for (let top = -300; top < layout.height; top += 777) {
      const range = drawnRange(top, screen);
      assert.ok(range.from <= top - PATH_OVERSCAN && range.to >= top + screen + PATH_OVERSCAN, "room for a scroll on both sides");
      const drawn = layout.nodes.filter((n) => inRange(range, n.top, n.height));
      assert.ok(drawn.length <= 45, `${drawn.length} lessons at ${top}`);
      assert.ok(slots.filter((s) => inRange(range, s.y - s.size / 2, s.size)).length <= 15);
      for (const n of layout.nodes) if (n.top < top + screen && n.top + n.height > top) assert.ok(drawn.includes(n), "everything on screen is drawn");
    }
  }
  assert.deepEqual(drawnRange(1000, 852), drawnRange(1001, 852), "small scrolls change nothing");
});

test("larger system text reserves its height before a lesson is drawn", () => {
  const item = [{ id: "a", title: "Бет: итоговый экзамен 42", status: "Итоговый экзамен" }];
  assert.ok(layoutPath(item, 361, false, 1.5).nodes[0].height > layoutPath(item, 361).nodes[0].height);
});

test("the launch splash waits for the first screen, but never past its limit", async () => {
  const { markFirstScreen, whenFirstScreen } = await import("../../../apps/mobile/lib/launch.ts");
  const calls: string[] = [];
  whenFirstScreen(() => calls.push("limit"), 20);
  whenFirstScreen(() => calls.push("cancelled"), 20)();
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(calls, ["limit"]);
  whenFirstScreen(() => calls.push("ready"), 10_000);
  markFirstScreen();
  markFirstScreen();
  assert.deepEqual(calls, ["limit", "ready"]);
  await new Promise<void>((r) => whenFirstScreen(r, 10_000));
});

test("nothing that moves at rest commits the shadow tree, and a tab switch does not rebuild the list", () => {
  const biti = read("components/AnimatedBiti.tsx");
  const idle = biti.slice(biti.indexOf('if (state === "idle") {'), biti.indexOf('} else if (state === "correct")'));
  assert.equal(idle.includes("withRepeat"), false);
  assert.match(biti, /useNativeDriver = Platform\.OS !== "web"/);
  const shell = read("components/Shell.tsx");
  assert.match(shell, /const ShellContent = memo\(/);
  assert.match(shell, /const ShellTabs = memo\(/);
  assert.match(shell, /ItemSeparatorComponent=\{Separator\}/);
});

test("notifications stay out of the launch: they share one queue with the fonts and the saved session", () => {
  assert.match(read("app/_layout.tsx"), /whenFirstScreen\(\(\) => setTimeout\(registerLocalReminders/);
  assert.match(read("lib/push.ts"), /whenFirstScreen\(\(\) => setTimeout\(/);
  assert.match(read("app/(tabs)/learn.tsx"), /whenFirstScreen\(\(\) => setTimeout\(\(\) => void considerStreakNudge/);
});
