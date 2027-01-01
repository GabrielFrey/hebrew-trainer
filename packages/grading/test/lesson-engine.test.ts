import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { mergeCatalog, type Catalog, type Curriculum } from "../../../apps/mobile/lib/curriculum.ts";
import { DEFAULTS } from "../../../apps/mobile/lib/flags-core.ts";
import { applyLessonMigration } from "../../../apps/mobile/lib/lesson-migration.ts";
import {
  ENGINE_MAX,
  ENGINE_MIN,
  applyMatchTap,
  buildLessonScript,
  type EngineLesson,
  challengeIssues,
  engineAccuracy,
  freshMatchBoard,
  gradeChallenge,
  hebrewOutsideSources,
  matchLabel,
  nikudFaded,
  startEngine,
  stepEngine,
  tapMatchTile,
  type LessonChallenge,
  type MatchBoard,
} from "../../../apps/mobile/lib/lesson-engine.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/content");
const SENSE_SOURCES = new Set(["tatoeba", "opus", "dictionary", "frequency", "kaikki_first", "llm"]);
const published = JSON.parse(readFileSync(join(root, "published.json"), "utf8")) as Catalog;
const data = JSON.parse(readFileSync(join(root, "curriculum.json"), "utf8")) as Curriculum;
const { lesson } = mergeCatalog(published, data);

test("lesson engine flag is on and a script is 10–14 verified challenges", () => {
  assert.equal(DEFAULTS.lessonEngineV2, true);
  const sample = ["words-yes-no", "bet-food-1", "script-alef-he", data.stages[0].lessons[0].slug];
  for (const slug of sample) {
    const spec = lesson(slug);
    assert.ok(spec, slug);
    const script = buildLessonScript(spec);
    assert.ok(script, slug);
    assert.ok(script.length >= ENGINE_MIN && script.length <= ENGINE_MAX, `${slug} ${script.length}`);
    assert.equal(new Set(script.map((item) => item.id)).size, script.length, slug);
    assert.equal(hebrewOutsideSources(script, spec).join("|"), "", slug);
    assert.equal(script.some((item) => item.kind === "listening"), false, slug);
    assert.ok(script.some((item) => item.kind === "newWord" || item.kind === "multipleChoice" || item.kind === "freeInput"), slug);
  }
});

test("listening is added only for a confirmed recording", () => {
  const spec = lesson("words-yes-no");
  assert.ok(spec);
  const row = spec.vocabulary.find((item) => item.lemma);
  assert.ok(row);
  const pool = [
    { lemma: "אבא", pointed: "אַבָּא", unpointed: "אבא", en: "dad", ru: "папа" },
    { lemma: "אמא", pointed: "אִמָּא", unpointed: "אמא", en: "mom", ru: "мама" },
    { lemma: "כן", pointed: "כֵּן", unpointed: "כן", en: "yes", ru: "да" },
  ];
  const withAudio = {
    ...spec,
    vocabulary: spec.vocabulary.map((item) => (item === row ? { ...item, audio: "clip-1" } : item)),
  };
  const silent = buildLessonScript(withAudio, { pool, audioOk: () => false });
  const heard = buildLessonScript(withAudio, { pool, audioOk: (ref) => ref === "clip-1" });
  assert.equal(silent?.some((item) => item.kind === "listening"), false);
  assert.equal(heard?.some((item) => item.kind === "listening" && item.audioUrl === "clip-1"), true);
});

test("a wrong challenge returns to the end and blocks completion", () => {
  const spec = lesson("words-yes-no");
  assert.ok(spec);
  const script = buildLessonScript(spec);
  assert.ok(script);
  let state = startEngine(script.map((item) => item.id));
  const first = script.find((item) => item.graded) || script[0];
  state = { ...state, cursor: state.queue.indexOf(first.id) };
  state = stepEngine(state, { type: "check", correct: false }, script);
  assert.equal(state.phase, "checking");
  state = stepEngine(state, { type: "show" }, script);
  assert.equal(state.phase, "feedbackShown");
  state = stepEngine(state, { type: "continue" }, script);
  assert.equal(state.phase, "answering");
  assert.equal(state.queue[state.queue.length - 1], first.id);
  assert.equal(state.phase === "completed", false);
  const graded = script.filter((item) => item.graded);
  const mc = graded.find((item) => (item.accepted || []).includes("right"));
  if (mc) {
    const right = gradeChallenge(mc, { value: "right" });
    const wrong = gradeChallenge(mc, { value: "nope" });
    assert.equal(right.result, "correct");
    assert.equal(wrong.result, "incorrect");
  }
});

test("accuracy uses the first try and niqqud fades with stability", () => {
  const challenges = [
    { id: "a", kind: "freeInput" as const, graded: true, prompt: { en: "Type" }, accepted: ["שלום"] },
    { id: "b", kind: "freeInput" as const, graded: true, prompt: { en: "Type" }, accepted: ["כן"] },
  ];
  let state = startEngine(["a", "b"]);
  state = stepEngine(stepEngine(state, { type: "check", correct: false }, challenges), { type: "show" }, challenges);
  state = stepEngine(state, { type: "continue" }, challenges);
  state = stepEngine(stepEngine(state, { type: "check", correct: true }, challenges), { type: "show" }, challenges);
  assert.equal(engineAccuracy(state, challenges), 0.5);
  assert.equal(nikudFaded(undefined), false);
  assert.equal(nikudFaded(3.9), false);
  assert.equal(nikudFaded(4), true);
});

test("passed lessons migrate onto split slugs without touching a weaker score", () => {
  const map = { "slang-1": ["slang-2", "slang-3"] };
  const moved = applyLessonMigration({ "slang-1": 0.9 }, map);
  assert.equal(moved.changed, true);
  assert.equal(moved.done["slang-2"], 0.9);
  assert.equal(moved.done["slang-3"], 0.9);
  const kept = applyLessonMigration({ "slang-1": 0.5, "slang-2": 1 }, map);
  assert.equal(kept.done["slang-3"], undefined);
  assert.equal(kept.done["slang-2"], 1);
  assert.equal(applyLessonMigration({ "slang-1": 0.6 }, map).done["slang-2"], 0.6, "60% is a passed lesson");
});

test("a meaning question shows the Hebrew word and answers in the UI language", () => {
  const spec = lesson("gimel-verbs-past-1");
  assert.ok(spec);
  assert.equal(spec.level, "beginner");
  const script = buildLessonScript(spec);
  assert.ok(script);
  const mean = script.find((item) => item.kind === "multipleChoice" && item.direction === "gloss");
  assert.ok(mean);
  assert.ok(mean.hebrewClean && /[\u05D0-\u05EA]/.test(mean.hebrewClean));
  assert.ok(mean.choices && mean.choices.length >= 2);
  assert.ok(mean.choices.every((choice) => !choice.he && choice.label?.en));
  assert.ok(mean.choices.some((choice) => choice.id === "right"));
  assert.equal(script.filter((item) => item.kind === "listening").length, 0);
});

test("every built challenge is answerable", () => {
  const slugs = [
    ...published.lessons.map((row) => row.slug),
    ...data.stages.flatMap((stage) => [...stage.lessons.map((row) => row.slug), stage.gate.slug]),
  ];
  const problems: string[] = [];
  for (const slug of slugs) {
    const spec = lesson(slug);
    if (!spec) continue;
    const script = buildLessonScript(spec, { pool: spec.vocabulary });
    if (!script) continue;
    for (const item of script) {
      const issues = challengeIssues(item);
      if (issues.length) problems.push(`${item.id}: ${issues.join(", ")}`);
    }
    const outside = hebrewOutsideSources(script, spec);
    if (outside.length) problems.push(`${slug} outside: ${outside.slice(0, 3).join(", ")}`);
  }
  assert.deepEqual(problems.slice(0, 12), []);
});

test("sourced lessons trace to Kaikki and Tatoeba and fill each level", () => {
  const sourced = JSON.parse(readFileSync(join(root, "sourced-lessons.json"), "utf8")) as {
    counts: Record<string, number>;
    lessons: Array<{ slug: string; level: string; vocabulary: Array<Record<string, string | null>> }>;
  };
  for (const level of ["beginner", "elementary", "intermediate", "upper"]) {
    // Alef holds only the easy words, which fill 100 lessons.
    assert.ok(sourced.counts[level] >= (level === "beginner" ? 100 : 200), `${level} ${sourced.counts[level]}`);
  }
  const expectedSenses = JSON.parse(readFileSync(join(root, "expected-senses.json"), "utf8")) as {
    words: Array<{ he: string; en: string; ru: string; sense_source: string; example_en?: string }>;
  };
  const expectedByHe = new Map<string, Array<(typeof expectedSenses.words)[number]>>();
  for (const item of expectedSenses.words) {
    const list = expectedByHe.get(item.he) ?? [];
    list.push(item);
    expectedByHe.set(item.he, list);
  }
  const { catalog, lesson: full } = mergeCatalog(published, data, sourced);
  const seen = new Map<string, Set<string>>();
  for (const row of sourced.lessons) {
    assert.ok(row.vocabulary.length >= 4, row.slug);
    const words = seen.get(row.level) || new Set<string>();
    const glosses = new Set<string>();
    const translations = new Set<string>();
    for (const word of row.vocabulary) {
      // Words the project owner wrote by hand say so; every other word must trace to Kaikki.
      const owner = word.source === "editorial:owner-review";
      assert.ok(owner || String(word.source || "").startsWith("kaikki:"), `${row.slug} ${word.unpointed}`);
      assert.ok(word.en && word.pointed && word.unpointed, row.slug);
      assert.ok(word.ru && String(word.ru_source || "").length > 0, `${row.slug} ${word.unpointed} has no Russian gloss`);
      assert.match(String(word.ru_source), owner ? /^editorial:owner-review$/ : /^(llm|dictionary:[a-z0-9-]+|opus:[a-z0-9-]+)$/, `${row.slug} ${word.unpointed} ru_source`);
      assert.equal(/[\u0400-\u04FF]/.test(String(word.ru)), true, `${row.slug} ${word.unpointed}`);
      assert.equal(/[\u0590-\u05FF]/.test(String(word.ru)), false, `${row.slug} ${word.unpointed}`);
      assert.ok(owner ? word.sense_source === "editorial" : SENSE_SOURCES.has(String(word.sense_source)), `${row.slug} ${word.unpointed} sense_source`);
      const enKey = String(word.en).trim().toLowerCase();
      const ruKey = String(word.ru).trim().toLowerCase();
      assert.equal(glosses.has(enKey), false, `${row.slug} duplicate gloss ${word.en}`);
      assert.equal(translations.has(ruKey), false, `${row.slug} duplicate translation ${word.ru}`);
      glosses.add(enKey);
      translations.add(ruKey);
      if (Number(word.freq_rank) <= 200) {
        const options = expectedByHe.get(String(word.unpointed));
        assert.ok(options, `${word.unpointed} is missing from expected-senses.json`);
        const matches = options?.some(
          (locked) =>
            word.en === locked.en &&
            word.ru === locked.ru &&
            word.sense_source === locked.sense_source &&
            String(word.example_en || "") === String(locked.example_en || ""),
        );
        assert.equal(matches, true, `${row.slug} ${word.unpointed}`);
      }
      if (word.example_he) {
        assert.match(String(word.example_source || ""), /^(tatoeba:|editorial:lesson-review$)/, row.slug);
        assert.ok(String(word.example_en || "").length > 0, row.slug);
      }
      assert.equal(words.has(String(word.unpointed)), false, `${row.level} ${word.unpointed}`);
      words.add(String(word.unpointed));
    }
    if (row.level === "elementary") {
      assert.ok(row.vocabulary.some((word) => word.tense === "future" || word.tense === "present" || word.example_he), row.slug);
    }
    seen.set(row.level, words);
    const spec = full(row.slug);
    assert.ok(spec, row.slug);
    const script = buildLessonScript(spec);
    assert.ok(script, row.slug);
    const issues = script.flatMap((item) => challengeIssues(item).map((issue) => `${item.id}: ${issue}`));
    assert.deepEqual(issues, [], row.slug);
    assert.equal(hebrewOutsideSources(script, spec).length, 0, row.slug);
  }
  const firstGimel = catalog.lessons.find((row) => row.level === "intermediate" && row.kind === "lesson");
  assert.equal(firstGimel?.slug, "src-intermediate-1");
  const daily = catalog.lessons.find((row) => row.slug === "gimel-daily-1");
  assert.equal(daily?.level, "elementary");
});

test("a new word is not an answer, and pairs lock in either order in the UI language", () => {
  const spec = lesson("gimel-verbs-past-1");
  assert.ok(spec);
  const script = buildLessonScript(spec);
  assert.ok(script);
  const intro = script.find((item) => item.kind === "newWord");
  assert.ok(intro && intro.graded === false);
  let state = startEngine(script.map((item) => item.id));
  state = stepEngine(state, { type: "check", correct: true }, script);
  assert.equal(state.first[intro.id], undefined);
  assert.equal(state.combo, 0);
  assert.equal(state.xp, 0);
  const answer = { "א": "א", "ב": "ב", "ג": "ג" };
  const wrong = applyMatchTap(answer, {}, "א", "ב");
  assert.equal(wrong.correct, false);
  assert.deepEqual(wrong.locked, {});
  const fromRight = applyMatchTap(answer, {}, "ב", "ב");
  assert.equal(fromRight.correct, true);
  assert.equal(fromRight.locked["ב"], "ב");
  const match = script.find((item) => item.kind === "matchPairs");
  assert.ok(match?.pairs && match.labels && match.left && match.right);
  const id = match.left[0];
  assert.equal(match.pairs[id], id);
  assert.ok(match.labels[id]?.ru);
  assert.equal(/[\u0590-\u05FF]/.test(match.labels[id].ru || ""), false);
  const locked = applyMatchTap(match.pairs, {}, match.right[0], match.left.find((item) => item === match.right[0]) || match.right[0]);
  assert.equal(locked.correct, true);
});

const HEBREW_LETTER = /[\u0590-\u05FF]/;

/** Select every tile, then lock every pair. A miss throws. `rightFirst` covers the other tap order. */
function matchEveryPair(challenge: LessonChallenge, lang: "ru" | "en", rightFirst: boolean): MatchBoard {
  const answer = challenge.pairs || {};
  const left = challenge.left || [];
  const right = new Set(challenge.right || []);
  assert.equal(left.length, Object.keys(answer).length, challenge.id);
  const seen = new Set<string>();
  let board = freshMatchBoard();
  for (const id of left) {
    const label = matchLabel(challenge.labels?.[id], lang);
    assert.ok(label.trim(), `${challenge.id} ${lang} ${id} has no gloss`);
    assert.equal(HEBREW_LETTER.test(label), false, `${challenge.id} ${lang} gloss is Hebrew`);
    assert.equal(seen.has(label), false, `${challenge.id} ${lang} duplicate gloss ${label}`);
    seen.add(label);
    assert.equal(right.has(id), true, `${challenge.id} right tile missing`);
    assert.equal(answer[id], id, `${challenge.id} pair map`);
    const before = rightFirst
      ? tapMatchTile(board, answer, "right", id)
      : tapMatchTile(board, answer, "left", id);
    assert.equal(before.pick?.id, id, `${challenge.id} ${lang} tap did not select`);
    assert.equal(before.solved, false);
    board = rightFirst
      ? tapMatchTile(before, answer, "left", id)
      : tapMatchTile(before, answer, "right", id);
    assert.equal(board.locked[id], id, `${challenge.id} ${lang} pair did not lock`);
    assert.equal(board.pick, null);
  }
  assert.equal(board.solved, true, challenge.id);
  const extra = tapMatchTile(board, answer, "left", left[0] || "");
  assert.equal(extra, board, `${challenge.id} solved board still accepted a tap`);
  return board;
}

test("every sourced and published match can be selected and solved in Russian and English", () => {
  const sourced = JSON.parse(readFileSync(join(root, "sourced-lessons.json"), "utf8")) as {
    lessons: Array<{ slug: string }>;
  };
  const slugs = [...published.lessons.map((row) => row.slug), ...sourced.lessons.map((row) => row.slug)];
  const { lesson: full } = mergeCatalog(published, data, sourced);
  let boards = 0;
  const problems: string[] = [];
  for (const slug of slugs) {
    const spec = full(slug);
    if (!spec) continue;
    let script: LessonChallenge[] | null = null;
    try {
      script = buildLessonScript(spec);
    } catch (err) {
      problems.push(`${slug} threw ${err instanceof Error ? err.message : err}`);
      continue;
    }
    if (!script) continue;
    script.forEach((item, index) => {
      if (item.kind !== "matchPairs") return;
      for (const lang of ["ru", "en"] as const) {
        try {
          matchEveryPair(item, lang, index % 2 === 1);
          boards += 1;
        } catch (err) {
          problems.push(`${item.id} ${lang}: ${err instanceof Error ? err.message : err}`);
        }
      }
    });
  }
  assert.ok(boards > 100, `only ${boards} match boards`);
  assert.deepEqual(problems.slice(0, 8), []);
});

test("the food lesson's second match stays tappable after the first board is solved", () => {
  const spec = lesson("bet-food-1");
  assert.ok(spec);
  const script = buildLessonScript(spec);
  assert.ok(script);
  const matches = script.filter((item) => item.kind === "matchPairs");
  assert.equal(matches.length, 2);
  assert.equal(matches[1].prompt?.ru, "Сопоставьте пару");
  assert.deepEqual(matches[1].left, ["אורז", "תפוז", "דג", "עוף"]);
  const ru = (matches[1].right || []).map((id) => matchLabel(matches[1].labels?.[id], "ru"));
  assert.deepEqual(ru, ["рыба", "апельсин", "рис", "курица / птица"]);
  const first = matchEveryPair(matches[0], "ru", false);
  const stuck = tapMatchTile(first, matches[1].pairs || {}, "left", "עוף");
  assert.equal(stuck.pick, null);
  matchEveryPair(matches[1], "ru", false);
  matchEveryPair(matches[1], "en", true);
  const engine = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/components/LessonEngine.tsx"), "utf8");
  assert.match(engine, /key=\{current\.id\}/);
  assert.match(engine, /freshMatchBoard\(\)/);
  const shell = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/components/Shell.tsx"), "utf8");
  const tabBar = shell.indexOf('testID="tab-bar"');
  assert.ok(tabBar > 0);
  assert.match(shell.slice(0, tabBar), /if \(focused\)/);
  assert.match(engine, /const showKeyboard = typing && state\.phase === "answering"/);
});

test("nothing but its text tells one choice from another before the answer is checked", () => {
  const engine = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../apps/mobile/components/LessonEngine.tsx"), "utf8");
  assert.doesNotMatch(engine, /iconFor|item\.icon/);
  const sourced = JSON.parse(readFileSync(join(root, "sourced-lessons.json"), "utf8")) as { lessons: EngineLesson[] };
  let seen = 0;
  for (const lesson of sourced.lessons) {
    for (const challenge of buildLessonScript(lesson) || []) {
      for (const choice of challenge.choices || []) {
        seen += 1;
        for (const key of Object.keys(choice)) assert.ok(["id", "he", "label"].includes(key), `${challenge.id} ${key}`);
      }
    }
  }
  assert.ok(seen > 1000);
});

test("sourced levels get steadily harder: Alef < Bet < Gimel < Dalet", () => {
  const sourced = JSON.parse(readFileSync(join(root, "sourced-lessons.json"), "utf8")) as { lessons: Array<{ level: string; vocabulary: Array<{ freq_rank?: number; tense?: string }> }> };
  const median = (level: string) => {
    const ranks = sourced.lessons.filter((l) => l.level === level).flatMap((l) => l.vocabulary.map((v) => Math.min(Number(v.freq_rank) || 100000, 100000)));
    ranks.sort((a, b) => a - b);
    return ranks[Math.floor(ranks.length / 2)];
  };
  const order = ["beginner", "elementary", "intermediate", "upper"].map(median);
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1], `${order.join(" < ")}`);
});
