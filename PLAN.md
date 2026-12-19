# Linguaflow: Final Lean Build Plan (PWA, A1–B1)

A scoped-down, content-first plan for building an offline-capable German learning Progressive Web App (PWA) for phone and laptop, revised from the original A1–C2 blueprint. The goal: ship a usable, installable app within days, then grow it only from real study needs.

---

## 1. Guiding Principles

1. **Content before code.** A lesson app with 20 words is useless; one with 300 good words and a plain UI is useful. Content gets its own milestones and targets.
2. **Use it before you extend it.** Each milestone ends with a real study period (5–7 days). What annoys you during that week decides what gets built next.
3. **Local-first.** One user, no accounts, no server. Add a backend only if a real need appears (multi-device sync or other users).
4. **Nothing past B1 is planned.** C1/C2, AI tutor, and exam mocks stay in the parking lot, not on the roadmap.
5. **Never lose progress.** JSON export/import of all data ships in Milestone 1, not later.

---

## 2. Key Decisions

| Topic | Original Plan | Final Decision | Why |
| :--- | :--- | :--- | :--- |
| **Backend** | PHP + MySQL from Phase 2 | None at first. Static HTML/CSS/JS served by XAMPP locally and static HTTPS host for phone | Single user does not need accounts or a server database |
| **Storage** | `localStorage` | IndexedDB (native Promise wrapper in `js/store.js` or vendored local `js/lib/idb.js`) | Larger, structured, queryable data; zero CDN dependencies offline |
| **Mobile & Desktop** | Responsive site only | Installable PWA (`manifest.webmanifest` + `sw.js`) from Milestone 1 | Sits on phone home screen and laptop desktop; works offline |
| **Audio** | Browser TTS only | `speechSynthesis` (`de-DE`) + pre-generated MP3 overrides in `audio/` | Voice quality and offline availability vary by OS |
| **Listening fallback** | Always show listening steps | Skip generated `listening` steps if no `de-DE` voice and no MP3 exist for that word | Prevents unsolvable questions mid-lesson |
| **Speech recognition** | Pillar of Phase 4 | Optional experiment after B1 | Unreliable, Chrome-centric, auto-corrects learner errors |
| **Scope** | A1 to C2, 4 phases | A1 to B1, 5 milestones + Parking Lot | Realistic for a solo builder |
| **Progress safety** | Not covered | JSON export/import + weekly backup reminder + `navigator.storage.persist()` | Browser storage can be evicted |
| **Lesson authoring** | Steps written by hand | Lessons list `wordIds`, a grammar note, and optional dialogue; player generates exercises from `words` | Hand-writing steps for 2,500 words causes burnout by Unit 5 |
| **Phone & laptop** | Not covered | Phone = primary study device; laptop = build/test; JSON export/import when switching | IndexedDB is per device and browser |
| **Noun capitalization** | Required in typing | Accepted with a tip pill in M1; enforced strictly only in Dictation mode (M4) | Mobile keyboards don't auto-capitalize mid-sentence |
| **Tools & tests runtime** | Unspecified | **Node.js** (ESM + built-in `node:test`, zero `npm install` needed) | Shares exact `srs.js` and grading logic with the browser app |

---

## 3. Scope

### In Scope (A1 to B1)
- Learning path with units and lessons (indexed via `content/units.json`)
- Lesson player: intro cards, multiple choice, typing with umlaut buttons, word-bank sentence builder
- *Der / Die / Das* article trainer with color coding and rule pills
- SM-2 SRS flashcards (vocabulary and sentence cards)
- Mistake vault (*"Fix your mistakes"* session)
- Two-speed audio (normal `1.0x` and slow `0.7x`)
- Progress stats, daily streak, XP
- JSON export/import and offline PWA installability

### Parking Lot (Revisit Only After Finishing B1 & Using for 1 Month)
- User accounts and PHP/MySQL sync
- Speech recognition and pronunciation scoring
- AI tutor, roleplay, and writing corrector
- Goethe / Telc / TestDaF mock exams
- C1 / C2 content and D-A-CH dialect packs
- Placement test (you can simply pick your starting unit)

---

## 4. Content Pipeline

Content is the main bottleneck, so it is explicitly structured and automated where possible.

### Sources

| Need | Source | Notes |
| :--- | :--- | :--- |
| Word list & frequency | Frequency list (e.g., Leipzig/Wortschatz) or Goethe A1/A2/B1 lists | Verify license before bundling; record in `CREDITS.md` |
| Genders, plurals, POS | Wiktionary data (e.g., Wiktextract dumps) via `tools/enrich.js` | Verify article and plural per noun |
| Example sentences | Tatoeba (CC BY 2.0 FR; keep attribution) or curated sentences | Prefer short sentences using mostly known words |
| Audio | Browser TTS (`de-DE`), plus optional MP3s for core phrases | Store in `audio/` |
| Drafting help | AI-generated lesson/explanation drafts | Always review; AI makes gender and grammar mistakes |

### Content Data Format

1. **`content/units.json`** — Master index of units so the static app knows which unit files to load without directory listing:
```json
{
  "units": [
    { "id": "a1-u01", "cefr": "A1", "order": 1, "file": "content/a1-u01.json", "title": "Greetings & Introductions" }
  ]
}
```

2. **One JSON file per unit (`content/a1-u01.json`, etc.):**
```json
{
  "unit": "a1-u01",
  "title": "Greetings & Introductions",
  "grammarFocus": "sein (present), personal pronouns",
  "words": [
    {
      "id": "a1-0001",
      "de": "Hallo",
      "en": "hello",
      "pos": "interj",
      "article": null,
      "plural": null,
      "tags": ["greeting"],
      "exampleDe": "Hallo, ich bin Anna.",
      "exampleEn": "Hello, I am Anna."
    }
  ],
  "lessons": [
    {
      "id": "a1-u01-l1",
      "title": "Saying Hello",
      "wordIds": ["a1-0001", "a1-0002", "a1-0003"],
      "grammarNote": "ich bin = I am; sein changes with every pronoun.",
      "dialogue": [
        { "speaker": "Anna", "de": "Hallo, ich bin Anna.", "en": "Hello, I am Anna." }
      ]
    }
  ]
}
```

### Runtime Exercise Generation
The lesson player generates steps directly from each unit's `words` array (hand-written steps stay optional for tricky grammar drills):
- **Intro cards:** Word, article/plural, example sentence, audio.
- **Multiple choice:** German → English, with distractors sampled from the same unit.
- **Der / Die / Das:** One question per noun that has an article.
- **Typing:** English prompt → German answer, with umlaut buttons and tolerant grading.
- **Listening:** Audio plays and learner picks meaning (auto-skipped if no `de-DE` voice and no MP3 exist for that word).

### Quality Checklist (Before Shipping Any Unit)
- Every noun has the correct article and plural form.
- Every example sentence is natural and uses mostly known words.
- No duplicate word IDs or duplicate target words across units.
- Every word has at least one example sentence.
- Grammar note is under ~120 words and includes two examples.
- At least 10% of entries are spot-checked against a second source or native speaker.

### Content Targets

| Milestone | Cumulative Words | Cumulative Units | Sentences |
| :--- | :---: | :---: | :---: |
| **M1** | 150 | 3 | 150 |
| **M2** | 300 | 6 | 300 |
| **M3** | 700 | 12 | 700 |
| **M4** | 1,500 | 20 (A2 complete) | 1,500 |
| **M5** | 2,500 | 30 (B1 core) | 2,500 |

> *Note:* Word counts are targets, not release gates. Features ship when they work; remaining units can follow incrementally. `tools/enrich.js` is built in M2 so manual time goes to reviewing edge cases and example sentences rather than typing dictionary metadata by hand.

---

## 5. Milestones

### Milestone 0: Setup & Content Spike (1–2 days)
- Create folder structure, initialize Git repo (`git init`), confirm Node CLI for `tools/` and `tests/`.
- Write `content/schema.json`, `content/units.json`, and `CREDITS.md`.
- Author Unit 1 (`content/a1-u01.json`, ~50 words with example sentences and lessons).
- Build `tools/validate.js` and run it against `units.json` and `a1-u01.json`.
- **Done when:** Unit 1 validates cleanly, loads from JSON in the browser at `http://localhost/Linguaflow`, and plays German audio.

### Milestone 1: A1 Core MVP + Installable PWA (~1 week)
- **Home screen:** Unit list from `units.json`, streak, XP, *"Review due cards"* button, backup status indicator.
- **Lesson player:** Intro cards + auto-generated steps (multiple choice, *der/die/das*, typing, listening with voice fallback).
- **Typing grading:** Umlaut buttons (`ä`, `ö`, `ü`, `ß`), accepts `ae`/`oe`/`ue`/`ss` with a gentle hint, accepts lowercase nouns with a tip pill (*"Tip: capitalize nouns → der Hund"*).
- **Der / Die / Das trainer:** Gender color coding + rule pill on wrong answers.
- **SRS flashcards:** SM-2 + intra-session learning steps (Section 7).
- **Two-speed audio:** Normal (`1.0x`) and slow (`0.7x`) with a clear notice if no German voice is installed.
- **Export / Import:** Full IndexedDB JSON export/import + *"last backed up"* indicator.
- **Basic PWA + HTTPS Deploy:** `manifest.webmanifest`, `192x192` & `512x512` icons, `sw.js`, plus a 5-minute static deploy to GitHub Pages / Netlify / Cloudflare Pages (HTTPS required to install on phone).
- **Content:** 3 units (~150 words, 150 sentences).
- **Use-it week:** Study 15 minutes/day on your phone; keep a notes file of bugs, friction, and missing features.

### Milestone 2: Content & Polish (1–2 weeks)
- Units 4–6 (~300 cumulative words).
- Build `tools/enrich.js` to auto-fill article, plural, and part of speech from Wiktionary/Wiktextract data.
- **Mistake vault:** Missed answers collected into a *"Fix your mistakes"* drill.
- **Progress screen:** Words learned, accuracy by category, streak calendar.
- Extend `sw.js` for audio/content updates, add dark mode and desktop keyboard shortcuts.
- Fix the top 5 annoyances from your M1 study notes.

### Milestone 3: Word Order & Grammar (2–3 weeks)
- **Satzbau** drag-and-drop sentence builder with *Vorfeld / Verb / Mittelfeld / Verb-end* color slots.
- Verb conjugation drills including separable prefixes.
- Case trainer (Accusative first, then Dative) with reference tables.
- Units 7–12 (~700 cumulative words), drafted with `enrich.js` and reviewed.

### Milestone 4: A2 Completion (3–4 weeks)
- Modal verbs, *Perfekt*, subordinate clauses (*weil, dass, wenn*).
- **Graded reader:** Short stories with click-to-translate and *"Add to flashcards"*.
- **Dictation mode:** Diff feedback on endings; strict noun capitalization enforced here.
- Units 13–20 (~1,500 cumulative words target).

### Milestone 5: B1 Core (4–6 weeks)
- *Präteritum*, Genitive, adjective endings, relative clauses, Passive, *Konjunktiv II*.
- Cloze and error-spotting exercises.
- Longer graded readings (200–400 words).
- Units 21–30 (~2,500 cumulative words target).

### Decision Gate After Every Milestone
1. Did I actually study with the app daily during the use-it week?
2. What is the single most annoying friction point, and is it fixed?
3. Do I need a backend or multi-device sync yet? *(Default: No.)*

---

## 6. Technical Architecture

### Stack
- **Frontend:** Vanilla JS (ES modules) — zero build step.
- **Styling:** Plain CSS with custom properties (light/dark themes, gender colors).
- **Storage:** IndexedDB (local Promise wrapper in `js/store.js`, or vendored local `js/lib/idb.js` — no CDN imports).
- **Audio:** `speechSynthesis` (`de-DE`) + optional MP3 overrides in `audio/`.
- **Service Worker (`sw.js`) Caching Policy:**
  - **Static shell, icons, audio (`index.html`, `css/*`, `audio/*`, icons):** Versioned cache-first (`linguaflow-v1`).
  - **Content & JS modules (`content/*.json`, `js/*.js`):** Network-first (falling back to cache offline) or stale-while-revalidate with an *"Update available — reload"* prompt so new units and fixes propagate cleanly to your phone.
- **Hosting:** XAMPP (`c:\xampp\htdocs\Linguaflow`) locally for development; GitHub Pages / Netlify / Cloudflare Pages (HTTPS) for phone installation.
- **Tooling & Tests:** Node.js (ESM + `node:test`).

### Folder Structure

```text
Linguaflow/
├── PLAN.md
├── CREDITS.md
├── index.html
├── manifest.webmanifest
├── sw.js
├── icons/
│   ├── icon-192.png
│   └── icon-512.png
├── css/
│   └── style.css
├── js/
│   ├── app.js              # Router and screens
│   ├── store.js            # IndexedDB wrapper, JSON export/import
│   ├── srs.js              # SM-2 + learning steps scheduler
│   ├── grader.js           # Typing, umlaut, and capitalization grading
│   ├── audio.js            # TTS, voice detection, MP3 override
│   └── exercises/          # quiz, typing, articles, satzbau, reader
├── content/
│   ├── units.json          # Unit index manifest
│   ├── schema.json         # Unit JSON schema
│   └── a1-u01.json ...     # One file per unit
├── audio/                  # Optional core phrase MP3s
├── tools/
│   ├── validate.js         # Content + units.json validator (Node)
│   └── enrich.js           # Wiktionary metadata enricher (Node, M2)
└── tests/
    ├── srs.test.js         # Node --test unit tests
    ├── grader.test.js
    └── store.test.js
```

### IndexedDB Stores

| Store | Key | Contents |
| :--- | :--- | :--- |
| `progress` | `lessonId` | `completed`, `score`, `completedAt` |
| `cards` | `cardId` | `type`, `state` (`learning`/`review`), `stepIndex`, `ease`, `interval`, `reps`, `dueAt`, `lapses` |
| `mistakes` | `id` (auto) | `exerciseId`, `wordId`, `wrongAnswer`, `rule`, `createdAt`, `resolved` |
| `stats` | `date` (`YYYY-MM-DD`) | `xp`, `minutes`, `cardsReviewed` |
| `settings` | `key` | `voiceURI`, `speed`, `theme`, `dailyGoal`, `lastBackupAt` |

---

## 7. SRS Specification

- **Algorithm:** SM-2 with an intra-session learning-steps layer.
- **Learning steps:** New or lapsed cards go through `1 min` and `10 min` steps within the active session before graduating to day-based intervals. Answering **Again** re-queues the card in the current session.
- **Graduating intervals:** `1 day` (**Good**), `4 days` (**Easy**).
- **Review ratings:**
  - **Hard:** `interval * 1.2`
  - **Good:** `interval * ease`
  - **Easy:** `interval * ease * 1.3`
  - Ease starts at `2.5`, minimum `1.3`.
- **Lapses:** Answering **Again** on a review card reduces `ease` by `0.2` (clamped at `1.3`), increments `lapses`, and resets the card to learning steps.
- **Daily limits:** Default `20` new cards and `100` reviews per day (configurable).
- **Card types:**
  1. **Word card:** German → English (article shown on back).
  2. **Reverse card:** English → German typing (introduced M2).
  3. **Sentence cloze:** Sentence with target word blanked.
  4. **Grammar pattern card:** Generated from the mistake vault (e.g., *"mit + Dative"*).

---

## 8. UX & Grading Rules

- **Gender color coding** (always paired with explicit article text — never color alone):
  - `der` (masculine): Blue `#2563EB`
  - `die` (feminine): Rose `#E11D48`
  - `das` (neuter): Green `#059669`
  - Plural `die`: Purple `#7C3AED`
- **Umlaut quick-insert bar:** `ä`, `ö`, `ü`, `ß` buttons below every German text input.
- **Rule pills on errors:** Show a concise explanation (*why*) instead of just *"Incorrect"*.
- **Two-speed audio:** Normal (`1.0x`) and slow (`0.7x`) buttons on every German sentence.
- **Typing grading rules:**
  - Accept `ae`/`oe`/`ue`/`ss` equivalents with a gentle reminder hint.
  - In M1–M3, accept lowercase nouns with a tip pill (*"Tip: capitalize nouns → der Hund"*); enforce strict capitalization in Dictation mode (M4).

---

## 9. Risks & Mitigations

| Risk | Mitigation |
| :--- | :--- |
| Content takes longer than code | Dedicated targets per milestone; `enrich.js` in M2; AI drafts + manual verification |
| No German TTS voice on device | Detect voices on load; show OS voice install guide; ship MP3s in `audio/` for core A1 phrases; auto-skip pure listening steps when unavailable |
| Browser data eviction / data loss | JSON export/import in M1; weekly backup reminder; call `navigator.storage.persist()` |
| AI-generated grammar/gender errors | `validate.js` checks + spot-check checklist + in-app *"Flag error"* button |
| Stale PWA cache hides updates | Network-first / stale-while-revalidate for `content/*.json` and `js/*.js` |
| Split progress across phone & laptop | Study on phone, build on laptop; export/import JSON only on intentional switches |
| Scope creep | Strict Parking Lot + Decision Gate after each milestone |

---

## 10. Testing Plan

- **Automated (`node --test`):**
  - `srs.test.js`: Learning steps (`1m`/`10m`), graduation (`1d`/`4d`), `Again` reset & ease drop, `1.3` ease floor, `Good`/`Easy` progression.
  - `grader.test.js`: `ae/oe/ue/ss` tolerance, lowercase noun tip vs. strict dictation mode, punctuation trimming.
  - `store.test.js`: Export/import JSON schema integrity & round-trip.
  - `tools/validate.js`: Validates every unit in `content/units.json` against `schema.json` (required fields, valid article/POS, unique IDs, non-empty examples).
- **Manual per milestone:** Complete a full unit, type umlauts on mobile and desktop, test normal/slow audio with and without a German voice, test offline reload in the installed PWA, and verify export → clean profile import.

---

## 11. Definition of Success

- **Month 1:** M1 & M2 shipped, installed on phone via HTTPS, and studied at least 20 of 30 days.
- **Month 3:** A1 and most of A2 content live, reading graded German texts comfortably.
- **Month 6:** B1 core completed, and an evidence-based decision made on whether anything from the Parking Lot is worth building.
