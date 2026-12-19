import test from "node:test";
import assert from "node:assert/strict";
import {
  SATZBAU_PUZZLES,
  getPuzzleTiles,
  gradeSatzbau,
  generateSatzbauDeck
} from "../js/exercises/satzbau.js";
import {
  CONJUGATION_ITEMS,
  gradeConjugation,
  generateCaseDeck,
  CASE_REFERENCE_TABLE
} from "../js/exercises/grammar.js";

test("Satzbau tiles cover all non-empty slots and gradeSatzbau validates slot order", () => {
  const puzzle = SATZBAU_PUZZLES.find((p) => p.id === "sb-03");
  const tiles = getPuzzleTiles(puzzle);
  assert.equal(tiles.length, 4);

  const ok = gradeSatzbau(puzzle.slots, puzzle);
  assert.equal(ok.correct, true);
  assert.equal(ok.expectedSentence, "Ich stehe um sieben Uhr auf.");

  const swapped = gradeSatzbau(
    { ...puzzle.slots, verb: "auf", verbEnd: "stehe" },
    puzzle
  );
  assert.equal(swapped.correct, false);
  assert.equal(swapped.slotResults.verb.ok, false);
  assert.equal(swapped.slotResults.verbEnd.ok, false);

  assert.equal(generateSatzbauDeck(5).length, 5);
});

test("gradeConjugation checks stem-changing and separable-prefix verbs with digraph tolerance", () => {
  const stemItem = CONJUGATION_ITEMS.find((i) => i.id === "conj-04"); // er fährt
  assert.equal(gradeConjugation({ verbInput: "fährt" }, stemItem).correct, true);
  const aeRes = gradeConjugation({ verbInput: "faehrt" }, stemItem);
  assert.equal(aeRes.correct, true);
  assert.match(aeRes.tip, /umlauts/i);

  const sepItem = CONJUGATION_ITEMS.find((i) => i.id === "conj-10"); // stehe ... auf
  assert.equal(gradeConjugation({ verbInput: "stehe", prefixInput: "auf" }, sepItem).correct, true);
  const missingPrefix = gradeConjugation({ verbInput: "stehe", prefixInput: "" }, sepItem);
  assert.equal(missingPrefix.correct, false);
  assert.match(missingPrefix.tip, /prefix/i);
});

test("generateCaseDeck orders Accusative before Dative in mixed mode and supports filtered modes", () => {
  const mixed = generateCaseDeck("mixed", 10);
  assert.equal(mixed.length, 10);
  assert.equal(mixed[0].caseType, "accusative");
  assert.equal(mixed[mixed.length - 1].caseType, "dative");

  const accOnly = generateCaseDeck("accusative", 5);
  assert.ok(accOnly.every((i) => i.caseType === "accusative"));

  const datOnly = generateCaseDeck("dative", 5);
  assert.ok(datOnly.every((i) => i.caseType === "dative"));

  assert.equal(CASE_REFERENCE_TABLE.definite.length, 3);
});
