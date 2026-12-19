import { initAudio, speakGerman, hasAudioForWord } from "./audio.js";
import {
  createBrowserStore,
  computeStreak,
  localDateKey,
  summarizeAccuracy,
  buildStreakCalendar
} from "./store.js";
import { createCard, reviewCard, previewRatings, selectDueQueue, DEFAULT_DAILY_LIMITS } from "./srs.js";
import { gradeTyping } from "./grader.js";
import {
  generateLessonSteps,
  generateArticleDeck,
  generateMistakeSteps
} from "./exercises/generator.js";
import {
  SATZBAU_SLOTS,
  getPuzzleTiles,
  formatPuzzleSentence,
  gradeSatzbau,
  generateSatzbauDeck
} from "./exercises/satzbau.js";
import {
  CASE_REFERENCE_TABLE,
  generateConjugationDeck,
  gradeConjugation,
  generateCaseDeck
} from "./exercises/grammar.js";

const rootEl = document.getElementById("app-root");
const brandHomeBtn = document.getElementById("brand-home-btn");
const navProgressBtn = document.getElementById("nav-progress-btn");
const themeToggleBtn = document.getElementById("theme-toggle-btn");
const statStreakEl = document.getElementById("stat-streak");
const statXpEl = document.getElementById("stat-xp");
const voiceStatusEl = document.getElementById("voice-status");
const voiceWarningEl = document.getElementById("voice-warning");
const swUpdateBannerEl = document.getElementById("sw-update-banner");
const swReloadBtn = document.getElementById("sw-reload-btn");

const THEME_CYCLE = ["auto", "light", "dark"];

const state = {
  store: null,
  unitsIndex: [],
  unitsData: new Map(),
  wordsById: new Map(),
  progressMap: new Map(),
  cards: [],
  unresolvedMistakes: [],
  statsRows: [],
  lastBackupAt: null,
  theme: "auto",
  keyHandler: null
};

function setKeyHandler(fn) {
  state.keyHandler = fn;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function applyTheme(theme) {
  state.theme = THEME_CYCLE.includes(theme) ? theme : "auto";
  if (state.theme === "auto") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = state.theme;
  }
  const labelMap = { auto: "Auto", light: "Light", dark: "Dark" };
  if (themeToggleBtn) {
    themeToggleBtn.textContent = `Theme: ${labelMap[state.theme]}`;
  }
}

function makeAudioControls(text, { audioFile = null, labelPrefix = "" } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "audio-controls";

  const normalBtn = document.createElement("button");
  normalBtn.type = "button";
  normalBtn.className = "btn btn-sm";
  normalBtn.dataset.audioRole = "normal";
  normalBtn.textContent = `${labelPrefix ? labelPrefix + " " : ""}Play 1.0x`;
  normalBtn.addEventListener("click", () => speakGerman(text, { rate: 1.0, audioFile }));

  const slowBtn = document.createElement("button");
  slowBtn.type = "button";
  slowBtn.className = "btn btn-sm";
  slowBtn.dataset.audioRole = "slow";
  slowBtn.textContent = `${labelPrefix ? labelPrefix + " " : ""}Slow 0.7x`;
  slowBtn.addEventListener("click", () => speakGerman(text, { rate: 0.7, audioFile }));

  wrap.append(normalBtn, slowBtn);
  return wrap;
}

function createUmlautBar(getInput) {
  const umlautBar = document.createElement("div");
  umlautBar.className = "umlaut-bar";
  for (const ch of ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü"]) {
    const uBtn = document.createElement("button");
    uBtn.type = "button";
    uBtn.className = "btn umlaut-btn";
    uBtn.textContent = ch;
    uBtn.addEventListener("click", () => {
      const target = typeof getInput === "function" ? getInput() : getInput;
      if (!target || target.disabled) return;
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      target.value = target.value.slice(0, start) + ch + target.value.slice(end);
      target.focus();
      target.setSelectionRange(start + 1, start + 1);
    });
    umlautBar.appendChild(uBtn);
  }
  return umlautBar;
}

async function refreshStoreCache() {
  const [progressRows, cardRows, unresolvedMistakes, statsRows, lastBackupAt, savedTheme] =
    await Promise.all([
      state.store.getAll("progress"),
      state.store.getAll("cards"),
      state.store.getUnresolvedMistakes(),
      state.store.getAll("stats"),
      state.store.getSetting("lastBackupAt", null),
      state.store.getSetting("theme", "auto")
    ]);

  state.progressMap = new Map(progressRows.map((p) => [p.lessonId, p]));
  state.cards = cardRows;
  state.unresolvedMistakes = unresolvedMistakes;
  state.statsRows = statsRows;
  state.lastBackupAt = lastBackupAt;
  applyTheme(savedTheme);

  const totalXp = statsRows.reduce((sum, r) => sum + (r.xp ?? 0), 0);
  const streak = computeStreak(statsRows);
  statStreakEl.textContent = `Streak: ${streak}d`;
  statXpEl.textContent = `${totalXp} XP`;
}

function getDueCards() {
  const today = state.statsRows.find((r) => r.date === localDateKey()) ?? {
    cardsReviewed: 0,
    newCardsToday: 0
  };
  return selectDueQueue(state.cards, {
    limits: DEFAULT_DAILY_LIMITS,
    reviewedToday: today.cardsReviewed ?? 0,
    newToday: today.newCardsToday ?? 0
  });
}

function formatBackupStatus(iso) {
  if (!iso) {
    return { text: "Last backed up: Never (export regularly!)", isStale: true };
  }
  const date = new Date(iso);
  const daysAgo = (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24);
  const label = date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return {
    text: `Last backed up: ${label}`,
    isStale: daysAgo > 7
  };
}

function renderHome() {
  setKeyHandler(null);
  const dueCards = getDueCards();
  const mistakeCount = state.unresolvedMistakes.length;
  const backup = formatBackupStatus(state.lastBackupAt);
  const totalWords = state.wordsById.size;
  const completedCount = [...state.progressMap.values()].filter((p) => p.completed).length;

  rootEl.innerHTML = "";

  // Top action cards
  const actions = document.createElement("section");
  actions.className = "dashboard-actions";

  const srsCard = document.createElement("div");
  srsCard.className = "card action-card";
  srsCard.innerHTML = `
    <div>
      <h3>Spaced Repetition</h3>
      <p class="muted">${dueCards.length} card(s) due right now (${state.cards.length} in deck)</p>
    </div>
  `;
  const srsBtn = document.createElement("button");
  srsBtn.type = "button";
  srsBtn.className = "btn btn-primary";
  srsBtn.textContent = dueCards.length > 0 ? `Review due cards (${dueCards.length})` : "All caught up!";
  srsBtn.disabled = dueCards.length === 0;
  srsBtn.addEventListener("click", () => startSrsSession(dueCards));
  srsCard.appendChild(srsBtn);

  const mistakeCard = document.createElement("div");
  mistakeCard.className = "card action-card";
  mistakeCard.innerHTML = `
    <div>
      <h3>Mistake Vault</h3>
      <p class="muted">${
        mistakeCount > 0
          ? `${mistakeCount} missed item(s) ready to review`
          : "No unresolved mistakes right now"
      }</p>
    </div>
  `;
  const mistakeBtn = document.createElement("button");
  mistakeBtn.type = "button";
  mistakeBtn.className = mistakeCount > 0 ? "btn btn-primary" : "btn";
  mistakeBtn.textContent = mistakeCount > 0 ? `Fix your mistakes (${mistakeCount})` : "Mistakes cleared!";
  mistakeBtn.disabled = mistakeCount === 0;
  mistakeBtn.addEventListener("click", startMistakeSession);
  mistakeCard.appendChild(mistakeBtn);

  const artCard = document.createElement("div");
  artCard.className = "card action-card";
  artCard.innerHTML = `
    <div>
      <h3>Der / Die / Das Trainer</h3>
      <p class="muted">Color-coded gender drills with instant rule pills</p>
    </div>
  `;
  const artBtn = document.createElement("button");
  artBtn.type = "button";
  artBtn.className = "btn";
  artBtn.textContent = "Practice Articles (15)";
  artBtn.addEventListener("click", startArticleTrainer);
  artCard.appendChild(artBtn);

  actions.append(srsCard, mistakeCard, artCard);
  rootEl.appendChild(actions);

  // Milestone 3: Grammar & Word Order Lab
  const labHeading = document.createElement("div");
  labHeading.className = "section-heading";
  labHeading.textContent = "Grammar & Word Order Lab";
  rootEl.appendChild(labHeading);

  const labActions = document.createElement("section");
  labActions.className = "dashboard-actions";

  const satzbauCard = document.createElement("div");
  satzbauCard.className = "card action-card";
  satzbauCard.innerHTML = `
    <div>
      <h3>Satzbau Word Order</h3>
      <p class="muted">Build sentences across Vorfeld, Verb (V2), Mittelfeld &amp; Verb-End slots</p>
    </div>
  `;
  const satzbauBtn = document.createElement("button");
  satzbauBtn.type = "button";
  satzbauBtn.className = "btn";
  satzbauBtn.textContent = "Build Sentences (8)";
  satzbauBtn.addEventListener("click", startSatzbauTrainer);
  satzbauCard.appendChild(satzbauBtn);

  const conjCard = document.createElement("div");
  conjCard.className = "card action-card";
  conjCard.innerHTML = `
    <div>
      <h3>Verb Conjugation Dojo</h3>
      <p class="muted">Practice stem changes, modal verbs &amp; separable prefixes</p>
    </div>
  `;
  const conjBtn = document.createElement("button");
  conjBtn.type = "button";
  conjBtn.className = "btn";
  conjBtn.textContent = "Drill Verbs (10)";
  conjBtn.addEventListener("click", startConjugationTrainer);
  conjCard.appendChild(conjBtn);

  const caseCard = document.createElement("div");
  caseCard.className = "card action-card";
  caseCard.innerHTML = `
    <div>
      <h3>Case Trainer</h3>
      <p class="muted">Accusative &amp; Dative drills with quick article reference tables</p>
    </div>
  `;
  const caseBtnRow = document.createElement("div");
  caseBtnRow.className = "case-mode-row";
  for (const [mode, label] of [
    ["accusative", "Accusative"],
    ["dative", "Dative"],
    ["mixed", "Mixed (10)"]
  ]) {
    const cBtn = document.createElement("button");
    cBtn.type = "button";
    cBtn.className = mode === "mixed" ? "btn btn-sm btn-primary" : "btn btn-sm";
    cBtn.textContent = label;
    cBtn.addEventListener("click", () => startCaseTrainer(mode));
    caseBtnRow.appendChild(cBtn);
  }
  caseCard.appendChild(caseBtnRow);

  labActions.append(satzbauCard, conjCard, caseCard);
  rootEl.appendChild(labActions);

  // Backup & Data safety bar
  const backupCard = document.createElement("section");
  backupCard.className = "card backup-bar";
  backupCard.innerHTML = `
    <div>
      <strong>Progress Backup &amp; Stats</strong>
      <div class="muted" style="font-size:0.86rem;">
        <span class="badge ${backup.isStale ? "badge-warn" : "badge-ok"}">${escapeHtml(backup.text)}</span>
        <span> • ${completedCount} lessons done • ${totalWords} words available</span>
      </div>
    </div>
  `;

  const backupBtns = document.createElement("div");
  backupBtns.className = "backup-actions";

  const progressBtn = document.createElement("button");
  progressBtn.type = "button";
  progressBtn.className = "btn btn-sm";
  progressBtn.textContent = "Progress & Calendar";
  progressBtn.addEventListener("click", renderProgressScreen);

  const exportBtn = document.createElement("button");
  exportBtn.type = "button";
  exportBtn.className = "btn btn-sm";
  exportBtn.textContent = "Export JSON";
  exportBtn.addEventListener("click", handleExportJson);

  const importLabel = document.createElement("label");
  importLabel.className = "btn btn-sm";
  importLabel.textContent = "Import JSON";
  const importInput = document.createElement("input");
  importInput.type = "file";
  importInput.accept = "application/json,.json";
  importInput.hidden = true;
  importInput.addEventListener("change", handleImportJson);
  importLabel.appendChild(importInput);

  backupBtns.append(progressBtn, exportBtn, importLabel);
  backupCard.appendChild(backupBtns);
  rootEl.appendChild(backupCard);

  // Units list
  for (const unitMeta of state.unitsIndex) {
    const unitData = state.unitsData.get(unitMeta.id);
    if (!unitData) continue;

    const unitCard = document.createElement("section");
    unitCard.className = "card unit-card";
    unitCard.innerHTML = `
      <div class="unit-meta">
        <span class="badge">${escapeHtml(unitMeta.cefr)} • Unit ${unitMeta.order}</span>
        <span class="muted" style="font-size:0.85rem;">${unitData.words.length} words</span>
      </div>
      <h3>${escapeHtml(unitData.title)}</h3>
      <p class="muted" style="margin:0 0 0.5rem;">${escapeHtml(unitData.grammarFocus)}</p>
    `;

    const lessonList = document.createElement("div");
    lessonList.className = "lesson-list";

    for (const lesson of unitData.lessons) {
      const prog = state.progressMap.get(lesson.id);
      const row = document.createElement("div");
      row.className = `lesson-row ${prog?.completed ? "completed" : ""}`;

      const statusText = prog?.completed
        ? `<span class="badge badge-ok">Done • ${prog.bestScore}%</span>`
        : `<span class="badge">${lesson.wordIds.length} words</span>`;

      row.innerHTML = `
        <div>
          <strong>${escapeHtml(lesson.title)}</strong>
          <div style="margin-top:0.2rem;">${statusText}</div>
        </div>
      `;

      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = "btn btn-sm btn-primary";
      startBtn.textContent = prog?.completed ? "Practice Again" : "Start Lesson";
      startBtn.addEventListener("click", () => startLesson(unitData, lesson));
      row.appendChild(startBtn);
      lessonList.appendChild(row);
    }

    unitCard.appendChild(lessonList);
    rootEl.appendChild(unitCard);
  }
}

function renderProgressScreen() {
  setKeyHandler(null);
  const completedLessons = [...state.progressMap.values()].filter((p) => p.completed);
  const totalLessons = [...state.unitsData.values()].reduce((s, u) => s + u.lessons.length, 0);

  // Words learned = unique words in completed lessons OR reviewed in SRS
  const learnedWordIds = new Set();
  for (const unitData of state.unitsData.values()) {
    for (const lesson of unitData.lessons) {
      if (state.progressMap.get(lesson.id)?.completed) {
        for (const wId of lesson.wordIds) learnedWordIds.add(wId);
      }
    }
  }
  for (const c of state.cards) {
    if (!c.isNew && c.wordId) learnedWordIds.add(c.wordId);
  }

  const masteredCards = state.cards.filter((c) => c.state === "review" && c.interval >= 4).length;
  const streak = computeStreak(state.statsRows);
  const accuracy = summarizeAccuracy(state.statsRows);
  const calendar = buildStreakCalendar(state.statsRows, 28);

  const categoryLabels = [
    ["mc", "Multiple Choice"],
    ["article", "Der / Die / Das"],
    ["typing", "Typing (German)"],
    ["listening", "Listening"],
    ["satzbau", "Satzbau (Word Order)"],
    ["conjugation", "Verb Conjugation"],
    ["cases", "Case Trainer (Acc/Dat)"]
  ];

  rootEl.innerHTML = "";

  const top = document.createElement("div");
  top.className = "player-top";
  top.innerHTML = `
    <button id="prog-back-btn" type="button" class="btn btn-sm">← Home</button>
    <h2 style="margin:0;">Your Learning Progress</h2>
  `;
  rootEl.appendChild(top);
  document.getElementById("prog-back-btn").addEventListener("click", renderHome);

  const metrics = document.createElement("section");
  metrics.className = "progress-stats-grid";
  metrics.innerHTML = `
    <div class="card metric-card">
      <div class="metric-value">${learnedWordIds.size}</div>
      <div class="metric-label">Words Learned (of ${state.wordsById.size})</div>
    </div>
    <div class="card metric-card">
      <div class="metric-value">${masteredCards}</div>
      <div class="metric-label">Cards Mastered (4d+)</div>
    </div>
    <div class="card metric-card">
      <div class="metric-value">${completedLessons.length} / ${totalLessons}</div>
      <div class="metric-label">Lessons Completed</div>
    </div>
    <div class="card metric-card">
      <div class="metric-value">${streak}d</div>
      <div class="metric-label">Current Streak</div>
    </div>
  `;
  rootEl.appendChild(metrics);

  const accCard = document.createElement("section");
  accCard.className = "card";
  accCard.innerHTML = `<h3>Accuracy by Category</h3>`;
  const accList = document.createElement("div");
  accList.className = "accuracy-list";

  for (const [key, label] of categoryLabels) {
    const row = accuracy[key];
    const pctText = row.pct === null ? "No attempts yet" : `${row.pct}% (${row.right}/${row.total})`;
    const width = row.pct === null ? 0 : row.pct;
    const item = document.createElement("div");
    item.innerHTML = `
      <div class="accuracy-row-head">
        <span>${label}</span>
        <span class="muted">${pctText}</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${width}%"></div>
      </div>
    `;
    accList.appendChild(item);
  }
  accCard.appendChild(accList);
  rootEl.appendChild(accCard);

  const calCard = document.createElement("section");
  calCard.className = "card";
  calCard.innerHTML = `
    <h3>28-Day Streak Calendar</h3>
    <p class="muted" style="margin:0; font-size:0.86rem;">Darker green = more XP &amp; reviews on that day.</p>
  `;
  const calGrid = document.createElement("div");
  calGrid.className = "streak-calendar";
  for (const day of calendar) {
    const cell = document.createElement("div");
    cell.className = `cal-cell lvl-${day.level}`;
    cell.title = `${day.date}: ${day.xp} XP, ${day.cardsReviewed} card(s)`;
    cell.textContent = String(day.dayNum);
    calGrid.appendChild(cell);
  }
  calCard.appendChild(calGrid);
  rootEl.appendChild(calCard);
}

async function handleExportJson() {
  const payload = await state.store.exportAll();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `linguaflow-backup-${localDateKey()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  await refreshStoreCache();
  renderHome();
}

async function handleImportJson(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    await state.store.importAll(text);
    await refreshStoreCache();
    renderHome();
    alert("Backup imported successfully!");
  } catch (err) {
    alert(`Import failed: ${err.message}`);
  } finally {
    event.target.value = "";
  }
}

function startLesson(unitData, lesson) {
  const steps = generateLessonSteps(unitData, lesson, {
    canListen: (word) => hasAudioForWord(word)
  });

  runExerciseSession({
    title: lesson.title,
    steps,
    onComplete: async ({ gradedCount, correctCount }) => {
      const score = gradedCount > 0 ? Math.round((correctCount / gradedCount) * 100) : 100;
      const xpEarned = 20 + correctCount * 5;

      await state.store.markLessonComplete(lesson.id, score);
      await state.store.addStudyActivity({ xp: xpEarned });

      const existingIds = new Set(state.cards.map((c) => c.cardId));
      const now = Date.now();
      for (const wId of lesson.wordIds) {
        const cardId = `word:${wId}`;
        if (!existingIds.has(cardId)) {
          await state.store.put("cards", createCard({ cardId, wordId: wId, type: "word", now }));
        }
      }

      await refreshStoreCache();
      renderSessionSummary({
        heading: `Lesson Complete: ${lesson.title}`,
        score,
        xpEarned,
        extraLine: `${lesson.wordIds.length} words synced to your Spaced Repetition deck.`
      });
    }
  });
}

function startArticleTrainer() {
  const unitsList = [...state.unitsData.values()];
  const steps = generateArticleDeck(unitsList, 15);
  runExerciseSession({
    title: "Der / Die / Das Trainer",
    steps,
    onComplete: async ({ gradedCount, correctCount }) => {
      const score = gradedCount > 0 ? Math.round((correctCount / gradedCount) * 100) : 100;
      const xpEarned = 10 + correctCount * 4;
      await state.store.addStudyActivity({ xp: xpEarned });
      await refreshStoreCache();
      renderSessionSummary({
        heading: "Article Drill Complete",
        score,
        xpEarned,
        extraLine: `You got ${correctCount} of ${gradedCount} noun genders right.`
      });
    }
  });
}

function startMistakeSession() {
  const allWords = [...state.wordsById.values()];
  const steps = generateMistakeSteps(state.unresolvedMistakes, state.wordsById, allWords, {
    canListen: (word) => hasAudioForWord(word)
  });

  if (steps.length === 0) {
    renderHome();
    return;
  }

  runExerciseSession({
    title: "Fix Your Mistakes",
    steps,
    onComplete: async ({ gradedCount, correctCount }) => {
      const score = gradedCount > 0 ? Math.round((correctCount / gradedCount) * 100) : 100;
      const xpEarned = 10 + correctCount * 5;
      await state.store.addStudyActivity({ xp: xpEarned });
      await refreshStoreCache();
      renderSessionSummary({
        heading: "Mistake Review Complete",
        score,
        xpEarned,
        extraLine: `Resolved ${correctCount} of ${gradedCount} mistake(s). Remaining mistakes stay in the vault.`
      });
    }
  });
}

function startSatzbauTrainer() {
  const puzzles = generateSatzbauDeck(8);
  const steps = puzzles.map((puzzle) => ({
    type: "satzbau",
    id: puzzle.id,
    puzzle
  }));

  runExerciseSession({
    title: "Satzbau Word Order",
    steps,
    onComplete: async ({ gradedCount, correctCount }) => {
      const score = gradedCount > 0 ? Math.round((correctCount / gradedCount) * 100) : 100;
      const xpEarned = 15 + correctCount * 6;
      await state.store.addStudyActivity({ xp: xpEarned });
      await refreshStoreCache();
      renderSessionSummary({
        heading: "Satzbau Complete",
        score,
        xpEarned,
        extraLine: `You built ${correctCount} of ${gradedCount} German sentence(s) in the right word order.`
      });
    }
  });
}

function startConjugationTrainer() {
  const items = generateConjugationDeck(10);
  const steps = items.map((item) => ({
    type: "conjugation",
    id: item.id,
    item
  }));

  runExerciseSession({
    title: "Verb Conjugation Dojo",
    steps,
    onComplete: async ({ gradedCount, correctCount }) => {
      const score = gradedCount > 0 ? Math.round((correctCount / gradedCount) * 100) : 100;
      const xpEarned = 15 + correctCount * 5;
      await state.store.addStudyActivity({ xp: xpEarned });
      await refreshStoreCache();
      renderSessionSummary({
        heading: "Verb Conjugation Complete",
        score,
        xpEarned,
        extraLine: `You got ${correctCount} of ${gradedCount} verb form(s) right.`
      });
    }
  });
}

function startCaseTrainer(mode = "mixed") {
  const items = generateCaseDeck(mode, 10);
  const steps = items.map((item) => ({
    type: "cases",
    id: item.id,
    item
  }));

  const modeLabel = mode === "accusative" ? "Accusative" : mode === "dative" ? "Dative" : "Mixed Cases";
  runExerciseSession({
    title: `Case Trainer (${modeLabel})`,
    steps,
    onComplete: async ({ gradedCount, correctCount }) => {
      const score = gradedCount > 0 ? Math.round((correctCount / gradedCount) * 100) : 100;
      const xpEarned = 15 + correctCount * 5;
      await state.store.addStudyActivity({ xp: xpEarned });
      await refreshStoreCache();
      renderSessionSummary({
        heading: `Case Trainer Complete (${modeLabel})`,
        score,
        xpEarned,
        extraLine: `You got ${correctCount} of ${gradedCount} case ending(s) right.`
      });
    }
  });
}

function runExerciseSession({ steps, onComplete }) {
  let idx = 0;
  let gradedCount = 0;
  let correctCount = 0;

  function renderCurrentStep() {
    if (idx >= steps.length) {
      setKeyHandler(null);
      onComplete({ gradedCount, correctCount });
      return;
    }

    const step = steps[idx];
    const pct = Math.round(((idx + 1) / steps.length) * 100);

    rootEl.innerHTML = "";

    const topBar = document.createElement("div");
    topBar.className = "player-top";
    topBar.innerHTML = `
      <button id="quit-session-btn" type="button" class="btn btn-sm">Quit</button>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <span class="step-counter">${idx + 1} / ${steps.length}</span>
    `;
    rootEl.appendChild(topBar);
    document.getElementById("quit-session-btn").addEventListener("click", async () => {
      setKeyHandler(null);
      await refreshStoreCache();
      renderHome();
    });

    const card = document.createElement("div");
    card.className = "card";

    if (step.type === "overview") {
      card.innerHTML = `
        <span class="badge">Lesson Overview • ${step.wordCount} words</span>
        <h2 style="margin-top:0.5rem;">${escapeHtml(step.title)}</h2>
        <p>${escapeHtml(step.grammarNote)}</p>
      `;

      if (step.dialogue.length > 0) {
        const dlgWrap = document.createElement("div");
        dlgWrap.className = "example-box";
        dlgWrap.innerHTML = `<strong>Mini Dialogue</strong>`;
        for (const line of step.dialogue) {
          const row = document.createElement("div");
          row.className = "dialogue-line";
          row.innerHTML = `
            <div>
              <div><strong>${escapeHtml(line.speaker)}:</strong> ${escapeHtml(line.de)}</div>
              <div class="muted" style="font-size:0.85rem;">${escapeHtml(line.en)}</div>
            </div>
          `;
          row.appendChild(makeAudioControls(line.de));
          dlgWrap.appendChild(row);
        }
        card.appendChild(dlgWrap);
      }

      const footer = document.createElement("div");
      footer.className = "step-footer";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "btn btn-primary";
      nextBtn.textContent = "Start Words →";
      const advance = () => {
        idx += 1;
        renderCurrentStep();
      };
      nextBtn.addEventListener("click", advance);
      footer.appendChild(nextBtn);
      card.appendChild(footer);
      rootEl.appendChild(card);
      setKeyHandler((e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          advance();
        }
      });
      return;
    }

    if (step.type === "intro") {
      const w = step.word;
      const genderClass = w.article ? `gender-${w.article}` : "";
      const articleHtml = w.article
        ? `<span class="article-badge article-${escapeHtml(w.article)}">${escapeHtml(w.article)}</span>`
        : "";
      const spokenWord = w.article ? `${w.article} ${w.de}` : w.de;

      card.classList.add("word-spotlight", genderClass || "card");
      card.innerHTML = `
        <span class="badge">${escapeHtml(w.pos)}</span>
        <div class="big-german">${articleHtml}${escapeHtml(w.de)}</div>
        <div class="big-english">${escapeHtml(w.en)}</div>
        ${w.plural ? `<div class="muted">Plural: <strong>die ${escapeHtml(w.plural)}</strong></div>` : ""}
      `;
      card.appendChild(makeAudioControls(spokenWord, { audioFile: w.audio, labelPrefix: "Word" }));

      const exBox = document.createElement("div");
      exBox.className = "example-box";
      exBox.innerHTML = `
        <div><strong>${escapeHtml(w.exampleDe)}</strong></div>
        <div class="muted">${escapeHtml(w.exampleEn)}</div>
      `;
      exBox.appendChild(makeAudioControls(w.exampleDe, { labelPrefix: "Sentence" }));
      card.appendChild(exBox);

      const footer = document.createElement("div");
      footer.className = "step-footer";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "btn btn-primary";
      nextBtn.textContent = "Continue →";
      const advance = () => {
        idx += 1;
        renderCurrentStep();
      };
      nextBtn.addEventListener("click", advance);
      footer.appendChild(nextBtn);
      card.appendChild(footer);
      rootEl.appendChild(card);

      setKeyHandler((e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          advance();
        } else if (e.key.toLowerCase() === "a") {
          speakGerman(spokenWord, { rate: 1.0, audioFile: w.audio });
        } else if (e.key.toLowerCase() === "s") {
          speakGerman(spokenWord, { rate: 0.7, audioFile: w.audio });
        }
      });
      return;
    }

    if (step.type === "mc" || step.type === "listening") {
      const w = step.word;
      const isListening = step.type === "listening";
      const spokenWord = w.article ? `${w.article} ${w.de}` : w.de;

      card.innerHTML = `
        <span class="badge">${isListening ? "Listening Check" : "Choose the Meaning"}</span>
        ${
          step.previousWrong
            ? `<span class="badge badge-warn" style="margin-left:0.4rem;">Previous miss: ${escapeHtml(step.previousWrong)}</span>`
            : ""
        }
        <h2 style="margin-top:0.6rem;">${isListening ? "Listen and pick the meaning:" : escapeHtml(spokenWord)}</h2>
      `;
      card.appendChild(makeAudioControls(spokenWord, { audioFile: w.audio }));

      if (isListening) {
        speakGerman(spokenWord, { rate: 1.0, audioFile: w.audio });
      }

      const optsGrid = document.createElement("div");
      optsGrid.className = "options-grid";
      const feedbackEl = document.createElement("div");
      const footer = document.createElement("div");
      footer.className = "step-footer";
      let answered = false;
      const optionBtns = [];

      const chooseOption = async (btn, opt) => {
        if (answered) return;
        answered = true;
        gradedCount += 1;

        await state.store.addStudyActivity({
          category: step.type,
          isCorrect: opt.isCorrect
        });

        if (opt.isCorrect) {
          correctCount += 1;
          btn.classList.add("selected-correct");
          if (step.mistakeId) {
            await state.store.resolveMistake(step.mistakeId);
          }
          feedbackEl.innerHTML = `<div class="feedback-pill ok">Correct! ${escapeHtml(spokenWord)} = ${escapeHtml(w.en)}</div>`;
        } else {
          btn.classList.add("selected-wrong");
          const rule = `${spokenWord} means "${w.en}". Example: ${w.exampleDe}`;
          await state.store.logMistake({
            exerciseId: step.id,
            wordId: w.id,
            category: step.type,
            wrongAnswer: opt.label,
            rule
          });
          feedbackEl.innerHTML = `<div class="feedback-pill err">Not quite — <strong>${escapeHtml(spokenWord)}</strong> means <strong>${escapeHtml(w.en)}</strong>.<br><small>${escapeHtml(w.exampleDe)}</small></div>`;
        }

        for (const sibling of optionBtns) {
          sibling.disabled = true;
          if (sibling.dataset.correct === "1") sibling.classList.add("selected-correct");
        }
        showNextButton(footer);
      };

      step.options.forEach((opt, optIndex) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn option-btn";
        btn.dataset.correct = opt.isCorrect ? "1" : "0";
        btn.innerHTML = `<span>${escapeHtml(opt.label)}</span><span class="kbd-hint">${optIndex + 1}</span>`;
        btn.addEventListener("click", () => chooseOption(btn, opt));
        optionBtns.push(btn);
        optsGrid.appendChild(btn);
      });

      card.append(optsGrid, feedbackEl, footer);
      rootEl.appendChild(card);

      setKeyHandler((e) => {
        if (!answered && ["1", "2", "3", "4"].includes(e.key)) {
          const i = Number(e.key) - 1;
          if (optionBtns[i]) chooseOption(optionBtns[i], step.options[i]);
        } else if (answered && (e.key === " " || e.key === "Enter")) {
          e.preventDefault();
          idx += 1;
          renderCurrentStep();
        } else if (e.key.toLowerCase() === "a") {
          speakGerman(spokenWord, { rate: 1.0, audioFile: w.audio });
        } else if (e.key.toLowerCase() === "s") {
          speakGerman(spokenWord, { rate: 0.7, audioFile: w.audio });
        }
      });
      return;
    }

    if (step.type === "article") {
      const w = step.word;
      card.innerHTML = `
        <span class="badge">Der / Die / Das</span>
        ${
          step.previousWrong
            ? `<span class="badge badge-warn" style="margin-left:0.4rem;">Previous miss: ${escapeHtml(step.previousWrong)}</span>`
            : ""
        }
        <div class="big-german" style="margin-top:0.75rem;">___ ${escapeHtml(w.de)}</div>
        <div class="muted" style="text-align:center;">(${escapeHtml(w.en)})</div>
      `;
      card.appendChild(makeAudioControls(w.de, { audioFile: w.audio }));

      const choices = document.createElement("div");
      choices.className = "article-choices";
      const feedbackEl = document.createElement("div");
      const footer = document.createElement("div");
      footer.className = "step-footer";
      let answered = false;
      const artBtns = [];

      const pickArticle = async (art) => {
        if (answered) return;
        answered = true;
        gradedCount += 1;
        const isCorrect = art === w.article;

        await state.store.addStudyActivity({
          category: "article",
          isCorrect
        });

        if (isCorrect) {
          correctCount += 1;
          if (step.mistakeId) {
            await state.store.resolveMistake(step.mistakeId);
          }
          feedbackEl.innerHTML = `<div class="feedback-pill ok">Correct! <span class="article-badge article-${w.article}">${w.article}</span> ${escapeHtml(w.de)} (Plural: die ${escapeHtml(w.plural)})</div>`;
        } else {
          await state.store.logMistake({
            exerciseId: step.id,
            wordId: w.id,
            category: "article",
            wrongAnswer: art,
            rule: step.rule
          });
          feedbackEl.innerHTML = `
            <div class="feedback-pill err">
              It is <span class="article-badge article-${w.article}">${w.article}</span> <strong>${escapeHtml(w.de)}</strong>, not "${art}".
              <div class="tip-pill">${escapeHtml(step.rule)}</div>
            </div>
          `;
        }

        for (const sibling of artBtns) sibling.disabled = true;
        showNextButton(footer);
      };

      ["der", "die", "das"].forEach((art, artIdx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `btn article-choice-btn ${art}`;
        btn.innerHTML = `<span>${art}</span><span class="kbd-hint">${artIdx + 1}</span>`;
        btn.addEventListener("click", () => pickArticle(art));
        artBtns.push(btn);
        choices.appendChild(btn);
      });

      card.append(choices, feedbackEl, footer);
      rootEl.appendChild(card);

      setKeyHandler((e) => {
        if (!answered && ["1", "2", "3"].includes(e.key)) {
          pickArticle(["der", "die", "das"][Number(e.key) - 1]);
        } else if (answered && (e.key === " " || e.key === "Enter")) {
          e.preventDefault();
          idx += 1;
          renderCurrentStep();
        } else if (e.key.toLowerCase() === "a") {
          speakGerman(w.de, { rate: 1.0, audioFile: w.audio });
        } else if (e.key.toLowerCase() === "s") {
          speakGerman(w.de, { rate: 0.7, audioFile: w.audio });
        }
      });
      return;
    }

    if (step.type === "typing") {
      const w = step.word;
      const promptHint = w.pos === "noun" ? "(noun — type word or article + word)" : `(${w.pos})`;

      card.innerHTML = `
        <span class="badge">Type in German</span>
        ${
          step.previousWrong
            ? `<span class="badge badge-warn" style="margin-left:0.4rem;">Previous miss: ${escapeHtml(step.previousWrong)}</span>`
            : ""
        }
        <h2 style="margin-top:0.6rem;">${escapeHtml(w.en)}</h2>
        <div class="muted">${escapeHtml(promptHint)}</div>
      `;

      const form = document.createElement("form");
      const input = document.createElement("input");
      input.type = "text";
      input.className = "typing-input";
      input.placeholder = "Type German translation…";
      input.autocomplete = "off";
      input.autocapitalize = "off";
      input.spellcheck = false;

      const umlautBar = document.createElement("div");
      umlautBar.className = "umlaut-bar";
      for (const ch of ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü"]) {
        const uBtn = document.createElement("button");
        uBtn.type = "button";
        uBtn.className = "btn umlaut-btn";
        uBtn.textContent = ch;
        uBtn.addEventListener("click", () => {
          const start = input.selectionStart ?? input.value.length;
          const end = input.selectionEnd ?? input.value.length;
          input.value = input.value.slice(0, start) + ch + input.value.slice(end);
          input.focus();
          input.setSelectionRange(start + 1, start + 1);
        });
        umlautBar.appendChild(uBtn);
      }

      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.className = "btn btn-primary";
      checkBtn.textContent = "Check Answer";

      const feedbackEl = document.createElement("div");
      const footer = document.createElement("div");
      footer.className = "step-footer";
      let answered = false;

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (answered) {
          idx += 1;
          renderCurrentStep();
          return;
        }
        answered = true;
        gradedCount += 1;

        const result = gradeTyping(input.value, w, { strictCapitalization: false });
        input.disabled = true;
        checkBtn.disabled = true;

        await state.store.addStudyActivity({
          category: "typing",
          isCorrect: result.correct
        });

        if (result.correct) {
          correctCount += 1;
          if (step.mistakeId) {
            await state.store.resolveMistake(step.mistakeId);
          }
          feedbackEl.innerHTML = `
            <div class="feedback-pill ok">
              Correct! <strong>${escapeHtml(result.expected)}</strong>
              ${result.tip ? `<br><span class="tip-pill">${escapeHtml(result.tip)}</span>` : ""}
            </div>
          `;
        } else {
          await state.store.logMistake({
            exerciseId: step.id,
            wordId: w.id,
            category: "typing",
            wrongAnswer: input.value.trim(),
            rule: result.tip
          });
          feedbackEl.innerHTML = `
            <div class="feedback-pill err">
              Not quite. ${escapeHtml(result.tip)}
            </div>
          `;
        }

        const spoken = w.article ? `${w.article} ${w.de}` : w.de;
        speakGerman(spoken, { rate: 1.0, audioFile: w.audio });
        showNextButton(footer);
      });

      form.append(input, umlautBar, checkBtn);
      card.append(form, feedbackEl, footer);
      rootEl.appendChild(card);
      input.focus();

      setKeyHandler((e) => {
        if (answered && (e.key === " " || e.key === "Enter")) {
          e.preventDefault();
          idx += 1;
          renderCurrentStep();
        }
      });
      return;
    }

    if (step.type === "satzbau") {
      const puzzle = step.puzzle;
      const tiles = getPuzzleTiles(puzzle);
      const placed = { vorfeld: null, verb: null, mittelfeld: null, verbEnd: null };
      let selectedTileId = null;
      let answered = false;

      card.innerHTML = `
        <span class="badge">Satzbau — Drag or Tap Tiles</span>
        <h2 style="margin-top:0.6rem;">${escapeHtml(puzzle.en)}</h2>
        <p class="muted" style="margin:0.2rem 0 0.5rem; font-size:0.86rem;">
          Drag tiles into the colored word-order slots (or tap a tile, then tap a slot).
        </p>
      `;

      const slotsWrap = document.createElement("div");
      slotsWrap.className = "satzbau-slots";
      const bankEl = document.createElement("div");
      bankEl.className = "tile-bank";
      const actionRow = document.createElement("div");
      actionRow.style.display = "flex";
      actionRow.style.gap = "0.5rem";
      actionRow.style.flexWrap = "wrap";

      const checkBtn = document.createElement("button");
      checkBtn.type = "button";
      checkBtn.className = "btn btn-primary";
      checkBtn.textContent = "Check Sentence";

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "btn";
      clearBtn.textContent = "Reset Tiles";

      const feedbackEl = document.createElement("div");
      const footer = document.createElement("div");
      footer.className = "step-footer";

      const findTile = (tId) => tiles.find((t) => t.id === tId);

      function assignTileToSlot(tileId, slotKey) {
        if (answered || !tileId) return;
        for (const k of Object.keys(placed)) {
          if (placed[k] === tileId) placed[k] = null;
        }
        placed[slotKey] = tileId;
        selectedTileId = null;
        drawSatzbauBoard();
      }

      function removeTileFromSlot(slotKey) {
        if (answered) return;
        placed[slotKey] = null;
        drawSatzbauBoard();
      }

      function drawSatzbauBoard(evalResult = null) {
        slotsWrap.innerHTML = "";
        bankEl.innerHTML = "";

        const placedIds = new Set(Object.values(placed).filter(Boolean));

        for (const slotMeta of SATZBAU_SLOTS) {
          const slotEl = document.createElement("div");
          slotEl.className = `satzbau-slot ${slotMeta.key}`;
          if (selectedTileId && !answered) slotEl.classList.add("selected-target");
          if (evalResult) {
            const r = evalResult.slotResults[slotMeta.key];
            if (r.expected || r.actual) {
              slotEl.classList.add(r.ok ? "slot-ok" : "slot-err");
            }
          }

          const lbl = document.createElement("span");
          lbl.className = "slot-label";
          lbl.textContent = slotMeta.label;
          slotEl.appendChild(lbl);

          const tileId = placed[slotMeta.key];
          if (tileId) {
            const tile = findTile(tileId);
            const tileBtn = document.createElement("button");
            tileBtn.type = "button";
            tileBtn.className = "word-tile placed";
            tileBtn.textContent = tile.text;
            tileBtn.draggable = !answered;
            tileBtn.addEventListener("dragstart", (e) => {
              e.dataTransfer.setData("text/plain", tile.id);
            });
            tileBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              removeTileFromSlot(slotMeta.key);
            });
            slotEl.appendChild(tileBtn);
          } else {
            const emptyHint = document.createElement("span");
            emptyHint.className = "muted";
            emptyHint.style.fontSize = "0.78rem";
            emptyHint.textContent = answered ? "—" : "Drop / tap here";
            slotEl.appendChild(emptyHint);
          }

          slotEl.addEventListener("dragover", (e) => {
            if (answered) return;
            e.preventDefault();
            slotEl.classList.add("drag-over");
          });
          slotEl.addEventListener("dragleave", () => slotEl.classList.remove("drag-over"));
          slotEl.addEventListener("drop", (e) => {
            e.preventDefault();
            slotEl.classList.remove("drag-over");
            const droppedId = e.dataTransfer.getData("text/plain");
            assignTileToSlot(droppedId, slotMeta.key);
          });
          slotEl.addEventListener("click", () => {
            if (selectedTileId) {
              assignTileToSlot(selectedTileId, slotMeta.key);
            }
          });

          slotsWrap.appendChild(slotEl);
        }

        const remainingTiles = tiles.filter((t) => !placedIds.has(t.id));
        if (remainingTiles.length === 0) {
          bankEl.innerHTML = `<span class="muted" style="font-size:0.85rem;">All tiles placed — click Check Sentence (or tap a placed tile to remove it).</span>`;
        } else {
          for (const tile of remainingTiles) {
            const tBtn = document.createElement("button");
            tBtn.type = "button";
            tBtn.className = "word-tile";
            if (selectedTileId === tile.id) {
              tBtn.style.borderColor = "var(--primary)";
              tBtn.style.background = "var(--info-bg)";
            }
            tBtn.textContent = tile.text;
            tBtn.draggable = !answered;
            tBtn.addEventListener("dragstart", (e) => {
              e.dataTransfer.setData("text/plain", tile.id);
            });
            tBtn.addEventListener("click", () => {
              if (answered) return;
              if (selectedTileId === tile.id) {
                selectedTileId = null;
              } else {
                selectedTileId = tile.id;
              }
              drawSatzbauBoard();
            });
            bankEl.appendChild(tBtn);
          }
        }
      }

      clearBtn.addEventListener("click", () => {
        if (answered) return;
        for (const k of Object.keys(placed)) placed[k] = null;
        selectedTileId = null;
        drawSatzbauBoard();
      });

      checkBtn.addEventListener("click", async () => {
        if (answered) return;
        answered = true;
        gradedCount += 1;
        checkBtn.disabled = true;
        clearBtn.disabled = true;

        const userSlots = {};
        for (const k of Object.keys(placed)) {
          userSlots[k] = placed[k] ? findTile(placed[k])?.text || "" : "";
        }
        const res = gradeSatzbau(userSlots, puzzle);

        await state.store.addStudyActivity({
          category: "satzbau",
          isCorrect: res.correct
        });

        drawSatzbauBoard(res);

        if (res.correct) {
          correctCount += 1;
          feedbackEl.innerHTML = `
            <div class="feedback-pill ok">
              Correct! <strong>${escapeHtml(res.expectedSentence)}</strong>
              <div class="tip-pill">${escapeHtml(res.rule)}</div>
            </div>
          `;
        } else {
          feedbackEl.innerHTML = `
            <div class="feedback-pill err">
              Expected: <strong>${escapeHtml(res.expectedSentence)}</strong>
              <div class="tip-pill">${escapeHtml(res.rule)}</div>
            </div>
          `;
        }

        const audioWrap = makeAudioControls(res.expectedSentence);
        feedbackEl.appendChild(audioWrap);
        speakGerman(res.expectedSentence, { rate: 1.0 });
        showNextButton(footer);
      });

      drawSatzbauBoard();
      actionRow.append(checkBtn, clearBtn);
      card.append(slotsWrap, bankEl, actionRow, feedbackEl, footer);
      rootEl.appendChild(card);

      setKeyHandler((e) => {
        if (answered && (e.key === " " || e.key === "Enter")) {
          e.preventDefault();
          idx += 1;
          renderCurrentStep();
        }
      });
      return;
    }

    if (step.type === "conjugation") {
      const item = step.item;
      const hasPrefix = Boolean(item.prefix);

      card.innerHTML = `
        <span class="badge">Verb Conjugation${hasPrefix ? " • Separable Prefix" : ""}</span>
        <h2 style="margin-top:0.6rem;">${escapeHtml(item.sentenceTemplate)}</h2>
        <div class="muted">${escapeHtml(item.en)}</div>
        <div style="margin-top:0.5rem;">
          <span class="badge">Infinitive: ${escapeHtml(item.infinitive)}</span>
          <span class="badge">Subject: ${escapeHtml(item.pronoun)}</span>
        </div>
      `;

      const form = document.createElement("form");
      const inputsWrap = document.createElement("div");
      inputsWrap.className = `conj-inputs ${hasPrefix ? "has-prefix" : ""}`;

      const verbInput = document.createElement("input");
      verbInput.type = "text";
      verbInput.className = "typing-input";
      verbInput.placeholder = "Conjugated verb (Pos 2)…";
      verbInput.autocomplete = "off";
      verbInput.autocapitalize = "off";
      verbInput.spellcheck = false;

      let activeInput = verbInput;
      verbInput.addEventListener("focus", () => { activeInput = verbInput; });
      inputsWrap.appendChild(verbInput);

      let prefixInput = null;
      if (hasPrefix) {
        prefixInput = document.createElement("input");
        prefixInput.type = "text";
        prefixInput.className = "typing-input";
        prefixInput.placeholder = "Prefix (end)…";
        prefixInput.autocomplete = "off";
        prefixInput.autocapitalize = "off";
        prefixInput.spellcheck = false;
        prefixInput.addEventListener("focus", () => { activeInput = prefixInput; });
        inputsWrap.appendChild(prefixInput);
      }

      const umlautBar = createUmlautBar(() => activeInput);
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.className = "btn btn-primary";
      checkBtn.textContent = "Check Verb";

      const feedbackEl = document.createElement("div");
      const footer = document.createElement("div");
      footer.className = "step-footer";
      let answered = false;

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (answered) {
          idx += 1;
          renderCurrentStep();
          return;
        }
        answered = true;
        gradedCount += 1;

        const res = gradeConjugation(
          { verbInput: verbInput.value, prefixInput: prefixInput?.value || "" },
          item
        );
        verbInput.disabled = true;
        if (prefixInput) prefixInput.disabled = true;
        checkBtn.disabled = true;

        await state.store.addStudyActivity({
          category: "conjugation",
          isCorrect: res.correct
        });

        const completedSentence = hasPrefix
          ? item.sentenceTemplate
              .replace("___", item.answer)
              .replace("___", item.prefix)
          : item.sentenceTemplate.replace("___", item.answer);

        if (res.correct) {
          correctCount += 1;
          feedbackEl.innerHTML = `
            <div class="feedback-pill ok">
              Correct! <strong>${escapeHtml(completedSentence)}</strong>
              <div class="tip-pill">${escapeHtml(res.tip)}</div>
            </div>
          `;
        } else {
          feedbackEl.innerHTML = `
            <div class="feedback-pill err">
              Expected <strong>${escapeHtml(res.expected)}</strong> → ${escapeHtml(completedSentence)}
              <div class="tip-pill">${escapeHtml(res.tip)}</div>
            </div>
          `;
        }

        feedbackEl.appendChild(makeAudioControls(completedSentence));
        speakGerman(completedSentence, { rate: 1.0 });
        showNextButton(footer);
      });

      form.append(inputsWrap, umlautBar, checkBtn);
      card.append(form, feedbackEl, footer);
      rootEl.appendChild(card);
      verbInput.focus();

      setKeyHandler((e) => {
        if (answered && (e.key === " " || e.key === "Enter")) {
          e.preventDefault();
          idx += 1;
          renderCurrentStep();
        }
      });
      return;
    }

    if (step.type === "cases") {
      const item = step.item;
      const caseBadge = item.caseType === "accusative" ? "Accusative Case" : "Dative Case";

      card.innerHTML = `
        <span class="badge">${caseBadge}</span>
        <span class="badge" style="margin-left:0.35rem;">${escapeHtml(item.nounHint)}</span>
        <h2 style="margin-top:0.65rem;">${escapeHtml(item.prompt)}</h2>
        <div class="muted">${escapeHtml(item.en)}</div>
      `;

      // Reference table collapsible
      const details = document.createElement("details");
      details.className = "case-table-wrap";
      details.innerHTML = `
        <summary>Case Reference Table (Nom / Acc / Dat)</summary>
        <table class="case-table">
          <thead>
            <tr><th>Case</th><th>der (m)</th><th>die (f)</th><th>das (n)</th><th>die (pl)</th></tr>
          </thead>
          <tbody>
            ${CASE_REFERENCE_TABLE.definite
              .map(
                (r) =>
                  `<tr><td>${escapeHtml(r.caseName)}</td><td class="${
                    r.m !== "der" ? "case-change" : ""
                  }">${escapeHtml(r.m)}</td><td class="${
                    r.f !== "die" ? "case-change" : ""
                  }">${escapeHtml(r.f)}</td><td class="${
                    r.n !== "das" ? "case-change" : ""
                  }">${escapeHtml(r.n)}</td><td class="${
                    r.pl !== "die" ? "case-change" : ""
                  }">${escapeHtml(r.pl)}</td></tr>`
              )
              .join("")}
          </tbody>
        </table>
      `;
      card.appendChild(details);

      const optsGrid = document.createElement("div");
      optsGrid.className = "options-grid";
      const feedbackEl = document.createElement("div");
      const footer = document.createElement("div");
      footer.className = "step-footer";
      let answered = false;
      const optionBtns = [];

      const chooseCase = async (btn, chosen) => {
        if (answered) return;
        answered = true;
        gradedCount += 1;
        const isCorrect = chosen === item.answer;

        await state.store.addStudyActivity({
          category: "cases",
          isCorrect
        });

        const filledSentence = item.prompt.replace("___", item.answer);

        if (isCorrect) {
          correctCount += 1;
          btn.classList.add("selected-correct");
          feedbackEl.innerHTML = `
            <div class="feedback-pill ok">
              Correct! <strong>${escapeHtml(filledSentence)}</strong>
              <div class="tip-pill">${escapeHtml(item.rule)}</div>
            </div>
          `;
        } else {
          btn.classList.add("selected-wrong");
          feedbackEl.innerHTML = `
            <div class="feedback-pill err">
              Expected <strong>${escapeHtml(item.answer)}</strong> → ${escapeHtml(filledSentence)}
              <div class="tip-pill">${escapeHtml(item.rule)}</div>
            </div>
          `;
        }

        for (const sibling of optionBtns) {
          sibling.disabled = true;
          if (sibling.dataset.value === item.answer) sibling.classList.add("selected-correct");
        }
        feedbackEl.appendChild(makeAudioControls(filledSentence));
        speakGerman(filledSentence, { rate: 1.0 });
        showNextButton(footer);
      };

      item.options.forEach((optLabel, oIdx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn option-btn";
        btn.dataset.value = optLabel;
        btn.innerHTML = `<span>${escapeHtml(optLabel)}</span><span class="kbd-hint">${oIdx + 1}</span>`;
        btn.addEventListener("click", () => chooseCase(btn, optLabel));
        optionBtns.push(btn);
        optsGrid.appendChild(btn);
      });

      card.append(optsGrid, feedbackEl, footer);
      rootEl.appendChild(card);

      setKeyHandler((e) => {
        if (!answered && ["1", "2", "3", "4"].includes(e.key)) {
          const i = Number(e.key) - 1;
          if (optionBtns[i]) chooseCase(optionBtns[i], item.options[i]);
        } else if (answered && (e.key === " " || e.key === "Enter")) {
          e.preventDefault();
          idx += 1;
          renderCurrentStep();
        }
      });
      return;
    }

    function showNextButton(container) {
      container.innerHTML = "";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "btn btn-primary";
      nextBtn.textContent = idx + 1 >= steps.length ? "Finish" : "Next →";
      nextBtn.addEventListener("click", () => {
        idx += 1;
        renderCurrentStep();
      });
      container.appendChild(nextBtn);
      nextBtn.focus();
    }
  }

  renderCurrentStep();
}

function renderSessionSummary({ heading, score, xpEarned, extraLine }) {
  setKeyHandler((e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      renderHome();
    }
  });
  rootEl.innerHTML = `
    <div class="card" style="text-align:center; padding: 2rem 1.25rem;">
      <span class="badge badge-ok">Completed</span>
      <h2 style="margin-top:0.65rem;">${escapeHtml(heading)}</h2>
      <p style="font-size:1.15rem;">Score: <strong>${score}%</strong> • +<strong>${xpEarned} XP</strong></p>
      <p class="muted">${escapeHtml(extraLine)}</p>
      <button id="summary-home-btn" type="button" class="btn btn-primary" style="margin-top:0.75rem;">Back to Home</button>
    </div>
  `;
  document.getElementById("summary-home-btn").addEventListener("click", renderHome);
}

function startSrsSession(initialQueue) {
  const queue = [...initialQueue];
  let reviewedCount = 0;

  function drawCard() {
    if (queue.length === 0) {
      setKeyHandler(null);
      refreshStoreCache().then(() => {
        renderSessionSummary({
          heading: "Flashcard Review Complete",
          score: 100,
          xpEarned: reviewedCount * 3,
          extraLine: `You completed ${reviewedCount} card review(s) today.`
        });
      });
      return;
    }

    const cardRecord = queue[0];
    const word = state.wordsById.get(cardRecord.wordId);
    if (!word) {
      queue.shift();
      drawCard();
      return;
    }

    const isReverse = cardRecord.type === "reverse";
    const spokenWord = word.article ? `${word.article} ${word.de}` : word.de;
    const previews = previewRatings(cardRecord);
    let revealed = false;

    rootEl.innerHTML = "";

    const topBar = document.createElement("div");
    topBar.className = "player-top";
    topBar.innerHTML = `
      <button id="srs-quit-btn" type="button" class="btn btn-sm">Back</button>
      <span class="muted" style="font-size:0.9rem;">Remaining in session: <strong>${queue.length}</strong></span>
    `;
    rootEl.appendChild(topBar);
    document.getElementById("srs-quit-btn").addEventListener("click", async () => {
      setKeyHandler(null);
      await refreshStoreCache();
      renderHome();
    });

    const cardEl = document.createElement("div");
    cardEl.className = "card word-spotlight";

    const cardBadgeText = `${isReverse ? "Reverse (EN → DE)" : "Word Card"} • ${
      cardRecord.isNew ? "New" : cardRecord.state === "learning" ? "Learning" : "Review"
    }`;

    if (isReverse) {
      cardEl.innerHTML = `
        <span class="badge">${escapeHtml(cardBadgeText)}</span>
        <div class="big-german" style="margin-top:0.75rem;">${escapeHtml(word.en)}</div>
        <div class="muted">${escapeHtml(word.pos)}</div>
      `;
    } else {
      cardEl.innerHTML = `
        <span class="badge">${escapeHtml(cardBadgeText)}</span>
        <div class="big-german" style="margin-top:0.75rem;">${escapeHtml(word.de)}</div>
        <div class="muted">${escapeHtml(word.pos)}</div>
      `;
      cardEl.appendChild(makeAudioControls(word.de, { audioFile: word.audio }));
    }

    const backWrap = document.createElement("div");
    backWrap.hidden = true;
    const reverseResultEl = document.createElement("div");

    const genderBadge = word.article
      ? `<span class="article-badge article-${word.article}">${word.article}</span> `
      : "";
    const answerBlock = document.createElement("div");
    answerBlock.innerHTML = `
      <hr style="border:none;border-top:1px solid var(--border);margin:1rem 0;">
      <div class="big-english">${genderBadge}${escapeHtml(isReverse ? word.de : word.en)}</div>
      ${word.plural ? `<div class="muted">Plural: <strong>die ${escapeHtml(word.plural)}</strong></div>` : ""}
      <div class="example-box">
        <div><strong>${escapeHtml(word.exampleDe)}</strong></div>
        <div class="muted">${escapeHtml(word.exampleEn)}</div>
      </div>
    `;
    backWrap.append(reverseResultEl, answerBlock, makeAudioControls(word.exampleDe, { labelPrefix: "Sentence" }));

    const ratingsGrid = document.createElement("div");
    ratingsGrid.className = "srs-ratings";
    const rateButtons = [];

    const submitRating = async (rating) => {
      const wasNew = Boolean(cardRecord.isNew);
      const wasLearning = cardRecord.state === "learning";
      const { card: updated, requeueInSession } = reviewCard(cardRecord, rating);
      await state.store.put("cards", updated);

      // M2: Introduce Reverse (EN -> DE) card once a Word card graduates to Review
      if (cardRecord.type === "word" && wasLearning && updated.state === "review") {
        const revId = `reverse:${word.id}`;
        const existingRev = await state.store.get("cards", revId);
        if (!existingRev) {
          await state.store.put(
            "cards",
            createCard({ cardId: revId, wordId: word.id, type: "reverse", now: Date.now() })
          );
        }
      }

      await state.store.addStudyActivity({
        xp: 3,
        cardsReviewed: 1,
        newCards: wasNew ? 1 : 0
      });
      reviewedCount += 1;

      queue.shift();
      if (requeueInSession) {
        const insertAt = Math.min(queue.length, 2);
        queue.splice(insertAt, 0, updated);
      }
      drawCard();
    };

    [
      ["again", "Again"],
      ["hard", "Hard"],
      ["good", "Good"],
      ["easy", "Easy"]
    ].forEach(([rating, label], rIdx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `btn srs-rate-btn ${rating}`;
      btn.innerHTML = `<span>${label} (${rIdx + 1})</span><small>${escapeHtml(previews[rating])}</small>`;
      btn.addEventListener("click", () => submitRating(rating));
      rateButtons.push({ rating, btn });
      ratingsGrid.appendChild(btn);
    });
    backWrap.appendChild(ratingsGrid);

    const revealAnswer = (typedCheck = null) => {
      if (revealed) return;
      revealed = true;
      if (typedCheck) {
        reverseResultEl.innerHTML = typedCheck.correct
          ? `<div class="feedback-pill ok">Nice! <strong>${escapeHtml(typedCheck.expected)}</strong>${
              typedCheck.tip ? `<br><span class="tip-pill">${escapeHtml(typedCheck.tip)}</span>` : ""
            }</div>`
          : `<div class="feedback-pill err">Expected: <strong>${escapeHtml(typedCheck.expected)}</strong></div>`;
      }
      backWrap.hidden = false;
      speakGerman(spokenWord, { rate: 1.0, audioFile: word.audio });
    };

    if (isReverse) {
      const form = document.createElement("form");
      form.style.textAlign = "left";
      const input = document.createElement("input");
      input.type = "text";
      input.className = "typing-input";
      input.placeholder = "Type the German translation…";
      input.autocomplete = "off";
      input.autocapitalize = "off";
      input.spellcheck = false;

      const umlautBar = document.createElement("div");
      umlautBar.className = "umlaut-bar";
      for (const ch of ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü"]) {
        const uBtn = document.createElement("button");
        uBtn.type = "button";
        uBtn.className = "btn umlaut-btn";
        uBtn.textContent = ch;
        uBtn.addEventListener("click", () => {
          const start = input.selectionStart ?? input.value.length;
          const end = input.selectionEnd ?? input.value.length;
          input.value = input.value.slice(0, start) + ch + input.value.slice(end);
          input.focus();
          input.setSelectionRange(start + 1, start + 1);
        });
        umlautBar.appendChild(uBtn);
      }

      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.className = "btn btn-primary";
      checkBtn.textContent = "Check & Show Answer";

      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (revealed) return;
        input.disabled = true;
        checkBtn.disabled = true;
        const result = gradeTyping(input.value, word, { strictCapitalization: false });
        revealAnswer(result);
      });

      form.append(input, umlautBar, checkBtn);
      cardEl.append(form, backWrap);
      rootEl.appendChild(cardEl);
      input.focus();
    } else {
      const showBtn = document.createElement("button");
      showBtn.type = "button";
      showBtn.className = "btn btn-primary";
      showBtn.style.marginTop = "1rem";
      showBtn.textContent = "Show Answer";
      showBtn.addEventListener("click", () => {
        showBtn.hidden = true;
        revealAnswer();
      });
      cardEl.append(showBtn, backWrap);
      rootEl.appendChild(cardEl);
    }

    setKeyHandler((e) => {
      if (!revealed && !isReverse && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        const showBtn = cardEl.querySelector(".btn-primary");
        if (showBtn) showBtn.hidden = true;
        revealAnswer();
      } else if (revealed && ["1", "2", "3", "4"].includes(e.key)) {
        const picked = rateButtons[Number(e.key) - 1];
        if (picked) submitRating(picked.rating);
      } else if (e.key.toLowerCase() === "a") {
        speakGerman(spokenWord, { rate: 1.0, audioFile: word.audio });
      } else if (e.key.toLowerCase() === "s") {
        speakGerman(spokenWord, { rate: 0.7, audioFile: word.audio });
      }
    });
  }

  drawCard();
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker
    .register("./sw.js")
    .then((reg) => {
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            swUpdateBannerEl.hidden = false;
          }
        });
      });
    })
    .catch(() => {});

  swReloadBtn.addEventListener("click", () => window.location.reload());
}

async function bootstrap() {
  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (typeof state.keyHandler === "function") {
      state.keyHandler(e);
    }
  });

  brandHomeBtn?.addEventListener("click", () => {
    refreshStoreCache().then(renderHome);
  });

  navProgressBtn?.addEventListener("click", () => {
    refreshStoreCache().then(renderProgressScreen);
  });

  themeToggleBtn?.addEventListener("click", async () => {
    const nextIdx = (THEME_CYCLE.indexOf(state.theme) + 1) % THEME_CYCLE.length;
    const nextTheme = THEME_CYCLE[nextIdx];
    applyTheme(nextTheme);
    if (state.store) {
      await state.store.setSetting("theme", nextTheme);
    }
  });

  initAudio((status) => {
    if (!status.supported) {
      voiceStatusEl.textContent = "Speech unavailable";
      voiceStatusEl.className = "voice-pill warn";
      voiceWarningEl.hidden = false;
      return;
    }
    if (status.hasGermanVoice) {
      voiceStatusEl.textContent = `Voice: ${status.voiceName}`;
      voiceStatusEl.className = "voice-pill ok";
      voiceWarningEl.hidden = true;
    } else {
      voiceStatusEl.textContent = "No German voice";
      voiceStatusEl.className = "voice-pill warn";
      voiceWarningEl.hidden = false;
    }
  });

  registerServiceWorker();

  try {
    state.store = await createBrowserStore();

    const indexRes = await fetch("content/units.json");
    if (!indexRes.ok) throw new Error(`HTTP ${indexRes.status} loading units.json`);
    const indexData = await indexRes.json();
    state.unitsIndex = indexData.units ?? [];

    const unitPayloads = await Promise.all(
      state.unitsIndex.map(async (u) => {
        const res = await fetch(u.file);
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${u.file}`);
        return res.json();
      })
    );

    for (const unitData of unitPayloads) {
      state.unitsData.set(unitData.unit, unitData);
      for (const word of unitData.words) {
        state.wordsById.set(word.id, word);
      }
    }

    await refreshStoreCache();
    renderHome();
  } catch (err) {
    console.error("Linguaflow startup error:", err);
    rootEl.innerHTML = `<div class="card"><p class="muted">Failed to load Linguaflow: ${escapeHtml(err.message)}</p></div>`;
  }
}

window.addEventListener("error", (event) => {
  console.error("Runtime error:", event.error || event.message);
});

window.addEventListener("unhandledrejection", (event) => {
  console.error("Unhandled promise rejection:", event.reason);
});

bootstrap();
