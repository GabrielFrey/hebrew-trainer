import assert from "node:assert/strict";
import test from "node:test";
import { WORD_MILESTONES, crossedWordMilestone, nextWordMilestone } from "../../../apps/mobile/lib/word-milestones.ts";

test("a milestone fires only on the lesson that crosses it", () => {
  assert.equal(crossedWordMilestone(20, 24), null);
  assert.equal(crossedWordMilestone(20, 25), 25);
  assert.equal(crossedWordMilestone(25, 30), null);
  assert.equal(crossedWordMilestone(48, 52), 50);
});

test("jumping over two milestones reports the higher one", () => {
  assert.equal(crossedWordMilestone(20, 55), 50);
  assert.equal(crossedWordMilestone(0, 120), 100);
});

test("the list starts at 25, 50, 100, 150, 200 and only grows", () => {
  assert.deepEqual(WORD_MILESTONES.slice(0, 5), [25, 50, 100, 150, 200]);
  for (let i = 1; i < WORD_MILESTONES.length; i++) assert.ok(WORD_MILESTONES[i] > WORD_MILESTONES[i - 1]);
  assert.equal(nextWordMilestone(0), 25);
  assert.equal(nextWordMilestone(200), 300);
  assert.equal(nextWordMilestone(4999), 5000);
  assert.equal(nextWordMilestone(5000), null);
});
