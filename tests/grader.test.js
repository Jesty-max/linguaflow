import test from "node:test";
import assert from "node:assert/strict";
import { gradeTyping } from "../js/grader.js";

test("exact match succeeds with no tip", () => {
  const res = gradeTyping("Brötchen", { de: "Brötchen", article: "das", pos: "noun" });
  assert.equal(res.correct, true);
  assert.equal(res.exact, true);
  assert.equal(res.tip, null);
});

test("accepts article + noun when correct", () => {
  const res = gradeTyping("das Brötchen", { de: "Brötchen", article: "das", pos: "noun" });
  assert.equal(res.correct, true);
  assert.equal(res.exact, true);
});

test("accepts ae/oe/ue/ss digraph fallback with a gentle hint", () => {
  const res = gradeTyping("Broetchen", { de: "Brötchen", article: "das", pos: "noun" });
  assert.equal(res.correct, true);
  assert.equal(res.exact, false);
  assert.equal(res.usedDigraphFallback, true);
  assert.match(res.tip, /umlauts|ß/i);

  const szRes = gradeTyping("Strasse", { de: "Straße", article: "die", pos: "noun" });
  assert.equal(szRes.correct, true);
  assert.equal(szRes.usedDigraphFallback, true);
});

test("accepts lowercase noun in M1-M3 with tip pill, but rejects in strict dictation mode", () => {
  const noun = { de: "Mann", article: "der", pos: "noun" };

  const lenient = gradeTyping("mann", noun, { strictCapitalization: false });
  assert.equal(lenient.correct, true);
  assert.equal(lenient.missingCapitalization, true);
  assert.match(lenient.tip, /capitalize nouns/i);

  const strict = gradeTyping("mann", noun, { strictCapitalization: true });
  assert.equal(strict.correct, false);
  assert.equal(strict.missingCapitalization, true);
});

test("gives targeted feedback when user types wrong article with right noun", () => {
  const res = gradeTyping("die Kaffee", { de: "Kaffee", article: "der", pos: "noun" });
  assert.equal(res.correct, false);
  assert.match(res.tip, /der Kaffee/);
});
