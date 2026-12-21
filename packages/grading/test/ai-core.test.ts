/**
 * The AI core is in place and off (docs/ai-core.md): explanations are local, nothing goes to the network,
 * the mistake log stays on the device and out of the backup and sync, and the remote provider is reachable
 * only from the files listed below.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { gradeExercise } from "../src/index.ts";
import { DEFAULTS, parseFlags } from "../../../apps/mobile/lib/flags-core.ts";
import { aiAllowed, aiGate, explainMistakeWith, localExplanation, MISTAKE_TYPES, registerRemoteProvider, type Translate } from "../../../apps/mobile/lib/tutor-core.ts";
import { patternForChallenge, patternForExercise, TYPED_EXERCISES } from "../../../apps/mobile/lib/mistake-pattern.ts";
import { appendMistake, MISTAKE_LOG_KEY, MISTAKE_LOG_MAX, parseMistakeLog, type MistakeEntry } from "../../../apps/mobile/lib/mistake-log-core.ts";
import { hardWords, HARD_WORDS } from "../../../apps/mobile/lib/hard-words.ts";
import { buildLessonScript, expectedText, gradeChallenge, publicChallenge, type LessonChallenge } from "../../../apps/mobile/lib/lesson-engine.ts";
import { mergeCatalog } from "../../../apps/mobile/lib/curriculum.ts";
import { SESSION_KEY } from "../../../apps/mobile/lib/session-disk.ts";
import { snapshotFromSession } from "../../../apps/mobile/lib/progress-sync.ts";
import { makeBackup } from "../../../apps/mobile/lib/storage-core.ts";
import type { SrsCard } from "../../../apps/mobile/lib/offline-content.ts";
import { en } from "../../i18n/src/en.ts";
import { ru } from "../../i18n/src/ru.ts";
import { he } from "../../i18n/src/he.ts";
import { uk } from "../../i18n/src/uk.ts";
import { es } from "../../i18n/src/es.ts";
import { fr } from "../../i18n/src/fr.ts";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const mobile = join(repo, "apps/mobile");
const content = join(mobile, "content");
const dictionaries: Record<string, Record<string, unknown>> = { en, ru, he, uk, es, fr };

function flat(o: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (v && typeof v === "object") Object.assign(out, flat(v, `${prefix}${k}.`));
    else out[`${prefix}${k}`] = String(v);
  }
  return out;
}
const flatDicts = Object.fromEntries(Object.entries(dictionaries).map(([k, v]) => [k, flat(v)]));
const translate: Translate = (lang, key) => flatDicts[lang]?.[key] ?? flatDicts.en[key] ?? "";

/** Replaces fetch with a counter for the length of `run`. */
async function countFetch(run: () => Promise<void>): Promise<string[]> {
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    calls.push(String(input));
    throw new Error("network is not allowed here");
  }) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
  return calls;
}

test("the tutor flag is off by default and the gate is closed", () => {
  assert.equal(parseFlags(undefined).tutor, false);
  assert.equal(DEFAULTS.tutor, false);
  assert.equal(aiAllowed(aiGate(parseFlags(undefined).tutor)), false);
  // Even with the flag on, the server switch, consent and access are not there yet.
  assert.equal(aiAllowed(aiGate(true)), false);
  assert.equal(aiAllowed({ flag: true, server: true, consent: true, access: true }), true);
});

test("explaining a mistake with the core off makes no network call and answers locally", async () => {
  let remoteAsked = 0;
  registerRemoteProvider({ id: "remote", explain: async () => (remoteAsked++, { summary: "remote", source: "llm" }) });
  try {
    const calls = await countFetch(async () => {
      for (const lang of Object.keys(dictionaries)) {
        for (const pattern of [...MISTAKE_TYPES, null]) {
          for (const gate of [aiGate(parseFlags(undefined).tutor), aiGate(true)]) {
            const reply = await explainMistakeWith({ ui_language: lang, exercise_type: "type_he", pattern }, gate, translate);
            assert.equal(reply.source, "local");
            assert.ok(reply.summary.trim(), `${lang} ${pattern} is empty`);
          }
        }
      }
    });
    assert.deepEqual(calls, []);
    assert.equal(remoteAsked, 0);
  } finally {
    registerRemoteProvider(null);
  }
});

test("each mistake type has its own local text; an unknown type gets the general one", () => {
  for (const lang of Object.keys(dictionaries)) {
    const texts = MISTAKE_TYPES.map((pattern) => localExplanation({ ui_language: lang, exercise_type: "x", pattern }, translate).summary);
    assert.equal(new Set(texts).size, MISTAKE_TYPES.length, lang);
    assert.equal(localExplanation({ ui_language: lang, exercise_type: "x", pattern: null }, translate).summary, flatDicts[lang]["mistake.generic"]);
  }
});

test("the screen finds the same mistake type as the legacy submit path, without `accepted`", () => {
  const api = readFileSync(join(mobile, "lib/local-api.ts"), "utf8");
  const m = api.match(/const TEXT_TYPES = new Set\(\[([^\]]*)\]\)/);
  assert.ok(m, "TEXT_TYPES in local-api.ts");
  const legacy = m[1].split(",").map((s) => s.trim().replace(/^"|"$/g, "")).filter(Boolean).sort();
  assert.deepEqual([...TYPED_EXERCISES].sort(), legacy);

  assert.equal(patternForExercise({ type: "type_he", value: "שלומ", answerMode: "he", expected: "שָׁלוֹם", ruleIds: [] }), "final_forms");
  assert.equal(patternForExercise({ type: "type_he", value: "שלו", answerMode: "he", expected: "שלום", ruleIds: [] }), "missing_letter");
  // Latin answers and non-Hebrew expected text fall back to the rule ids, as in local-api.ts.
  assert.equal(patternForExercise({ type: "type_he", value: "shalo", answerMode: "latin", expected: "שלום", ruleIds: ["choice_mismatch"] }), "meaning");
  assert.equal(patternForExercise({ type: "type", value: "x", answerMode: "he", expected: "hello", ruleIds: [] }), null);
  assert.equal(patternForExercise({ type: "order_rtl", value: "", expected: null, ruleIds: ["order_wrong_but_same_tokens"] }), "word_order");

  assert.equal(patternForChallenge({ kind: "freeInput", typed: "שלומ", expected: "שָׁלוֹם" }), "final_forms");
  // No expected in the reply: the form shown on screen is used.
  assert.equal(patternForChallenge({ kind: "freeInput", typed: "שלומ", expected: null, hebrewNikud: "שָׁלוֹם", hebrewClean: "שלום" }), "final_forms");
  assert.equal(patternForChallenge({ kind: "freeInput", typed: "x", expected: null }), null);
  assert.equal(patternForChallenge({ kind: "choice", ruleIds: ["choice_mismatch"] }), "meaning");
  assert.equal(patternForChallenge({ kind: "wordBank", ruleIds: ["order_wrong_but_same_tokens"] }), "word_order");
  assert.equal(patternForChallenge({ kind: "choice", ruleIds: [] }), null);
});

test("a lesson walked with wrong answers stays on the device: no /tutor, no model host", async () => {
  const published = JSON.parse(readFileSync(join(content, "published.json"), "utf8"));
  const curriculum = JSON.parse(readFileSync(join(content, "curriculum.json"), "utf8"));
  const { lesson } = mergeCatalog(published, curriculum);
  const gate = aiGate(parseFlags(undefined).tutor);
  let log: MistakeEntry[] = [];
  let explained = 0;
  const calls = await countFetch(async () => {
    // lessonEngineV2
    for (const slug of ["words-yes-no", "bet-food-1", curriculum.stages[0].lessons[0].slug]) {
      const spec = lesson(slug);
      assert.ok(spec, slug);
      const script = buildLessonScript(spec) as LessonChallenge[];
      assert.ok(script, slug);
      for (const challenge of script) {
        if (!challenge.graded || challenge.kind === "matchPairs") continue;
        const shown = publicChallenge(challenge);
        assert.equal("accepted" in shown, false);
        let payload: Record<string, unknown>;
        if (challenge.kind === "freeInput") payload = { value: "ק" };
        else if (challenge.kind === "wordBank") payload = { value: [...(challenge.solution || [])].reverse() };
        else payload = { value: (challenge.choices || []).find((c) => !(challenge.accepted || []).includes(c.id))?.id };
        const grade = gradeChallenge(challenge, payload as never);
        if (grade.result === "correct") continue;
        const pattern = patternForChallenge({
          kind: shown.kind,
          typed: typeof payload.value === "string" ? payload.value : "",
          expected: expectedText(challenge, "ru"),
          hebrewNikud: shown.hebrewNikud,
          hebrewClean: shown.hebrewClean,
          ruleIds: grade.rule_ids,
        });
        log = appendMistake(log, { id: challenge.id, kind: challenge.kind, pattern, at: new Date(0).toISOString() });
        if (!pattern) continue;
        const reply = await explainMistakeWith({ ui_language: "ru", exercise_type: challenge.kind, pattern }, gate, translate);
        assert.equal(reply.source, "local");
        explained++;
      }
    }
    // The legacy screen
    for (const exercise of published.lessons[0].exercises as Array<Record<string, unknown>>) {
      const grade = gradeExercise(exercise as never, { value: "ק" }, "en");
      if (grade.result !== "incorrect" && grade.result !== "almost") continue;
      const accepted = (exercise.accepted as string[] | undefined) || [];
      const pattern = patternForExercise({ type: String(exercise.type), value: "ק", answerMode: "he", expected: accepted[0] ?? null, ruleIds: grade.rule_ids });
      if (pattern) await explainMistakeWith({ ui_language: "uk", exercise_type: String(exercise.type), pattern }, gate, translate);
    }
  });
  assert.deepEqual(calls, []);
  assert.ok(explained > 0, "some wrong answers got an explanation");
  assert.ok(log.length > 0);
  for (const entry of log) assert.deepEqual(Object.keys(entry).sort(), ["at", "id", "kind", "pattern"]);
});

test("the mistake log is a device-only ring buffer that old installs read as empty", () => {
  assert.notEqual(MISTAKE_LOG_KEY, SESSION_KEY);
  assert.deepEqual(parseMistakeLog(null), []);
  assert.deepEqual(parseMistakeLog(undefined), []);
  assert.deepEqual(parseMistakeLog("not json"), []);
  assert.deepEqual(parseMistakeLog('{"a":1}'), []);
  let log: MistakeEntry[] = [];
  for (let i = 0; i < MISTAKE_LOG_MAX + 25; i++) {
    log = appendMistake(log, { id: `x${i}`, kind: "choice", pattern: "meaning", at: "2026-12-16T00:00:00.000Z", typed: "secret" } as MistakeEntry);
  }
  assert.equal(log.length, MISTAKE_LOG_MAX);
  assert.equal(log[0].id, "x25");
  assert.equal(JSON.stringify(log).includes("secret"), false);
  assert.deepEqual(parseMistakeLog(JSON.stringify(log)), log);

  // An old session without any log still makes the same backup and sync snapshot, and neither carries the log.
  const session = {
    source: "local",
    token: "local:t",
    user: { id: "u1", display_name: "A", ui_language: "ru", course_id: "he-ru", level: "beginner", xp: 10, hearts: 5, streak: 1 },
    done: { "script-alef-he": 1 },
    srs: {},
    attempts: {},
  };
  const backup = makeBackup(session as never, {});
  const snap = JSON.stringify(snapshotFromSession(session as never, { answerMode: null, translit: false, niqqud: true }));
  for (const text of [backup, snap]) {
    assert.equal(text.includes(MISTAKE_LOG_KEY), false);
    assert.equal(text.includes("mistake"), false);
  }
  for (const file of ["lib/backup.ts", "lib/progress-sync.ts", "lib/progress-sync-run.ts", "lib/storage-core.ts", "lib/session.ts", "lib/session-disk.ts"]) {
    const src = readFileSync(join(mobile, file), "utf8");
    assert.equal(/mistake-log|biti_mistakes/.test(src), false, `${file} reads the mistake log`);
  }
});

test("hard words come from FSRS lapses and stability; cards without FSRS are skipped", () => {
  const card = (id: string, fsrs?: SrsCard["fsrs"], kind = "word"): SrsCard => ({ id, kind, prompt: { he: id, ru: `ru-${id}` }, accepted: [id], step: 0, due_day: "2026-12-16", ...(fsrs ? { fsrs } : {}) });
  const f = (lapses: number, s: number) => ({ s, d: 5, reps: 5, lapses, last: "2026-12-01" });
  const srs: Record<string, SrsCard> = {
    a: card("a", f(3, 2)),
    b: card("b", f(2, 6.9)),
    c: card("c", f(5, 1)),
    tooStable: card("tooStable", f(4, 7)),
    fewLapses: card("fewLapses", f(1, 0.5)),
    noFsrs: card("noFsrs"),
    exercise: card("exercise", f(9, 0.1), "exercise"),
  };
  assert.deepEqual(hardWords(srs).map((w) => w.id), ["c", "a", "b"]);
  assert.deepEqual(hardWords(undefined), []);
  assert.deepEqual(HARD_WORDS, { minLapses: 2, maxStabilityDays: 7, limit: 10 });
  const many = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`w${i}`, card(`w${i}`, f(2, 1))]));
  assert.equal(hardWords(many).length, 10);
});

test("the new keys are in every interface language and say nothing about AI", () => {
  const keys = [...MISTAKE_TYPES.map((p) => `mistake.${p}`), "mistake.generic", "mistake.more", "practice.hardWordsTitle", "practice.hardWordsLapses"];
  for (const [lang, dict] of Object.entries(flatDicts)) {
    for (const key of keys) {
      assert.ok(dict[key]?.trim(), `${lang} ${key}`);
      assert.equal(/\b(AI|IA|LLM|GPT|Claude)\b|ИИ|ШІ|בינה מלאכותית/.test(dict[key]), false, `${lang} ${key} mentions AI`);
    }
  }
});

test("with the flag off the feedback has no AI element", () => {
  const engine = readFileSync(join(mobile, "components/LessonEngine.tsx"), "utf8");
  assert.equal(/askTutor|tutorAvailable|lesson\.explain/.test(engine), false);
  const legacy = readFileSync(join(mobile, "app/learn/[slug].tsx"), "utf8");
  const buttons = legacy.split("\n").filter((line) => line.includes('"lesson.explain"'));
  assert.ok(buttons.length > 0);
  for (const line of buttons) assert.ok(line.includes("tutorOn"), `explain button not behind tutorAvailable(): ${line.trim()}`);
  assert.match(legacy, /const tutorOn = tutorAvailable\(\);/);
  const tutor = readFileSync(join(mobile, "lib/tutor.ts"), "utf8");
  assert.match(tutor, /return flag\("tutor"\) && remoteEnabled\(\);/);
});

/** Code lines with comments blanked, as in scripts/check-hermes-globals.mjs. */
function codeLines(text: string): string[] {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
    .split("\n")
    .map((line) => line.split("//", 1)[0]);
}

test("tutor addresses, model endpoints and the remote provider appear only in the listed files", () => {
  const roots = ["apps/mobile/app", "apps/mobile/components", "apps/mobile/lib", "packages/audio/src", "packages/grading/src", "packages/hebrew-text/src", "packages/i18n/src", "packages/speech/src", "packages/ui/src", "packages/design-tokens/src"];
  const rules: Array<{ name: string; re: RegExp; allowed: string[] }> = [
    // The server tutor path, the offline /tutor/explain stub and its routing, and the flag's description.
    { name: "/tutor address", re: /["'`]\/tutor(?:\/|["'`])/, allowed: ["apps/mobile/lib/tutor.ts", "apps/mobile/lib/local-api.ts", "apps/mobile/lib/progress-route.ts", "apps/mobile/lib/flags-core.ts"] },
    { name: "model endpoint", re: /chat\/completions|api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis/, allowed: [] },
    { name: "remote provider import", re: /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["'][^"']*tutor-remote/, allowed: [] },
  ];
  const ext = /\.(ts|tsx|js|jsx|mjs)$/;
  const hits: string[] = [];
  const walk = (dir: string) => {
    let names: string[] = [];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (name === "node_modules" || name === ".expo" || name === "dist") continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (ext.test(name)) {
        const rel = relative(repo, path);
        codeLines(readFileSync(path, "utf8")).forEach((line, i) => {
          for (const rule of rules) if (rule.re.test(line) && !rule.allowed.includes(rel)) hits.push(`${rule.name}: ${rel}:${i + 1}`);
        });
      }
    }
  };
  for (const root of roots) walk(join(repo, root));
  assert.deepEqual(hits, []);
});
