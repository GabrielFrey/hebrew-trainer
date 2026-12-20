import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { SUPPORT_EMAIL, supportMailto } from "../../../apps/mobile/lib/support.ts";

const read = (rel: string) => readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8");

test("support mail opens to the owner's address with the version in the subject", () => {
  assert.equal(SUPPORT_EMAIL, "alexfreypublic@gmail.com");
  assert.equal(supportMailto("1.0.0 (42)"), "mailto:alexfreypublic@gmail.com?subject=Biti%201.0.0%20(42)");
  assert.equal(supportMailto(), "mailto:alexfreypublic@gmail.com?subject=Biti");
  assert.ok(read("apps/web/src/lib/legal.tsx").includes(`SUPPORT_EMAIL = "${SUPPORT_EMAIL}"`), "the web site uses the same address");
});

test("the static privacy, terms and support pages match the app's texts", () => {
  execFileSync(process.execPath, ["--experimental-strip-types", "scripts/site_pages.mjs", "--check"], { cwd: new URL("../../../", import.meta.url), stdio: "pipe" });
  for (const slug of ["privacy", "terms", "support"]) assert.ok(read(`docs/${slug}/index.html`).includes(`mailto:${SUPPORT_EMAIL}`), slug);
});

test("store texts no longer promise that there is no account or that progress never leaves the phone", () => {
  for (const lang of ["en", "ru", "uk", "es", "fr"]) {
    const text = ["app-store.txt", "play-store.txt", "app-store-metadata.txt"].map((f) => read(`store/${lang}/${f}`)).join("\n");
    assert.doesNotMatch(text, /No account|no account|Без аккаунта|без аккаунта|Без облікового|без облікового|Sin cuenta|sin cuenta|Sans compte|sans compte|fully offline|полностью офлайн|повністю офлайн/, lang);
  }
});
