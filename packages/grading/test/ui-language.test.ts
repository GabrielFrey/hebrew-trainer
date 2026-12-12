import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { applyUiLanguage, uiDirection } from "../../../apps/mobile/lib/ui-language.ts";
import type { LocalSession } from "../../../apps/mobile/lib/session.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function session(): LocalSession {
  return {
    source: "local",
    token: "local:tok",
    user: {
      id: "u",
      display_name: "A",
      role: "learner",
      ui_language: "en",
      timezone: "UTC",
      motivation: "aliyah",
      xp_total: 40,
      streak: 2,
      hearts: 5,
      league: "bronze",
      level: "beginner",
      daily_goal_xp: 20,
      niqqud_default: true,
      translit_default: false,
      course_id: "he-en",
    },
    done: { "src-beginner-1": 1 },
    attempts: {},
    badges: ["beginner"],
    srs: {},
  };
}

test("applyUiLanguage keeps the course, XP and finished lessons", () => {
  const current = session();
  const next = applyUiLanguage(current, "he");
  assert.equal(next.done, current.done);
  assert.equal(next.attempts, current.attempts);
  assert.equal(next.badges, current.badges);
  assert.equal(next.srs, current.srs);
  assert.equal(next.user.course_id, "he-en");
  assert.equal(next.user.xp_total, 40);
  assert.equal(next.user.ui_language, "he");
  assert.equal(current.user.ui_language, "en");
  assert.throws(() => applyUiLanguage(current, "de"), /unknown_language/);
  assert.equal(uiDirection("he"), "rtl");
  assert.equal(uiDirection("ru"), "ltr");
});

test("profile offers every interface language and does not start a new session", () => {
  const profile = readFileSync(join(root, "apps/mobile/app/(tabs)/profile.tsx"), "utf8");
  const auth = readFileSync(join(root, "apps/mobile/lib/auth.tsx"), "utf8");
  const local = readFileSync(join(root, "apps/mobile/lib/local-api.ts"), "utf8");
  const api = readFileSync(join(root, "apps/mobile/lib/api.ts"), "utf8");
  const languages = readFileSync(join(root, "apps/mobile/lib/ui-language.ts"), "utf8");
  assert.match(profile, /profile-lang-\$\{option\.code\}/);
  for (const code of ["en", "ru", "he", "uk", "es", "fr"]) {
    assert.match(languages, new RegExp(`code: "${code}"`));
    const dict = readFileSync(join(root, `packages/i18n/src/${code}.ts`), "utf8");
    assert.match(dict, /interfaceLanguage: "/);
  }
  assert.match(profile, /testID="profile-language"/);
  assert.doesNotMatch(profile, /demoLogin|\/auth\/demo/);
  assert.match(auth, /forceRTL/);
  assert.match(auth, /direction: uiDirection/);
  assert.doesNotMatch(auth, /reloadAsync/);
  assert.match(local, /PATCH[\s\S]{0,80}\/auth\/me/);
  assert.match(local, /applyUiLanguage\(session, String\(body\.ui_language/);
  assert.match(api, /return next\.user/);
  assert.doesNotMatch(api, /setUser\(data\.user\)/);
});
