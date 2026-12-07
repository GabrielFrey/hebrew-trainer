import assert from "node:assert/strict";
import test from "node:test";
import { COMEBACK_LESSONS, MAX_FREEZES, currentStreak, storedStreak, touchStreak } from "../../../apps/mobile/lib/progress-core.ts";
import { USUAL_HOUR_MIN_SAMPLES, recordStudyHour, usualStudyHour } from "../../../apps/mobile/lib/reminders-core.ts";
import { OUTFITS, unlockedOutfits, wornOutfit } from "../../../apps/mobile/lib/outfits.ts";
import { WORD_MILESTONES, milestoneProgress } from "../../../apps/mobile/lib/word-milestones.ts";

test("a 7th day in a row earns a stored freeze, capped at two", () => {
  let s = { count: 6, last_day: "2026-03-01", freezes: 0 };
  const t7 = touchStreak(s, "2026-03-02");
  assert.equal(t7.count, 7);
  assert.equal(t7.earned_freeze, true);
  assert.equal(t7.freezes, 1);
  const full = touchStreak({ count: 13, last_day: "2026-03-01", freezes: MAX_FREEZES }, "2026-03-02");
  assert.equal(full.earned_freeze, false);
  assert.equal(full.freezes, MAX_FREEZES);
  s = { count: 3, last_day: "2026-03-01", freezes: 0 };
  assert.equal(touchStreak(s, "2026-03-02").earned_freeze, false);
});

test("a stored freeze covers one missed day before the weekly free one", () => {
  const used = touchStreak({ count: 10, last_day: "2026-03-01", freezes: 1, freeze_week: null }, "2026-03-03");
  assert.equal(used.froze, true);
  assert.equal(used.count, 11);
  assert.equal(used.freezes, 0);
  assert.equal(used.freeze_week, null);
  const weekly = touchStreak({ count: 10, last_day: "2026-03-01", freezes: 0, freeze_week: null }, "2026-03-03");
  assert.equal(weekly.froze, true);
  assert.equal(weekly.count, 11);
  assert.equal(currentStreak({ count: 10, last_day: "2026-03-01", freezes: 1, freeze_week: "2026-W10" }, "2026-03-03"), 10);
});

test("a broken streak of 3+ is restored by one more lesson the same day", () => {
  const broke = touchStreak({ count: 9, last_day: "2026-03-01", freezes: 0, freeze_week: "2026-W09" }, "2026-03-05");
  assert.equal(broke.count, 1);
  assert.equal(broke.restored, false);
  assert.deepEqual(broke.saved, { count: 9, day: "2026-03-05", need: COMEBACK_LESSONS - 1 });
  assert.equal(broke.comeback_need, COMEBACK_LESSONS - 1);
  const back = touchStreak(storedStreak(broke), "2026-03-05");
  assert.equal(back.restored, true);
  assert.equal(back.count, 10);
  assert.equal(back.saved, null);
  assert.equal(back.comeback_need, 0);
});

test("short streaks and long gaps just restart", () => {
  assert.equal(touchStreak({ count: 2, last_day: "2026-03-01" }, "2026-03-05").saved ?? null, null);
  assert.equal(touchStreak({ count: 9, last_day: "2026-03-01" }, "2026-03-20").saved ?? null, null);
  assert.equal(touchStreak({ count: 9, last_day: "2026-03-01" }, "2026-03-20").count, 1);
});

test("the reminder follows the usual study hour once there are enough lessons", () => {
  assert.equal(usualStudyHour(undefined), 19);
  let h: number[] | undefined;
  for (let i = 0; i < USUAL_HOUR_MIN_SAMPLES - 1; i++) h = recordStudyHour(h, 8);
  assert.equal(usualStudyHour(h), 19);
  h = recordStudyHour(h, 8);
  assert.equal(usualStudyHour(h), 8);
  h = recordStudyHour(recordStudyHour(recordStudyHour(recordStudyHour(recordStudyHour(recordStudyHour(h, 21), 21), 21), 21), 21), 21);
  assert.equal(usualStudyHour(h), 21);
  assert.equal(recordStudyHour(h, 99).reduce((a, b) => a + b, 0), h.reduce((a, b) => a + b, 0));
});

test("one outfit per word goal, worn only while unlocked", () => {
  assert.deepEqual(OUTFITS.map((o) => o.at), [...WORD_MILESTONES].slice(0, OUTFITS.length));
  assert.deepEqual(unlockedOutfits(24), []);
  assert.deepEqual(unlockedOutfits(100), ["cap", "scarf", "glasses"]);
  assert.equal(wornOutfit("crown", 100), null);
  assert.equal(wornOutfit("crown", 150), "crown");
  assert.equal(wornOutfit("hat", 999), null);
});

test("milestone progress runs between goals", () => {
  assert.deepEqual(milestoneProgress(0), { prev: 0, next: 25, pct: 0 });
  assert.equal(milestoneProgress(37).pct, 48);
  assert.equal(milestoneProgress(37).next, 50);
  assert.equal(milestoneProgress(5000).next, null);
});
