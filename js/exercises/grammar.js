/**
 * Milestone 3 Grammar Trainers:
 * 1. Verb Conjugation Drills (regular, stem-changing, modals, separable prefixes)
 * 2. Case Trainer (Accusative first, then Dative) with reference tables
 */

import { foldGermanDiacritics } from "../grader.js";

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const CONJUGATION_ITEMS = [
  {
    id: "conj-01",
    infinitive: "sein",
    pronoun: "ich",
    prefix: null,
    answer: "bin",
    sentenceTemplate: "Ich ___ aus Österreich.",
    en: "I am from Austria.",
    rule: "'sein' is completely irregular: ich bin, du bist, er/sie ist, wir/Sie sind."
  },
  {
    id: "conj-02",
    infinitive: "sein",
    pronoun: "du",
    prefix: null,
    answer: "bist",
    sentenceTemplate: "Du ___ sehr freundlich.",
    en: "You are very friendly.",
    rule: "'sein' with du → du bist."
  },
  {
    id: "conj-03",
    infinitive: "haben",
    pronoun: "du",
    prefix: null,
    answer: "hast",
    sentenceTemplate: "___ du heute Zeit?",
    en: "Do you have time today?",
    rule: "'haben' drops the 'b' for du and er/sie: du hast, er/sie hat."
  },
  {
    id: "conj-04",
    infinitive: "fahren",
    pronoun: "er",
    prefix: null,
    answer: "fährt",
    sentenceTemplate: "Er ___ mit dem Zug nach Köln.",
    en: "He is traveling to Cologne by train.",
    rule: "Stem-changing verb (a → ä): fahren → du fährst, er/sie fährt."
  },
  {
    id: "conj-05",
    infinitive: "lesen",
    pronoun: "du",
    prefix: null,
    answer: "liest",
    sentenceTemplate: "Was ___ du gerade?",
    en: "What are you reading right now?",
    rule: "Stem-changing verb (e → ie): lesen → du liest, er/sie liest."
  },
  {
    id: "conj-06",
    infinitive: "sprechen",
    pronoun: "sie (she)",
    prefix: null,
    answer: "spricht",
    sentenceTemplate: "Sie ___ sehr gut Deutsch.",
    en: "She speaks German very well.",
    rule: "Stem-changing verb (e → i): sprechen → du sprichst, er/sie spricht."
  },
  {
    id: "conj-07",
    infinitive: "nehmen",
    pronoun: "du",
    prefix: null,
    answer: "nimmst",
    sentenceTemplate: "___ du einen Kaffee mit Milch?",
    en: "Are you taking a coffee with milk?",
    rule: "Irregular stem change: nehmen → du nimmst, er/sie nimmt."
  },
  {
    id: "conj-08",
    infinitive: "können",
    pronoun: "ich",
    prefix: null,
    answer: "kann",
    sentenceTemplate: "Ich ___ gut schwimmen.",
    en: "I can swim well.",
    rule: "Modal verbs have no -e ending for ich and er/sie: ich kann, er/sie kann."
  },
  {
    id: "conj-09",
    infinitive: "müssen",
    pronoun: "du",
    prefix: null,
    answer: "musst",
    sentenceTemplate: "Du ___ heute früh aufstehen.",
    en: "You have to get up early today.",
    rule: "Modal verb müssen loses its umlaut in singular: ich muss, du musst, er muss."
  },
  {
    id: "conj-10",
    infinitive: "aufstehen",
    pronoun: "ich",
    prefix: "auf",
    answer: "stehe",
    sentenceTemplate: "Ich ___ um sieben Uhr ___.",
    en: "I get up at seven o'clock.",
    rule: "Separable verb 'aufstehen': conjugate 'stehen' (ich stehe) and send 'auf' to the end."
  },
  {
    id: "conj-11",
    infinitive: "einkaufen",
    pronoun: "er",
    prefix: "ein",
    answer: "kauft",
    sentenceTemplate: "Er ___ im Supermarkt ___.",
    en: "He shops at the supermarket.",
    rule: "Separable verb 'einkaufen': 'kauft' sits in Pos 2, 'ein' goes to the end."
  },
  {
    id: "conj-12",
    infinitive: "fernsehen",
    pronoun: "er",
    prefix: "fern",
    answer: "sieht",
    sentenceTemplate: "Abends ___ er oft ___.",
    en: "In the evening he often watches TV.",
    rule: "Separable + stem change (e → ie)! sehen → er sieht, plus 'fern' at the end."
  },
  {
    id: "conj-13",
    infinitive: "anfangen",
    pronoun: "der Kurs (es/er)",
    prefix: "an",
    answer: "fängt",
    sentenceTemplate: "Der Kurs ___ um neun Uhr ___.",
    en: "The course starts at nine o'clock.",
    rule: "Separable + stem change (a → ä): anfangen → es fängt ... an."
  },
  {
    id: "conj-14",
    infinitive: "mitnehmen",
    pronoun: "wir",
    prefix: "mit",
    answer: "nehmen",
    sentenceTemplate: "Wir ___ den Stadtplan ___.",
    en: "We are taking the city map along.",
    rule: "For 'wir' and 'Sie', the stem stays regular (nehmen) and 'mit' goes to the end."
  },
  {
    id: "conj-15",
    infinitive: "abfahren",
    pronoun: "der Zug (er)",
    prefix: "ab",
    answer: "fährt",
    sentenceTemplate: "Der Zug ___ pünktlich ___.",
    en: "The train departs on time.",
    rule: "Separable + stem change (a → ä): abfahren → der Zug fährt ... ab."
  },
  {
    id: "conj-16",
    infinitive: "einladen",
    pronoun: "du",
    prefix: "ein",
    answer: "lädst",
    sentenceTemplate: "Wen ___ du zur Party ___?",
    en: "Whom are you inviting to the party?",
    rule: "Separable + stem change (a → ä): einladen → du lädst ... ein."
  }
];

export function generateConjugationDeck(limit = 10) {
  return shuffle(CONJUGATION_ITEMS).slice(0, limit);
}

function cleanStr(val) {
  return String(val ?? "").trim().replace(/\s+/g, " ");
}

export function gradeConjugation({ verbInput, prefixInput = "" }, item) {
  const vRaw = cleanStr(verbInput);
  const pRaw = cleanStr(prefixInput);
  const vLower = vRaw.toLowerCase();
  const pLower = pRaw.toLowerCase();

  const expectedVerb = item.answer;
  const expectedPrefix = item.prefix || "";

  const verbOk =
    vLower === expectedVerb.toLowerCase() ||
    foldGermanDiacritics(vLower) === foldGermanDiacritics(expectedVerb).toLowerCase();

  const prefixOk = !expectedPrefix || pLower === expectedPrefix.toLowerCase();

  const usedDigraph =
    verbOk && vLower !== expectedVerb.toLowerCase() && /[äöüß]/i.test(expectedVerb);

  const correct = verbOk && prefixOk;
  const expectedFull = expectedPrefix ? `${expectedVerb} ... ${expectedPrefix}` : expectedVerb;

  let tip = item.rule;
  if (correct && usedDigraph) {
    tip = `Tip: use umlauts (${expectedVerb}) when possible. ${item.rule}`;
  } else if (verbOk && !prefixOk) {
    tip = `Right verb (${expectedVerb}), missing/wrong separable prefix "${expectedPrefix}". ${item.rule}`;
  }

  return {
    correct,
    expected: expectedFull,
    tip
  };
}

export const CASE_REFERENCE_TABLE = {
  definite: [
    { caseName: "Nominative (Subject)", m: "der", f: "die", n: "das", pl: "die" },
    { caseName: "Accusative (Direct Object)", m: "den", f: "die", n: "das", pl: "die" },
    { caseName: "Dative (Indirect / Prep.)", m: "dem", f: "der", n: "dem", pl: "den (+n)" }
  ],
  indefinite: [
    { caseName: "Nominative", m: "ein", f: "eine", n: "ein", pl: "keine" },
    { caseName: "Accusative", m: "einen", f: "eine", n: "ein", pl: "keine" },
    { caseName: "Dative", m: "einem", f: "einer", n: "einem", pl: "keinen (+n)" }
  ]
};

export const CASE_ITEMS = [
  // Accusative items
  {
    id: "case-acc-01",
    caseType: "accusative",
    prompt: "Ich suche ___ Schlüssel.",
    nounHint: "der Schlüssel (m.)",
    en: "I am looking for the key.",
    options: ["der", "den", "dem", "das"],
    answer: "den",
    rule: "Accusative (direct object after 'suchen'): masculine 'der' changes to 'den'."
  },
  {
    id: "case-acc-02",
    caseType: "accusative",
    prompt: "Wir möchten ___ Kaffee, bitte.",
    nounHint: "der Kaffee (m., indefinite)",
    en: "We would like a coffee, please.",
    options: ["ein", "eine", "einen", "einem"],
    answer: "einen",
    rule: "Accusative (direct object after 'möchten'): masculine 'ein' changes to 'einen'."
  },
  {
    id: "case-acc-03",
    caseType: "accusative",
    prompt: "Das Geschenk ist für ___ Freund.",
    nounHint: "mein Freund (m.)",
    en: "The gift is for my friend.",
    options: ["mein", "meinen", "meinem", "meiner"],
    answer: "meinen",
    rule: "The preposition 'für' ALWAYS takes Accusative → masculine 'mein' becomes 'meinen'."
  },
  {
    id: "case-acc-04",
    caseType: "accusative",
    prompt: "Wir gehen durch ___ Park.",
    nounHint: "der Park (m.)",
    en: "We are walking through the park.",
    options: ["der", "den", "dem", "die"],
    answer: "den",
    rule: "'durch' ALWAYS takes Accusative → masculine 'der Park' becomes 'den Park'."
  },
  {
    id: "case-acc-05",
    caseType: "accusative",
    prompt: "Sie hat leider ___ Balkon.",
    nounHint: "der Balkon (m., negated)",
    en: "Unfortunately she has no balcony.",
    options: ["kein", "keine", "keinen", "keinem"],
    answer: "keinen",
    rule: "Negating a masculine direct object ('haben') uses Accusative: 'keinen Balkon'."
  },
  {
    id: "case-acc-06",
    caseType: "accusative",
    prompt: "Er kauft ___ Tasche für die Reise.",
    nounHint: "die Tasche (f., indefinite)",
    en: "He is buying a bag for the trip.",
    options: ["ein", "eine", "einen", "einer"],
    answer: "eine",
    rule: "Feminine nouns stay 'die' / 'eine' in both Nominative and Accusative!"
  },
  {
    id: "case-acc-07",
    caseType: "accusative",
    prompt: "Ohne ___ Stadtplan finde ich das Hotel nicht.",
    nounHint: "der Stadtplan (m.)",
    en: "Without a city map I cannot find the hotel.",
    options: ["ein", "einen", "einem", "einer"],
    answer: "einen",
    rule: "'ohne' ALWAYS takes Accusative → masculine 'ein' becomes 'einen'."
  },
  // Dative items
  {
    id: "case-dat-01",
    caseType: "dative",
    prompt: "Ich fahre mit ___ Zug nach Hamburg.",
    nounHint: "der Zug (m.)",
    en: "I am traveling by train to Hamburg.",
    options: ["der", "den", "dem", "das"],
    answer: "dem",
    rule: "'mit' ALWAYS takes Dative → masculine 'der' becomes 'dem'."
  },
  {
    id: "case-dat-02",
    caseType: "dative",
    prompt: "Sie fährt mit ___ U-Bahn zur Arbeit.",
    nounHint: "die U-Bahn (f.)",
    en: "She goes to work by subway.",
    options: ["die", "der", "dem", "den"],
    answer: "der",
    rule: "'mit' ALWAYS takes Dative → feminine 'die' changes to 'der'!"
  },
  {
    id: "case-dat-03",
    caseType: "dative",
    prompt: "Das Kind spielt mit ___ Ball.",
    nounHint: "ein Ball (m., indefinite)",
    en: "The child is playing with a ball.",
    options: ["ein", "einen", "einem", "einer"],
    answer: "einem",
    rule: "Dative indefinite masculine/neuter ending is '-em': 'mit einem Ball'."
  },
  {
    id: "case-dat-04",
    caseType: "dative",
    prompt: "Wir wohnen bei ___ Familie.",
    nounHint: "meine Familie (f.)",
    en: "We are staying with my family.",
    options: ["meine", "meinen", "meinem", "meiner"],
    answer: "meiner",
    rule: "'bei' ALWAYS takes Dative → feminine 'meine' becomes 'meiner'."
  },
  {
    id: "case-dat-05",
    caseType: "dative",
    prompt: "Sie kommt aus ___ Schweiz.",
    nounHint: "die Schweiz (f.)",
    en: "She comes from Switzerland.",
    options: ["die", "der", "dem", "den"],
    answer: "der",
    rule: "'aus' ALWAYS takes Dative → feminine 'die Schweiz' becomes 'aus der Schweiz'."
  },
  {
    id: "case-dat-06",
    caseType: "dative",
    prompt: "Ich helfe ___ Kollegin bei der Aufgabe.",
    nounHint: "die Kollegin (f.)",
    en: "I am helping the colleague with the task.",
    options: ["die", "der", "dem", "den"],
    answer: "der",
    rule: "The verb 'helfen' takes a Dative object → feminine 'die' becomes 'der'."
  },
  {
    id: "case-dat-07",
    caseType: "dative",
    prompt: "Das Geschenk gefällt ___ Freunden sehr.",
    nounHint: "die Freunde (plural)",
    en: "The friends like the gift very much.",
    options: ["die", "der", "dem", "den"],
    answer: "den",
    rule: "'gefallen' takes Dative → plural 'die' becomes 'den' (and the noun adds -n: Freunden)."
  },
  {
    id: "case-dat-08",
    caseType: "dative",
    prompt: "Seit ___ Jahr lerne ich Deutsch.",
    nounHint: "das Jahr (n., indefinite)",
    en: "I have been learning German for a year.",
    options: ["ein", "eine", "einen", "einem"],
    answer: "einem",
    rule: "'seit' ALWAYS takes Dative → neuter 'ein' becomes 'einem'."
  }
];

export function generateCaseDeck(mode = "mixed", limit = 10) {
  if (mode === "accusative") {
    return shuffle(CASE_ITEMS.filter((i) => i.caseType === "accusative")).slice(0, limit);
  }
  if (mode === "dative") {
    return shuffle(CASE_ITEMS.filter((i) => i.caseType === "dative")).slice(0, limit);
  }
  // Mixed: Accusative first, then Dative (matching M3 progression)
  const half = Math.ceil(limit / 2);
  const acc = shuffle(CASE_ITEMS.filter((i) => i.caseType === "accusative")).slice(0, half);
  const dat = shuffle(CASE_ITEMS.filter((i) => i.caseType === "dative")).slice(0, limit - acc.length);
  return [...acc, ...dat];
}
