import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { en } from "../../i18n/src/en.ts";
import { ru } from "../../i18n/src/ru.ts";
import { he } from "../../i18n/src/he.ts";
import { uk } from "../../i18n/src/uk.ts";
import { es } from "../../i18n/src/es.ts";
import { fr } from "../../i18n/src/fr.ts";
import { UI_LANGUAGE_OPTIONS } from "../../../apps/mobile/lib/ui-language.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const dictionaries: Record<string, unknown> = { en, ru, he, uk, es, fr };

function flat(o: unknown, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (v && typeof v === "object") Object.assign(out, flat(v, `${prefix}${k}.`));
    else out[`${prefix}${k}`] = v;
  }
  return out;
}
const holes = (t: string) => Array.from(t.matchAll(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g), (m) => m[1]).sort().join();

test("every interface language is registered and has the same keys, no empty strings, same placeholders", () => {
  assert.deepEqual(UI_LANGUAGE_OPTIONS.map((o) => o.code).sort(), Object.keys(dictionaries).sort());
  const base = flat(en);
  for (const [lang, dict] of Object.entries(dictionaries)) {
    const d = flat(dict);
    assert.deepEqual(Object.keys(d).sort(), Object.keys(base).sort(), `${lang} keys`);
    for (const [key, value] of Object.entries(d)) {
      assert.ok(typeof value === "string" && value.trim() !== "", `${lang} ${key} is empty`);
      assert.equal(holes(value as string), holes(base[key] as string), `${lang} ${key} placeholders`);
    }
  }
});

const words = (t: string) => t.replace(/\{[^}]+\}/g, "").replace(/\bXP\b/g, "").replace(/[\d\s.,:;!?×+%/·–—()«»"'’@-]/g, "");
const CYR = new RegExp("[\\u0400-\\u04FF]");
const HEB = new RegExp("[\\u0590-\\u05FF]");

test("no interface string is left in the wrong script", () => {
  for (const lang of ["ru", "uk"]) {
    for (const [key, value] of Object.entries(flat(dictionaries[lang]))) {
      if (key === "brand.name" || key === "conversation.biti" || key.startsWith("plus.") || !words(String(value))) continue;
      assert.ok(CYR.test(String(value)), `${lang} ${key} has no Cyrillic: ${value}`);
    }
  }
  for (const [key, value] of Object.entries(flat(he))) {
    if (key === "brand.name" || key === "conversation.biti" || key.startsWith("plus.") || !words(String(value))) continue;
    assert.ok(HEB.test(String(value)), `he ${key} has no Hebrew: ${value}`);
  }
  for (const lang of ["es", "fr"]) {
    for (const [key, value] of Object.entries(flat(dictionaries[lang]))) assert.ok(!CYR.test(String(value)), `${lang} ${key} has Cyrillic`);
  }
});

test("every content text has en, ru, uk, es and fr (scripts/l10n_fill.py --check)", () => {
  const out = execFileSync("python3", [join(root, "scripts/l10n_fill.py"), "--check"], { encoding: "utf8" });
  assert.match(out, /missing slots: 0/);
});

test("social strings are complete in every language (scripts/ui_l10n.py social --check)", () => {
  const out = execFileSync("python3", [join(root, "scripts/ui_l10n.py"), "social", "--check"], { encoding: "utf8" });
  assert.match(out, /complete in 6 languages/);
});
