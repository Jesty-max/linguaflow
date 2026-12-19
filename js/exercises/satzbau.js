/**
 * Satzbau (German Word Order) puzzle bank & evaluator.
 * Uses the classic topological fields: Vorfeld | Verb (V2) | Mittelfeld | Verb-End.
 */

export const SATZBAU_SLOTS = [
  { key: "vorfeld", label: "Vorfeld (Pos 1)", colorVar: "--slot-vorfeld" },
  { key: "verb", label: "Verb (V2)", colorVar: "--slot-verb" },
  { key: "mittelfeld", label: "Mittelfeld", colorVar: "--slot-mittelfeld" },
  { key: "verbEnd", label: "Verb-End", colorVar: "--slot-verbend" }
];

export const SATZBAU_PUZZLES = [
  {
    id: "sb-01",
    en: "I drink coffee in the mornings.",
    rule: "Basic V2 order: Subject (Ich) in Vorfeld, conjugated verb (trinke) in Position 2, details in Mittelfeld.",
    slots: { vorfeld: "Ich", verb: "trinke", mittelfeld: "morgens Kaffee", verbEnd: "" }
  },
  {
    id: "sb-02",
    en: "Today I am learning German.",
    rule: "When time (Heute) takes Position 1 (Vorfeld), the conjugated verb (lerne) MUST stay in Position 2, pushing 'ich' into the Mittelfeld!",
    slots: { vorfeld: "Heute", verb: "lerne", mittelfeld: "ich Deutsch", verbEnd: "" }
  },
  {
    id: "sb-03",
    en: "I get up at seven o'clock.",
    rule: "Separable verb 'aufstehen': the stem 'stehe' stays in Position 2, and the prefix 'auf' goes to Verb-End.",
    slots: { vorfeld: "Ich", verb: "stehe", mittelfeld: "um sieben Uhr", verbEnd: "auf" }
  },
  {
    id: "sb-04",
    en: "Tomorrow we are grocery shopping at the supermarket.",
    rule: "Time first (Morgen) → verb in Pos 2 (kaufen) → subject + place in Mittelfeld (wir im Supermarkt) → separable prefix at Verb-End (ein).",
    slots: { vorfeld: "Morgen", verb: "kaufen", mittelfeld: "wir im Supermarkt", verbEnd: "ein" }
  },
  {
    id: "sb-05",
    en: "I can swim very well.",
    rule: "Modal verb 'kann' sits in Position 2 and sends the main infinitive 'schwimmen' to Verb-End.",
    slots: { vorfeld: "Ich", verb: "kann", mittelfeld: "sehr gut", verbEnd: "schwimmen" }
  },
  {
    id: "sb-06",
    en: "In Cologne we have to transfer trains.",
    rule: "Place first (In Köln) → modal verb in Pos 2 (müssen) → subject in Mittelfeld (wir) → separable infinitive stays together at Verb-End (umsteigen).",
    slots: { vorfeld: "In Köln", verb: "müssen", mittelfeld: "wir", verbEnd: "umsteigen" }
  },
  {
    id: "sb-07",
    en: "In the evenings my father watches TV.",
    rule: "Adverb 'Abends' in Vorfeld pulls 'sieht' into Position 2; the separable prefix 'fern' jumps to Verb-End.",
    slots: { vorfeld: "Abends", verb: "sieht", mittelfeld: "mein Vater", verbEnd: "fern" }
  },
  {
    id: "sb-08",
    en: "She is taking her umbrella along today.",
    rule: "Separable verb 'mitnehmen': conjugated 'nimmt' sits in Position 2, and 'mit' finishes the sentence at Verb-End.",
    slots: { vorfeld: "Sie", verb: "nimmt", mittelfeld: "heute den Regenschirm", verbEnd: "mit" }
  },
  {
    id: "sb-09",
    en: "On Friday we are inviting our friends.",
    rule: "Time expression (Am Freitag) in Vorfeld → verb (laden) in Pos 2 → subject + object (wir unsere Freunde) → prefix (ein) at Verb-End.",
    slots: { vorfeld: "Am Freitag", verb: "laden", mittelfeld: "wir unsere Freunde", verbEnd: "ein" }
  },
  {
    id: "sb-10",
    en: "Would you like to order a coffee?",
    rule: "Modal-like 'möchten' goes in Position 2 and pushes the infinitive 'bestellen' to Verb-End.",
    slots: { vorfeld: "Sie", verb: "möchten", mittelfeld: "einen Kaffee", verbEnd: "bestellen" }
  },
  {
    id: "sb-11",
    en: "First I tidy up my room.",
    rule: "'Zuerst' in Vorfeld keeps 'räume' in Position 2 and sends 'auf' to Verb-End.",
    slots: { vorfeld: "Zuerst", verb: "räume", mittelfeld: "ich mein Zimmer", verbEnd: "auf" }
  },
  {
    id: "sb-12",
    en: "We are allowed to sit outside today.",
    rule: "Modal 'dürfen' in Pos 2 + adverb/place in Mittelfeld + infinitive 'sitzen' at Verb-End.",
    slots: { vorfeld: "Wir", verb: "dürfen", mittelfeld: "heute draußen", verbEnd: "sitzen" }
  },
  {
    id: "sb-13",
    en: "The train departs from platform four.",
    rule: "Separable verb 'abfahren': 'fährt' (stem-changing!) in Position 2, 'ab' at Verb-End.",
    slots: { vorfeld: "Der Zug", verb: "fährt", mittelfeld: "von Gleis vier", verbEnd: "ab" }
  },
  {
    id: "sb-14",
    en: "Afterward I will call you right away.",
    rule: "'Danach' in Vorfeld → 'rufe' in Position 2 → 'ich dich sofort' in Mittelfeld → 'an' at Verb-End.",
    slots: { vorfeld: "Danach", verb: "rufe", mittelfeld: "ich dich sofort", verbEnd: "an" }
  },
  {
    id: "sb-15",
    en: "Please fill out this form!",
    rule: "Polite imperative puts the verb (Füllen) in Position 1/Verb slot, subject 'Sie' + object in Mittelfeld, and 'aus' at Verb-End.",
    slots: { vorfeld: "", verb: "Füllen", mittelfeld: "Sie dieses Formular", verbEnd: "aus" }
  }
];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getPuzzleTiles(puzzle) {
  const tiles = [];
  for (const slot of SATZBAU_SLOTS) {
    const text = puzzle.slots[slot.key];
    if (text) {
      tiles.push({
        id: `${puzzle.id}-${slot.key}`,
        text,
        expectedSlot: slot.key
      });
    }
  }
  return shuffle(tiles);
}

export function formatPuzzleSentence(slotsObj) {
  const parts = SATZBAU_SLOTS.map((s) => (slotsObj[s.key] || "").trim()).filter(Boolean);
  if (parts.length === 0) return "";
  const joined = parts.join(" ");
  return /[.!?]$/.test(joined) ? joined : `${joined}.`;
}

export function gradeSatzbau(userSlots, puzzle) {
  const slotResults = {};
  let allCorrect = true;

  for (const slot of SATZBAU_SLOTS) {
    const expected = (puzzle.slots[slot.key] || "").trim();
    const actual = (userSlots[slot.key] || "").trim();
    const ok = expected === actual;
    slotResults[slot.key] = { ok, expected, actual };
    if (!ok) allCorrect = false;
  }

  return {
    correct: allCorrect,
    slotResults,
    expectedSentence: formatPuzzleSentence(puzzle.slots),
    rule: puzzle.rule
  };
}

export function generateSatzbauDeck(limit = 8) {
  return shuffle(SATZBAU_PUZZLES).slice(0, limit);
}
