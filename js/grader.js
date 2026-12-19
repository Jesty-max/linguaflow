/**
 * Answer grading for German typing exercises.
 * - Accepts ae/oe/ue/ss alternatives to ä/ö/ü/ß with a gentle hint.
 * - In M1-M3 (strictCapitalization = false), accepts lowercase nouns with a tip pill.
 * - In M4 Dictation (strictCapitalization = true), enforces noun capitalization.
 */

function cleanText(str) {
  return String(str ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!?]+$/g, "")
    .trim();
}

export function foldGermanDiacritics(str) {
  return str
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/Ä/g, "Ae")
    .replace(/Ö/g, "Oe")
    .replace(/Ü/g, "Ue")
    .replace(/ß/g, "ss");
}

function hasDiacritic(str) {
  return /[äöüÄÖÜß]/.test(str);
}

/**
 * Grade a typed German answer against an expected word or word object.
 * @param {string} userInput
 * @param {string|{de: string, article?: string|null, pos?: string}} target
 * @param {{ strictCapitalization?: boolean }} [options]
 */
export function gradeTyping(userInput, target, { strictCapitalization = false } = {}) {
  const wordObj = typeof target === "string" ? { de: target, article: null, pos: null } : target;
  const expectedWord = cleanText(wordObj.de);
  const displayExpected = wordObj.article ? `${wordObj.article} ${expectedWord}` : expectedWord;
  const input = cleanText(userInput);

  if (!input) {
    return {
      correct: false,
      exact: false,
      expected: displayExpected,
      tip: `Answer: ${displayExpected}`,
      usedDigraphFallback: false,
      missingCapitalization: false
    };
  }

  // Allow users to include the correct article in front of a noun (e.g. "der Hund" for "Hund")
  const acceptedCandidates = [expectedWord];
  if (wordObj.article) {
    acceptedCandidates.push(`${wordObj.article} ${expectedWord}`);
  }

  // 1. Exact case-sensitive & umlaut-sensitive match
  if (acceptedCandidates.includes(input)) {
    return {
      correct: true,
      exact: true,
      expected: displayExpected,
      tip: null,
      usedDigraphFallback: false,
      missingCapitalization: false
    };
  }

  // 2. Exact case-sensitive match using ae/oe/ue/ss fallback
  const inputFolded = foldGermanDiacritics(input);
  for (const candidate of acceptedCandidates) {
    const candidateFolded = foldGermanDiacritics(candidate);
    if (inputFolded === candidateFolded && hasDiacritic(candidate)) {
      return {
        correct: true,
        exact: false,
        expected: displayExpected,
        tip: `Tip: use umlauts/ß (${expectedWord}) when possible.`,
        usedDigraphFallback: true,
        missingCapitalization: false
      };
    }
  }

  // 3. Case-insensitive comparison (with or without digraph fallback)
  const inputLower = inputFolded.toLowerCase();
  for (const candidate of acceptedCandidates) {
    const candidateLower = foldGermanDiacritics(candidate).toLowerCase();
    if (inputLower === candidateLower) {
      const usedDigraph =
        hasDiacritic(candidate) && input.toLowerCase() !== candidate.toLowerCase() && inputLower === candidateLower;
      const isNoun = wordObj.pos === "noun";

      if (strictCapitalization && isNoun) {
        return {
          correct: false,
          exact: false,
          expected: displayExpected,
          tip: `Nouns must be capitalized → ${displayExpected}`,
          usedDigraphFallback: usedDigraph,
          missingCapitalization: true
        };
      }

      const tip = isNoun
        ? `Tip: capitalize nouns → ${displayExpected}`
        : `Note capitalization → ${expectedWord}`;

      return {
        correct: true,
        exact: false,
        expected: displayExpected,
        tip: usedDigraph ? `${tip} (and use ä/ö/ü/ß)` : tip,
        usedDigraphFallback: usedDigraph,
        missingCapitalization: isNoun
      };
    }
  }

  // 4. Wrong article + right noun check (helpful feedback!)
  if (wordObj.article && /^(der|die|das)\s+/i.test(input)) {
    const parts = input.split(/\s+/);
    const typedArticle = parts[0].toLowerCase();
    const typedRest = foldGermanDiacritics(parts.slice(1).join(" ")).toLowerCase();
    if (typedRest === foldGermanDiacritics(expectedWord).toLowerCase() && typedArticle !== wordObj.article) {
      return {
        correct: false,
        exact: false,
        expected: displayExpected,
        tip: `Right noun, wrong article: "${wordObj.de}" is ${wordObj.article} ${wordObj.de}, not ${typedArticle}.`,
        usedDigraphFallback: false,
        missingCapitalization: false
      };
    }
  }

  return {
    correct: false,
    exact: false,
    expected: displayExpected,
    tip: `Expected: ${displayExpected}`,
    usedDigraphFallback: false,
    missingCapitalization: false
  };
}
