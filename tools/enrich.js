/**
 * Wiktionary / Wiktextract (kaikki.org) metadata enricher for Linguaflow unit JSONs.
 * Auto-fills missing pos, article (der/die/das), and plural forms so authors can
 * focus on reviewing edge cases and writing example sentences.
 *
 * Usage:
 *   node tools/enrich.js --unit content/a1-u04.json --dict path/to/kaikki-de.jsonl [--write] [--force]
 */

import { readFile, writeFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import readline from "node:readline";
import path from "node:path";
import { pathToFileURL } from "node:url";

const POS_MAP = {
  noun: "noun",
  verb: "verb",
  adj: "adj",
  adjective: "adj",
  adv: "adv",
  adverb: "adv",
  pron: "pron",
  pronoun: "pron",
  prep: "prep",
  preposition: "prep",
  conj: "conj",
  conjunction: "conj",
  intj: "interj",
  interj: "interj",
  interjection: "interj",
  phrase: "phrase",
  num: "num",
  numeral: "num"
};

export function mapWiktextractPos(rawPos) {
  if (!rawPos) return null;
  return POS_MAP[String(rawPos).toLowerCase()] ?? null;
}

export function extractArticleFromEntry(entry) {
  if (!entry || mapWiktextractPos(entry.pos) !== "noun") return null;

  // 1. Check head_templates expansion or args (e.g. de-noun g=m|f|n)
  for (const tpl of entry.head_templates ?? []) {
    const g = tpl?.args?.g ?? tpl?.args?.["1"];
    if (g === "m") return "der";
    if (g === "f") return "die";
    if (g === "n") return "das";
    const exp = tpl?.expansion ?? "";
    if (/\bm\b/.test(exp)) return "der";
    if (/\bf\b/.test(exp)) return "die";
    if (/\bn\b/.test(exp)) return "das";
  }

  // 2. Check form tags (nominative singular or gender tags)
  for (const form of entry.forms ?? []) {
    const tags = new Set((form.tags ?? []).map((t) => String(t).toLowerCase()));
    if (tags.has("masculine")) return "der";
    if (tags.has("feminine")) return "die";
    if (tags.has("neuter")) return "das";
  }

  // 3. Check Wiktionary categories
  for (const cat of entry.categories ?? []) {
    const lower = String(cat).toLowerCase();
    if (lower.includes("masculine nouns")) return "der";
    if (lower.includes("feminine nouns")) return "die";
    if (lower.includes("neuter nouns")) return "das";
  }

  return null;
}

export function extractPluralFromEntry(entry) {
  if (!entry || mapWiktextractPos(entry.pos) !== "noun") return null;

  // Prefer nominative plural form
  for (const form of entry.forms ?? []) {
    const tags = new Set((form.tags ?? []).map((t) => String(t).toLowerCase()));
    if (tags.has("plural") && (tags.has("nominative") || !tags.has("genitive") && !tags.has("dative") && !tags.has("accusative"))) {
      if (form.form && form.form !== "-" && form.form !== "—") {
        return String(form.form).replace(/^(die|der|das)\s+/i, "").trim();
      }
    }
  }

  // Fallback to head_templates arg "2" or "pl"
  for (const tpl of entry.head_templates ?? []) {
    const pl = tpl?.args?.pl ?? tpl?.args?.["2"];
    if (pl && pl !== "-" && pl !== "—") {
      return String(pl).trim();
    }
  }

  return null;
}

/**
 * Load either a JSONL Wiktextract file or a simple JSON dictionary map into a lookup Map.
 * Keys are `${word.toLowerCase()}::${pos}` as well as fallback `${word.toLowerCase()}`.
 */
export async function loadDictionary(dictPath) {
  const map = new Map();
  const ext = path.extname(dictPath).toLowerCase();

  const indexEntry = (wordKey, record) => {
    const lower = wordKey.toLowerCase();
    if (record.pos) {
      const posKey = `${lower}::${record.pos}`;
      if (!map.has(posKey)) map.set(posKey, record);
    }
    if (!map.has(lower)) map.set(lower, record);
  };

  if (ext === ".json") {
    const raw = JSON.parse(await readFile(dictPath, "utf8"));
    for (const [k, v] of Object.entries(raw)) {
      indexEntry(k, {
        pos: mapWiktextractPos(v.pos) ?? v.pos ?? null,
        article: v.article ?? null,
        plural: v.plural ?? null
      });
    }
    return map;
  }

  // Stream JSONL line by line (handles large Wiktextract/kaikki dumps without OOM)
  const rl = readline.createInterface({
    input: createReadStream(dictPath, { encoding: "utf8" }),
    crlfDelay: Infinity
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry.lang_code && entry.lang_code !== "de") continue;
    if (!entry.word) continue;

    const pos = mapWiktextractPos(entry.pos);
    if (!pos) continue;

    indexEntry(entry.word, {
      pos,
      article: extractArticleFromEntry(entry),
      plural: extractPluralFromEntry(entry)
    });
  }

  return map;
}

/**
 * Enrich an array of Linguaflow word objects using a dictionary lookup Map.
 * Returns { words, changes }.
 */
export function enrichUnitWords(words, dictMap, { force = false } = {}) {
  const changes = [];
  const enriched = words.map((word) => {
    const next = { ...word };
    const lower = String(word.de ?? "").trim().toLowerCase();
    const lookup =
      (word.pos ? dictMap.get(`${lower}::${word.pos}`) : null) || dictMap.get(lower);

    if (!lookup) return next;

    const wordDiff = {};

    if ((!next.pos || force) && lookup.pos && next.pos !== lookup.pos) {
      wordDiff.pos = { from: next.pos ?? null, to: lookup.pos };
      next.pos = lookup.pos;
    }

    if (next.pos === "noun") {
      if ((!next.article || force) && lookup.article && next.article !== lookup.article) {
        wordDiff.article = { from: next.article ?? null, to: lookup.article };
        next.article = lookup.article;
      }
      if ((!next.plural || force) && lookup.plural && next.plural !== lookup.plural) {
        wordDiff.plural = { from: next.plural ?? null, to: lookup.plural };
        next.plural = lookup.plural;
      }
    }

    if (Object.keys(wordDiff).length > 0) {
      changes.push({ id: word.id, de: word.de, diff: wordDiff });
    }
    return next;
  });

  return { words: enriched, changes };
}

function parseCliArgs(argv) {
  const args = { unit: null, dict: null, write: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--unit") args.unit = argv[++i];
    else if (a === "--dict") args.dict = argv[++i];
    else if (a === "--write") args.write = true;
    else if (a === "--force") args.force = true;
  }
  return args;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (!args.unit || !args.dict) {
    console.log("Usage: node tools/enrich.js --unit content/<unit>.json --dict <kaikki.jsonl|dict.json> [--write] [--force]");
    process.exit(1);
  }

  const unitRaw = await readFile(args.unit, "utf8");
  const unitData = JSON.parse(unitRaw);
  const dictMap = await loadDictionary(args.dict);
  const { words, changes } = enrichUnitWords(unitData.words, dictMap, { force: args.force });

  if (changes.length === 0) {
    console.log(`No changes suggested for ${args.unit} (${unitData.words.length} words checked).`);
    return;
  }

  console.log(`${args.write ? "Applying" : "Previewing"} ${changes.length} enrichment(s) in ${args.unit}:`);
  for (const c of changes) {
    console.log(`  - [${c.id}] ${c.de}: ${JSON.stringify(c.diff)}`);
  }

  if (args.write) {
    unitData.words = words;
    await writeFile(args.unit, JSON.stringify(unitData, null, 2) + "\n", "utf8");
    console.log(`Updated ${args.unit}. Run 'npm run validate' to verify.`);
  } else {
    console.log("Dry-run only. Re-run with --write to save changes.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
