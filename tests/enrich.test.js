import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  extractArticleFromEntry,
  extractPluralFromEntry,
  loadDictionary,
  enrichUnitWords
} from "../tools/enrich.js";

test("extractArticleFromEntry and extractPluralFromEntry handle Wiktextract noun structures", () => {
  const entry = {
    word: "Hund",
    pos: "noun",
    lang_code: "de",
    head_templates: [{ args: { g: "m", pl: "Hunde" }, expansion: "Hund m (strong, genitive Hundes, plural Hunde)" }],
    forms: [
      { form: "Hunde", tags: ["nominative", "plural"] },
      { form: "Hundes", tags: ["genitive", "singular"] }
    ]
  };

  assert.equal(extractArticleFromEntry(entry), "der");
  assert.equal(extractPluralFromEntry(entry), "Hunde");
});

test("loadDictionary reads JSONL Wiktextract data and enrichUnitWords fills missing fields only", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "lf-enrich-"));
  try {
    const dictPath = path.join(tmpDir, "mini.jsonl");
    const lines = [
      JSON.stringify({
        word: "Katze",
        pos: "noun",
        lang_code: "de",
        head_templates: [{ args: { g: "f" } }],
        forms: [{ form: "Katzen", tags: ["nominative", "plural"] }]
      }),
      JSON.stringify({
        word: "Haus",
        pos: "noun",
        lang_code: "de",
        categories: ["German neuter nouns"],
        forms: [{ form: "Häuser", tags: ["nominative", "plural"] }]
      })
    ].join("\n");
    await writeFile(dictPath, lines, "utf8");

    const dict = await loadDictionary(dictPath);
    const words = [
      { id: "a1-9001", de: "Katze", en: "cat", pos: "noun", article: null, plural: null },
      { id: "a1-9002", de: "Haus", en: "house", pos: "noun", article: "das", plural: "Häuser" }
    ];

    const { words: enriched, changes } = enrichUnitWords(words, dict);
    assert.equal(enriched[0].article, "die");
    assert.equal(enriched[0].plural, "Katzen");
    assert.equal(changes.length, 1);
    assert.equal(changes[0].id, "a1-9001");
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});
