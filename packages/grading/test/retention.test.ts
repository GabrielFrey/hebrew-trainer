import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { intervalFor, ratingFor, retrievability, review } from "../../../apps/mobile/lib/fsrs.ts";
import { scheduleCard, type SrsCard } from "../../../apps/mobile/lib/offline-content.ts";
import {
  adaptiveHint,
  addDailyLesson,
  cardableRows,
  cardMatchesPattern,
  classifyTyped,
  currentStreak,
  dailyLessons,
  gainHeart,
  HEART_REGEN_MS,
  loseHeart,
  nextHeartIn,
  regenHearts,
  stageOverrides,
  touchStreak,
  weakPatterns,
  addPatterns,
  patternFromRules,
} from "../../../apps/mobile/lib/progress-core.ts";
import { parseFlags, DEFAULTS, FLAG_DOCS } from "../../../apps/mobile/lib/flags-core.ts";
import { makePath, type PathCatalog } from "../../../apps/mobile/lib/path-core.ts";
import { createCurriculum, mergeCatalog, lookalikeScore, type Catalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import type { LocalSession } from "../../../apps/mobile/lib/session.ts";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => JSON.parse(readFileSync(join(here, "../../../apps/mobile", p), "utf8"));

test("streak: +1 on consecutive days, unchanged twice a day, restarts after a gap", () => {
  let s = touchStreak(undefined, "2026-11-23");
  assert.equal(s.count, 1);
  s = touchStreak(s, "2026-11-23");
  assert.equal(s.count, 1);
  s = touchStreak(s, "2026-11-24");
  assert.equal(s.count, 2);
  assert.equal(currentStreak(s, "2026-11-25"), 2, "still alive the next day");
  assert.equal(currentStreak(s, "2026-11-28"), 0, "gone after three idle days");
  assert.equal(touchStreak(s, "2026-11-28").count, 1);
});

test("streak: one missed day is covered by the weekly freeze, but only once a week", () => {
  let s = touchStreak(touchStreak(undefined, "2026-11-23"), "2026-11-24"); // Mon, Tue
  const frozen = touchStreak(s, "2026-11-26"); // missed Wed
  assert.equal(frozen.froze, true);
  assert.equal(frozen.count, 3);
  s = touchStreak(frozen, "2026-11-28"); // missed Fri, same ISO week
  assert.equal(s.froze, false);
  assert.equal(s.count, 1);
});

test("hearts: lose on a mistake, one back every 4 hours, capped at 5, practice restores one", () => {
  const t0 = 1_700_000_000_000;
  let h = loseHeart({ hearts: 5, updated_at: t0 - 999_999 }, t0);
  assert.deepEqual(h, { hearts: 4, updated_at: t0 });
  h = loseHeart(h, t0 + 1000);
  assert.equal(h.hearts, 3);
  assert.equal(regenHearts(h, t0 + HEART_REGEN_MS - 1).hearts, 3);
  assert.equal(regenHearts(h, t0 + HEART_REGEN_MS).hearts, 4);
  assert.equal(regenHearts(h, t0 + 10 * HEART_REGEN_MS).hearts, 5);
  assert.equal(nextHeartIn(h, t0 + 1000), HEART_REGEN_MS - 1000);
  assert.equal(nextHeartIn({ hearts: 5, updated_at: t0 }, t0), null);
  assert.equal(gainHeart(h, t0 + 2000).hearts, 4);
});

test("daily goal counts lessons per calendar day", () => {
  let d = addDailyLesson(undefined, "2026-11-28");
  d = addDailyLesson(d, "2026-11-28");
  assert.equal(dailyLessons(d, "2026-11-28"), 2);
  assert.equal(dailyLessons(d, "2026-11-29"), 0);
});

test("FSRS: right answers grow the interval, a lapse brings the card back tomorrow", () => {
  let r = review(undefined, 3, "2026-11-01");
  assert.equal(r.interval, 4);
  const day2 = "2026-11-05";
  r = review(r.state, 3, day2);
  assert.ok(r.interval > 4, `second good review should grow, got ${r.interval}`);
  const easy = review(review(undefined, 3, "2026-11-01").state, 4, day2);
  assert.ok(easy.interval > r.interval, "easy grows faster than good");
  const lapse = review(r.state, 1, "2026-12-30");
  assert.equal(lapse.interval, 1);
  assert.ok(lapse.state.s < r.state.s);
  assert.equal(lapse.state.lapses, 1);
  assert.ok(Math.abs(retrievability(10, 10) - 0.9) < 1e-9);
  assert.equal(intervalFor(10), 10);
  assert.equal(ratingFor("correct", 2000), 4);
  assert.equal(ratingFor("correct", 9000), 3);
  assert.equal(ratingFor("almost"), 2);
  assert.equal(ratingFor("incorrect"), 1);
});

test("old fixed-step cards keep working under FSRS", () => {
  const legacy: SrsCard = { id: "a", kind: "exercise", prompt: {}, accepted: ["שלום"], step: 2, due_day: "2026-11-01" };
  const next = scheduleCard(legacy, true, "2026-11-01");
  assert.ok(next.fsrs);
  assert.equal(next.step, 3);
});

test("only real words become review cards", () => {
  const rows = [
    { lemma: "א", en: "Alef" },
    { lemma: "בית", en: "house" },
    { kind: "line", lemma: "מה שלומך?", en: "How are you?" },
    { kind: "slang", lemma: "סבבה", en: "cool" },
    { lemma: "שלום" },
  ];
  assert.deepEqual(cardableRows(rows).map((r) => r.lemma), ["בית", "סבבה"]);
});

test("error patterns: final forms, look-alikes, sound-alikes and missing letters", () => {
  assert.deepEqual(classifyTyped("שלומ", "שלום"), ["final_forms"]);
  assert.deepEqual(classifyTyped("רג", "דג"), ["lookalike"]);
  assert.deepEqual(classifyTyped("אט", "עט"), ["soundalike"]);
  assert.deepEqual(classifyTyped("שלם", "שלום"), ["missing_letter"]);
  assert.deepEqual(classifyTyped("hello", "שלום"), []);
  assert.equal(patternFromRules(["order_wrong_but_same_tokens"]), "word_order");
  const counts = addPatterns(addPatterns(undefined, ["final_forms"]), ["final_forms", "lookalike"]);
  assert.deepEqual(weakPatterns(counts), [{ pattern: "final_forms", count: 2 }]);
  assert.equal(cardMatchesPattern(["שלום"], "final_forms"), true);
  assert.equal(cardMatchesPattern(["אבא"], "final_forms"), false);
});

test("adaptive hints: offer the stage test after three excellent lessons, review after weak ones", () => {
  assert.equal(adaptiveHint([1, 0.96]), null);
  assert.equal(adaptiveHint([0.5, 1, 0.95, 1])?.kind, "test_out");
  assert.equal(adaptiveHint([0.5, 0.9, 0.4])?.kind, "slow_down");
  assert.equal(adaptiveHint([0.7, 0.8, 0.9]), null);
});

test("flags: purchases and the tutor stay off; reminders and recordings are on for the store build", () => {
  for (const name of ["heartsGate", "paywall", "tutor"] as const) assert.equal(DEFAULTS[name], false, name);
  assert.equal(DEFAULTS.reminders, true);
  assert.equal(DEFAULTS.recordedAudio, true);
  assert.ok(Object.keys(DEFAULTS).every((k) => k in FLAG_DOCS));
  const f = parseFlags("paywall, -adaptive, -reminders, nonsense");
  assert.equal(f.paywall, true);
  assert.equal(f.adaptive, false);
  assert.equal(f.reminders, false);
  assert.equal(f.recordedAudio, true);
});

test("motivation routing: aliyah opens spoken slang right after the beginner stage", () => {
  const { catalog } = mergeCatalog(read("content/published.json") as Catalog, read("content/curriculum.json") as Curriculum);
  const core = makePath(catalog as unknown as PathCatalog);
  const gates = catalog.checkpointSlugs as Record<string, string>;
  const session = (motivation: string): LocalSession => ({
    source: "local",
    token: "t",
    user: { level: "starter", motivation } as LocalSession["user"],
    done: { [gates.starter]: 1, [gates.beginner]: 1 },
    attempts: {},
    badges: [],
  });
  const slangOpen = (m: string) => core.buildPath(session(m)).stages.find((s) => s.id === "slang")!.open;
  assert.equal(stageOverrides("aliyah").slang, "beginner");
  assert.equal(slangOpen("aliyah"), true);
  assert.equal(slangOpen("travel"), false);
});

test("distractors: look-alike Hebrew options, and build tokens carry no punctuation", () => {
  assert.ok(lookalikeScore("שלום", "שלוש") > lookalikeScore("שלום", "מחשב"));
  const cur = createCurriculum(read("content/curriculum.json") as Curriculum);
  const data = read("content/curriculum.json") as Curriculum;
  let builds = 0;
  for (const stage of data.stages) {
    for (const l of stage.lessons) {
      for (const ex of cur.lesson(l.slug)!.exercises as Array<{ type: string; tokens?: string[] }>) {
        if (ex.type !== "order_rtl") continue;
        builds += 1;
        for (const tok of ex.tokens || []) assert.ok(!/^[.,!?;:]|[.,!?;:]$/.test(tok), `${l.slug}: ${tok}`);
      }
    }
  }
  assert.ok(builds > 50);
});
