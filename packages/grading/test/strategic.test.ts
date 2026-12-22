import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { audioKey, downloadPlan, findAudio, isBundledRecording, sha256Bytes, sha256Matches, validatePack, validRef, type AudioIndex, type AudioPack } from "../../../apps/mobile/lib/audio-core.ts";
import { bundledRecordingCount } from "../../../apps/mobile/lib/audio-bundle.ts";
import { reminderMinute, shouldAskReminderPermission, streakAtRisk } from "../../../apps/mobile/lib/reminders-core.ts";
import { FREE, StubEntitlementProvider, isActive, needsPlus, parseState, PREMIUM_STAGES } from "../../../apps/mobile/lib/entitlements-core.ts";
import { DEFAULTS } from "../../../apps/mobile/lib/flags-core.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

const pack: AudioPack = {
  id: "core-a1",
  version: 2,
  base: "https://cdn.example.org/biti/core-a1",
  items: {
    שלום: { file: "w/shalom.m4a", source: "recorded", speaker: "Speaker A", license: "CC BY 4.0", bytes: 12000 },
    "בוקר טוב": { file: "w/boker-tov.m4a", source: "recorded", speaker: "Speaker B", license: "CC BY 4.0", bytes: 9000 },
  },
};

test("audio: lookup ignores niqqud and maqaf, packs earlier in the list win", () => {
  assert.equal(audioKey("שָׁלוֹם"), "שלום");
  assert.equal(audioKey("בֹּקֶר־טוֹב"), "בקר טוב");
  const index: AudioIndex = { format: "biti-audio-index", version: 1, packs: [pack] };
  assert.equal(findAudio(index, "שָׁלוֹם")?.ref.file, "w/shalom.m4a");
  assert.equal(findAudio(index, "תודה"), null);
  assert.equal(findAudio(index, null), null);
});

test("audio: only licensed recordings or pre-rendered clips are accepted (no runtime TTS)", () => {
  assert.equal(validRef({ file: "a.m4a", source: "tts", speaker: "x", license: "y" }), false);
  assert.equal(validRef({ file: "a.m4a", source: "recorded", speaker: "", license: "y" }), false);
  assert.equal(validRef({ file: "../a.m4a", source: "recorded", speaker: "x", license: "y" }), false);
  assert.deepEqual(validatePack(pack), []);
  assert.ok(validatePack({ ...pack, base: "http://insecure" }).length > 0);
  assert.equal(validRef({ file: "a.m4a", source: "synth", speaker: "Carmit", license: "synthetic" }), true);
  const bad = { ...pack, items: { x: { file: "x.mp3", source: "tts", speaker: "a", license: "b" } } } as unknown as AudioPack;
  assert.ok(validatePack(bad).some((p) => p.includes("not a licensed recording")));
});

test("audio: offline download plan skips cached files and sums bytes", () => {
  const all = downloadPlan(pack, new Set());
  assert.equal(all.files.length, 2);
  assert.equal(all.bytes, 21000);
  const rest = downloadPlan(pack, new Set(["audio/core-a1/v2/w/shalom.m4a"]));
  assert.deepEqual(rest.files.map((f) => f.url), ["https://cdn.example.org/biti/core-a1/w/boker-tov.m4a"]);
  assert.equal(downloadPlan({ ...pack, base: "bundled" }, new Set()).files.length, 0);
});

test("audio: the bundled word pack matches the files on disk and the bundle map", () => {
  const index = JSON.parse(readFileSync(join(root, "apps/mobile/content/audio/index.json"), "utf8")) as AudioIndex;
  assert.ok(index.packs.every((p) => p.base === "bundled" && validatePack(p).length === 0));
  const refs = index.packs.flatMap((p) => Object.values(p.items));
  assert.equal(refs.length, bundledRecordingCount());
  for (const ref of refs.slice(0, 40)) {
    const bytes = readFileSync(join(root, "apps/mobile/assets/audio/words", ref.file.replace(/^w\//, "")));
    assert.equal(sha256Bytes(new Uint8Array(bytes)), ref.sha256);
  }
});

test("entitlements: paywall off means nothing is gated", () => {
  for (const stageId of PREMIUM_STAGES) assert.equal(needsPlus({ paywall: false, stageId, state: FREE }), false);
  assert.equal(DEFAULTS.paywall, false);
});

test("no TTS: the device voice for the picture-task sample is off by default", () => {
  assert.equal(DEFAULTS.synthSample, false);
});

test("entitlements: with the paywall on only B1+ stages need Plus, finished lessons stay open", () => {
  assert.equal(needsPlus({ paywall: true, stageId: "advanced", state: FREE }), true);
  assert.equal(needsPlus({ paywall: true, stageId: "upper", state: FREE }), false);
  assert.equal(needsPlus({ paywall: true, stageId: "slang", state: FREE }), false);
  assert.equal(needsPlus({ paywall: true, stageId: "beginner", state: FREE }), false);
  assert.equal(needsPlus({ paywall: true, stageId: "literary", state: FREE, completed: true }), false);
  const plus = { plus: true, expiresAt: "2027-01-01T00:00:00Z", source: "store" as const };
  assert.equal(needsPlus({ paywall: true, stageId: "advanced", state: plus, now: new Date("2026-12-01") }), false);
  assert.equal(isActive(plus, new Date("2027-02-01")), false);
});

test("audio: a cached clip plays only when its sha256 matches", () => {
  const hash = "a".repeat(64);
  assert.equal(sha256Matches(hash, null), true);
  assert.equal(sha256Matches(hash, undefined), true);
  assert.equal(sha256Matches(hash, hash), true);
  assert.equal(sha256Matches(hash.toUpperCase(), `sha256:${hash}`), true);
  assert.equal(sha256Matches("b".repeat(64), hash), false);
  assert.equal(sha256Matches(null, hash), false);
  assert.equal(sha256Matches(hash, "not-a-hash"), false);
  const playback = readFileSync(join(root, "apps/mobile/lib/audio.ts"), "utf8");
  assert.match(playback, /sha256Matches/);
});

test("audio: only a bundled clip with a sha256 may play", () => {
  const hash = "a".repeat(64);
  const bundled = { ...pack, base: "bundled" };
  assert.equal(isBundledRecording(bundled, { file: "w/shalom.m4a", source: "recorded", speaker: "A", license: "CC BY 4.0", sha256: hash }), true);
  assert.equal(isBundledRecording(pack, { file: "w/shalom.m4a", source: "recorded", speaker: "A", license: "CC BY 4.0", sha256: hash }), false);
  assert.equal(isBundledRecording(bundled, { file: "w/shalom.m4a", source: "recorded", speaker: "A", license: "CC BY 4.0" }), false);
  assert.equal(sha256Bytes(new TextEncoder().encode("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  const playback = readFileSync(join(root, "apps/mobile/lib/audio.ts"), "utf8");
  assert.equal(playback.includes("remoteUrl"), false);
  const pkg = JSON.parse(readFileSync(join(root, "apps/mobile/package.json"), "utf8")) as { dependencies?: Record<string, string> };
  assert.ok(pkg.dependencies?.["expo-audio"]);
  assert.ok(pkg.dependencies?.["expo-notifications"]);
  assert.equal(pkg.dependencies?.["expo-av"], undefined);
  const appJson = readFileSync(join(root, "apps/mobile/app.json"), "utf8");
  assert.match(appJson, /"recordAudioAndroid": false/);
  // Remote push (stage 7) is on, but permission is asked only from the Account → Notifications button.
  assert.match(appJson, /"enableRemoteNotifications": true/);
  for (const file of ["app/_layout.tsx", "app/(tabs)/_layout.tsx"]) {
    assert.equal(readFileSync(join(root, "apps/mobile", file), "utf8").includes("requestPermissionsAsync"), false, file);
  }
  const push = readFileSync(join(root, "apps/mobile/lib/push.ts"), "utf8");
  assert.equal(push.slice(push.indexOf("export function startPush")).includes("requestPermissionsAsync"), false);
});

test("reminders: permission waits until the third lesson, and the streak nudge is evening-only", () => {
  const base = { flagOn: true, adapterReady: true, lessonsDone: 3, alreadyAsked: false };
  assert.equal(shouldAskReminderPermission(base), true);
  assert.equal(shouldAskReminderPermission({ ...base, lessonsDone: 2 }), false);
  assert.equal(shouldAskReminderPermission({ ...base, alreadyAsked: true }), false);
  assert.equal(shouldAskReminderPermission({ ...base, flagOn: false }), false);
  assert.equal(shouldAskReminderPermission({ ...base, adapterReady: false }), false);
  assert.equal(reminderMinute(19, 30), 19 * 60 + 30);
  assert.equal(reminderMinute(24, 0), null);
  assert.equal(reminderMinute(19, 1.5), null);
  assert.equal(streakAtRisk({ flagOn: true, studiedToday: false, minutesNow: 19 * 60, nudgeAtMinutes: 19 * 60 }), true);
  assert.equal(streakAtRisk({ flagOn: true, studiedToday: false, minutesNow: 18 * 60, nudgeAtMinutes: 19 * 60 }), false);
  assert.equal(streakAtRisk({ flagOn: true, studiedToday: true, minutesNow: 20 * 60, nudgeAtMinutes: 19 * 60 }), false);
  assert.equal(streakAtRisk({ flagOn: false, studiedToday: false, minutesNow: 20 * 60, nudgeAtMinutes: 19 * 60 }), false);
});

test("entitlements: the stub provider never charges and exposes no prices", async () => {
  const stub = new StubEntitlementProvider();
  const products = await stub.products();
  assert.deepEqual(products.map((p) => p.period), ["P1M", "P1Y"]);
  assert.ok(products.every((p) => p.displayPrice === null));
  assert.deepEqual(await stub.purchase(), { ok: false, reason: "store_not_configured" });
  assert.equal((await stub.restore()).plus, false);
  assert.equal(stub.grantForDevelopment().source, "dev");
  assert.deepEqual(parseState("not json"), FREE);
  assert.deepEqual(parseState('{"plus":true,"expiresAt":null,"source":"hack"}'), { plus: true, expiresAt: null, source: "none" });
});
