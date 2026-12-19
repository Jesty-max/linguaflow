import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const VALID_POS = new Set([
  "noun",
  "verb",
  "adj",
  "adv",
  "pron",
  "prep",
  "conj",
  "interj",
  "phrase",
  "num"
]);
const VALID_ARTICLES = new Set(["der", "die", "das"]);
const UNIT_ID_RE = /^(a1|a2|b1)-u[0-9]{2}$/;
const WORD_ID_RE = /^(a1|a2|b1)-[0-9]{4}$/;
const LESSON_ID_RE = /^(a1|a2|b1)-u[0-9]{2}-l[0-9]+$/;

const ALLOWED_UNIT_KEYS = new Set(["unit", "title", "grammarFocus", "words", "lessons"]);
const ALLOWED_WORD_KEYS = new Set([
  "id",
  "de",
  "en",
  "pos",
  "article",
  "plural",
  "tags",
  "exampleDe",
  "exampleEn",
  "audio",
  "notes"
]);
const ALLOWED_LESSON_KEYS = new Set(["id", "title", "wordIds", "grammarNote", "dialogue"]);

function checkAllowedKeys(obj, allowed, label, errors) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      errors.push(`${label}: unexpected property "${key}"`);
    }
  }
}

async function readJson(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const raw = await readFile(fullPath, "utf8");
  return JSON.parse(raw);
}

async function main() {
  const errors = [];
  const warnings = [];

  let unitsIndex;
  try {
    await readJson("content/schema.json");
    unitsIndex = await readJson("content/units.json");
  } catch (err) {
    console.error(`FATAL: Failed to load content/schema.json or content/units.json: ${err.message}`);
    process.exit(1);
  }

  if (!Array.isArray(unitsIndex.units) || unitsIndex.units.length === 0) {
    errors.push("content/units.json: 'units' must be a non-empty array");
  }

  const seenWordIds = new Map();
  const seenDePos = new Map();
  let totalWords = 0;
  let totalNouns = 0;
  let totalLessons = 0;

  for (const entry of unitsIndex.units ?? []) {
    const label = `units.json[${entry.id ?? "?"}]`;
    if (!entry.id || !UNIT_ID_RE.test(entry.id)) {
      errors.push(`${label}: invalid unit id "${entry.id}"`);
    }
    if (!entry.file || typeof entry.file !== "string") {
      errors.push(`${label}: missing file path`);
      continue;
    }

    let unitData;
    try {
      unitData = await readJson(entry.file);
    } catch (err) {
      errors.push(`${entry.file}: failed to read/parse JSON (${err.message})`);
      continue;
    }

    checkAllowedKeys(unitData, ALLOWED_UNIT_KEYS, entry.file, errors);

    if (unitData.unit !== entry.id) {
      errors.push(`${entry.file}: unit "${unitData.unit}" does not match units.json id "${entry.id}"`);
    }
    if (unitData.title !== entry.title) {
      warnings.push(`${entry.file}: title differs from units.json ("${unitData.title}" vs "${entry.title}")`);
    }
    if (typeof unitData.grammarFocus !== "string" || unitData.grammarFocus.trim().length < 2) {
      errors.push(`${entry.file}: missing or invalid grammarFocus`);
    }

    if (!Array.isArray(unitData.words) || unitData.words.length === 0) {
      errors.push(`${entry.file}: 'words' must be a non-empty array`);
      continue;
    }

    const unitWordIds = new Set();

    for (const word of unitData.words) {
      const wLabel = `${entry.file} -> word[${word.id ?? word.de ?? "?"}]`;
      checkAllowedKeys(word, ALLOWED_WORD_KEYS, wLabel, errors);

      if (!word.id || !WORD_ID_RE.test(word.id)) {
        errors.push(`${wLabel}: invalid word id "${word.id}"`);
      } else if (seenWordIds.has(word.id)) {
        errors.push(`${wLabel}: duplicate word id "${word.id}" (already in ${seenWordIds.get(word.id)})`);
      } else {
        seenWordIds.set(word.id, entry.file);
        unitWordIds.add(word.id);
      }

      if (typeof word.de !== "string" || word.de.trim().length === 0) {
        errors.push(`${wLabel}: missing 'de'`);
      }
      if (typeof word.en !== "string" || word.en.trim().length === 0) {
        errors.push(`${wLabel}: missing 'en'`);
      }
      if (!VALID_POS.has(word.pos)) {
        errors.push(`${wLabel}: invalid pos "${word.pos}"`);
      }

      const normalizedDe =
        word.pos === "pron" ? (word.de ?? "").trim() : (word.de ?? "").trim().toLowerCase();
      const dePosKey = `${normalizedDe}::${word.pos}`;
      if (seenDePos.has(dePosKey)) {
        errors.push(`${wLabel}: duplicate entry "${word.de}" (${word.pos}) already in ${seenDePos.get(dePosKey)}`);
      } else {
        seenDePos.set(dePosKey, entry.file);
      }

      if (word.pos === "noun") {
        totalNouns += 1;
        if (!VALID_ARTICLES.has(word.article)) {
          errors.push(`${wLabel}: noun "${word.de}" must have article der/die/das`);
        }
        if (typeof word.plural !== "string" || word.plural.trim().length === 0) {
          errors.push(`${wLabel}: noun "${word.de}" must specify a plural form`);
        }
        if (word.de && word.de[0] !== word.de[0].toUpperCase()) {
          errors.push(`${wLabel}: German noun "${word.de}" must be capitalized`);
        }
      } else {
        if (word.article !== null) {
          errors.push(`${wLabel}: non-noun "${word.de}" must have article: null`);
        }
        if (word.plural !== null) {
          errors.push(`${wLabel}: non-noun "${word.de}" must have plural: null`);
        }
      }

      if (!Array.isArray(word.tags) || word.tags.length === 0) {
        errors.push(`${wLabel}: 'tags' must be a non-empty array`);
      }
      if (typeof word.exampleDe !== "string" || word.exampleDe.trim().length < 2) {
        errors.push(`${wLabel}: missing 'exampleDe'`);
      }
      if (typeof word.exampleEn !== "string" || word.exampleEn.trim().length < 2) {
        errors.push(`${wLabel}: missing 'exampleEn'`);
      }

      totalWords += 1;
    }

    if (!Array.isArray(unitData.lessons) || unitData.lessons.length === 0) {
      errors.push(`${entry.file}: 'lessons' must be a non-empty array`);
      continue;
    }

    const coveredInLessons = new Set();
    const seenLessonIds = new Set();

    for (const lesson of unitData.lessons) {
      const lLabel = `${entry.file} -> lesson[${lesson.id ?? "?"}]`;
      checkAllowedKeys(lesson, ALLOWED_LESSON_KEYS, lLabel, errors);

      if (!lesson.id || !LESSON_ID_RE.test(lesson.id)) {
        errors.push(`${lLabel}: invalid lesson id "${lesson.id}"`);
      } else if (seenLessonIds.has(lesson.id)) {
        errors.push(`${lLabel}: duplicate lesson id "${lesson.id}"`);
      } else {
        seenLessonIds.add(lesson.id);
      }

      if (typeof lesson.title !== "string" || lesson.title.trim().length < 2) {
        errors.push(`${lLabel}: missing title`);
      }

      if (!Array.isArray(lesson.wordIds) || lesson.wordIds.length === 0) {
        errors.push(`${lLabel}: 'wordIds' must be a non-empty array`);
      } else {
        for (const wId of lesson.wordIds) {
          if (!unitWordIds.has(wId)) {
            errors.push(`${lLabel}: wordId "${wId}" does not exist in unit words`);
          } else {
            coveredInLessons.add(wId);
          }
        }
      }

      if (typeof lesson.grammarNote !== "string" || lesson.grammarNote.trim().length < 5) {
        errors.push(`${lLabel}: missing grammarNote`);
      } else {
        const noteWords = lesson.grammarNote.trim().split(/\s+/).length;
        if (noteWords > 120) {
          warnings.push(`${lLabel}: grammarNote is ${noteWords} words (target <= 120)`);
        }
      }

      if (lesson.dialogue !== undefined) {
        if (!Array.isArray(lesson.dialogue)) {
          errors.push(`${lLabel}: dialogue must be an array`);
        } else {
          for (const line of lesson.dialogue) {
            if (!line.speaker || !line.de || !line.en) {
              errors.push(`${lLabel}: dialogue line missing speaker/de/en`);
            }
          }
        }
      }

      totalLessons += 1;
    }

    for (const wId of unitWordIds) {
      if (!coveredInLessons.has(wId)) {
        warnings.push(`${entry.file}: word "${wId}" is not assigned to any lesson`);
      }
    }
  }

  if (warnings.length > 0) {
    console.warn("WARNINGS:");
    for (const w of warnings) console.warn(`  - ${w}`);
  }

  if (errors.length > 0) {
    console.error("VALIDATION FAILED:");
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  console.log(
    `VALIDATION PASSED: ${unitsIndex.units.length} unit(s), ${totalLessons} lesson(s), ${totalWords} word(s) (${totalNouns} nouns).`
  );
}

main();
