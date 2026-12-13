import assert from "node:assert/strict";
import test from "node:test";
import { adaptTranslit, toCoreTranslit } from "../../../apps/mobile/lib/translit-lang.ts";

test("French spelling follows French phonetics", () => {
  assert.equal(adaptTranslit("fr", "shalom"), "chalom");
  assert.equal(adaptTranslit("fr", "todah"), "todah");
  assert.equal(adaptTranslit("fr", "ruakh"), "rouakh");
  assert.equal(adaptTranslit("fr", "tsohorayim"), "tsohorayim");
  assert.equal(adaptTranslit("fr", "kise"), "kissé");
  assert.equal(adaptTranslit("fr", "gever"), "guévér");
  assert.equal(adaptTranslit("fr", "chik chak"), "tchik tchak");
  assert.equal(adaptTranslit("fr", "shalom aleikhem"), "chalom aléïkhém");
  assert.equal(adaptTranslit("fr", "shuk"), "chouk");
});

test("Spanish spelling follows Spanish phonetics", () => {
  assert.equal(adaptTranslit("es", "khag"), "jag");
  assert.equal(adaptTranslit("es", "shalom"), "shalom");
  assert.equal(adaptTranslit("es", "keter"), "queter");
  assert.equal(adaptTranslit("es", "gibor"), "guibor");
  assert.equal(adaptTranslit("es", "yalda"), "yalda");
});

test("Ukrainian and Russian use Cyrillic with the right letters", () => {
  assert.equal(adaptTranslit("uk", "shalom"), "шалом");
  assert.equal(adaptTranslit("uk", "gever"), "ґевер");
  assert.equal(adaptTranslit("uk", "hayom"), "гайом");
  assert.equal(adaptTranslit("uk", "yafe"), "яфе");
  assert.equal(adaptTranslit("uk", "mayim"), "маїм");
  assert.equal(adaptTranslit("uk", "tsohorayim"), "цогораїм");
  assert.equal(adaptTranslit("ru", "hayom"), "хайом");
  assert.equal(adaptTranslit("ru", "efshar"), "эфшар");
  assert.equal(adaptTranslit("ru", "khag"), "хаг");
});

test("English and Hebrew keep the stored spelling; empty stays empty", () => {
  assert.equal(adaptTranslit("en", "shalom"), "shalom");
  assert.equal(adaptTranslit("he", "shalom"), "shalom");
  assert.equal(adaptTranslit("fr", null), "");
  assert.equal(adaptTranslit("uk", "pa'am").includes("’"), true);
});

test("typed answers map back to the stored spelling", () => {
  for (const [lang, word] of [["fr", "shalom"], ["fr", "ruakh"], ["fr", "keter"], ["es", "khag"], ["es", "gever"], ["es", "keter"], ["uk", "shalom"], ["ru", "toda"], ["uk", "ruakh"]] as const) {
    assert.equal(toCoreTranslit(lang, adaptTranslit(lang, word)), word, `${lang} ${word}`);
  }
});
