/**
 * Runtime exercise generator for Linguaflow lessons, Article Trainer, and Mistake Vault.
 * Generates steps directly from unit word arrays so content stays minimal.
 */

export function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getGenderRulePill(word) {
  const de = word.de ?? "";
  if (de.endsWith("ung") || de.endsWith("heit") || de.endsWith("keit") || de.endsWith("schaft") || de.endsWith("tion")) {
    return `Rule: Nouns ending in -ung / -heit / -keit are always feminine → die ${de}.`;
  }
  if (de.endsWith("chen") || de.endsWith("lein")) {
    return `Rule: Diminutives ending in -chen / -lein are always neuter → das ${de}.`;
  }
  if (de.endsWith("in") && word.article === "die") {
    return `Rule: Female person nouns ending in -in are feminine → die ${de}.`;
  }
  if (de.endsWith("e") && word.article === "die") {
    return `Clue: Many two-syllable nouns ending in -e are feminine → die ${de}.`;
  }
  return `Memorize with article: ${word.article} ${de} (Plural: die ${word.plural || de}).`;
}

function sampleDistractors(targetWord, pool, count = 3) {
  const candidates = pool.filter(
    (w) => w.id !== targetWord.id && w.en.toLowerCase() !== targetWord.en.toLowerCase()
  );
  return shuffle(candidates).slice(0, count);
}

/**
 * Generate an ordered sequence of steps for a lesson.
 */
export function generateLessonSteps(unitData, lesson, { canListen = () => false } = {}) {
  const wordMap = new Map(unitData.words.map((w) => [w.id, w]));
  const lessonWords = lesson.wordIds.map((id) => wordMap.get(id)).filter(Boolean);
  const steps = [];

  steps.push({
    type: "overview",
    id: `${lesson.id}-overview`,
    title: lesson.title,
    grammarNote: lesson.grammarNote,
    dialogue: lesson.dialogue ?? [],
    wordCount: lessonWords.length
  });

  for (const word of lessonWords) {
    steps.push({
      type: "intro",
      id: `${lesson.id}-intro-${word.id}`,
      word
    });
  }

  for (const word of shuffle(lessonWords)) {
    const distractors = sampleDistractors(word, unitData.words, 3);
    const options = shuffle([word, ...distractors]).map((w) => ({
      value: w.id,
      label: w.en,
      isCorrect: w.id === word.id
    }));
    steps.push({
      type: "mc",
      id: `${lesson.id}-mc-${word.id}`,
      word,
      options
    });
  }

  const nouns = lessonWords.filter((w) => w.pos === "noun" && w.article);
  for (const noun of shuffle(nouns)) {
    steps.push({
      type: "article",
      id: `${lesson.id}-art-${noun.id}`,
      word: noun,
      rule: getGenderRulePill(noun)
    });
  }

  const listenCandidates = shuffle(lessonWords).filter((w) => canListen(w)).slice(0, 5);
  for (const word of listenCandidates) {
    const distractors = sampleDistractors(word, unitData.words, 3);
    const options = shuffle([word, ...distractors]).map((w) => ({
      value: w.id,
      label: w.en,
      isCorrect: w.id === word.id
    }));
    steps.push({
      type: "listening",
      id: `${lesson.id}-listen-${word.id}`,
      word,
      options
    });
  }

  const typingWords = shuffle(lessonWords).slice(0, Math.min(5, lessonWords.length));
  for (const word of typingWords) {
    steps.push({
      type: "typing",
      id: `${lesson.id}-type-${word.id}`,
      word
    });
  }

  return steps;
}

/**
 * Generate a standalone Der/Die/Das drill deck from loaded units.
 */
export function generateArticleDeck(unitsData, limit = 15) {
  const allNouns = [];
  for (const unit of unitsData) {
    for (const word of unit.words) {
      if (word.pos === "noun" && word.article) {
        allNouns.push(word);
      }
    }
  }
  return shuffle(allNouns)
    .slice(0, limit)
    .map((word) => ({
      type: "article",
      id: `drill-art-${word.id}`,
      word,
      rule: getGenderRulePill(word)
    }));
}

/**
 * Generate a "Fix your mistakes" review session from unresolved mistake rows.
 */
export function generateMistakeSteps(mistakes, wordsById, allWords, { canListen = () => false } = {}) {
  const steps = [];

  for (const mistake of mistakes) {
    const word = wordsById.get(mistake.wordId);
    if (!word) continue;

    if (mistake.category === "article" && word.article) {
      steps.push({
        type: "article",
        id: `fix-${mistake.id}`,
        mistakeId: mistake.id,
        previousWrong: mistake.wrongAnswer,
        word,
        rule: mistake.rule || getGenderRulePill(word)
      });
      continue;
    }

    if (mistake.category === "typing") {
      steps.push({
        type: "typing",
        id: `fix-${mistake.id}`,
        mistakeId: mistake.id,
        previousWrong: mistake.wrongAnswer,
        word
      });
      continue;
    }

    const useListening = mistake.category === "listening" && canListen(word);
    const distractors = sampleDistractors(word, allWords, 3);
    const options = shuffle([word, ...distractors]).map((w) => ({
      value: w.id,
      label: w.en,
      isCorrect: w.id === word.id
    }));

    steps.push({
      type: useListening ? "listening" : "mc",
      id: `fix-${mistake.id}`,
      mistakeId: mistake.id,
      previousWrong: mistake.wrongAnswer,
      word,
      options
    });
  }

  return steps;
}
