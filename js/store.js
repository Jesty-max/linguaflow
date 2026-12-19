/**
 * IndexedDB storage wrapper + JSON export/import for Linguaflow.
 * Zero external dependencies so it works 100% offline.
 */

const DB_NAME = "linguaflow-db";
const DB_VERSION = 1;

export const STORE_NAMES = ["progress", "cards", "mistakes", "stats", "settings"];
export const EXPORT_VERSION = 1;
export const ACCURACY_CATEGORIES = [
  "mc",
  "article",
  "typing",
  "listening",
  "satzbau",
  "conjugation",
  "cases"
];

export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildExportPayload(data, exportedAt = new Date().toISOString()) {
  return {
    app: "linguaflow",
    version: EXPORT_VERSION,
    exportedAt,
    stores: {
      progress: Array.isArray(data.progress) ? data.progress : [],
      cards: Array.isArray(data.cards) ? data.cards : [],
      mistakes: Array.isArray(data.mistakes) ? data.mistakes : [],
      stats: Array.isArray(data.stats) ? data.stats : [],
      settings: Array.isArray(data.settings) ? data.settings : []
    }
  };
}

export function parseImportPayload(raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!parsed || typeof parsed !== "object" || parsed.app !== "linguaflow") {
    throw new Error("Invalid backup file: not a Linguaflow export.");
  }
  if (!parsed.stores || typeof parsed.stores !== "object") {
    throw new Error("Invalid backup file: missing stores object.");
  }
  for (const name of STORE_NAMES) {
    if (!Array.isArray(parsed.stores[name])) {
      throw new Error(`Invalid backup file: store "${name}" must be an array.`);
    }
  }
  return parsed;
}

export function computeStreak(statsRows, today = new Date()) {
  const activeDates = new Set(
    statsRows
      .filter((row) => (row.xp ?? 0) > 0 || (row.cardsReviewed ?? 0) > 0)
      .map((row) => row.date)
  );

  let streak = 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (!activeDates.has(localDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (activeDates.has(localDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

export function summarizeAccuracy(statsRows) {
  const totals = {};
  for (const cat of ACCURACY_CATEGORIES) {
    totals[cat] = { right: 0, total: 0, pct: null };
  }

  for (const row of statsRows) {
    const acc = row.accuracy ?? {};
    for (const cat of ACCURACY_CATEGORIES) {
      if (acc[cat]) {
        totals[cat].right += acc[cat].right ?? 0;
        totals[cat].total += acc[cat].total ?? 0;
      }
    }
  }

  for (const cat of ACCURACY_CATEGORIES) {
    if (totals[cat].total > 0) {
      totals[cat].pct = Math.round((totals[cat].right / totals[cat].total) * 100);
    }
  }

  return totals;
}

export function buildStreakCalendar(statsRows, days = 28, today = new Date()) {
  const byDate = new Map(statsRows.map((r) => [r.date, r]));
  const result = [];
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  start.setDate(start.getDate() - (days - 1));

  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = localDateKey(d);
    const row = byDate.get(key);
    const xp = row?.xp ?? 0;
    const cardsReviewed = row?.cardsReviewed ?? 0;
    let level = 0;
    if (xp > 0 || cardsReviewed > 0) level = 1;
    if (xp >= 40 || cardsReviewed >= 10) level = 2;
    if (xp >= 80 || cardsReviewed >= 20) level = 3;

    result.push({
      date: key,
      dayNum: d.getDate(),
      xp,
      cardsReviewed,
      level
    });
  }

  return result;
}

/**
 * Open the browser IndexedDB database.
 */
export function openLinguaflowDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains("progress")) {
        db.createObjectStore("progress", { keyPath: "lessonId" });
      }
      if (!db.objectStoreNames.contains("cards")) {
        db.createObjectStore("cards", { keyPath: "cardId" });
      }
      if (!db.objectStoreNames.contains("mistakes")) {
        db.createObjectStore("mistakes", { keyPath: "id", autoIncrement: true });
      }
      if (!db.objectStoreNames.contains("stats")) {
        db.createObjectStore("stats", { keyPath: "date" });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Create a high-level store API backed by IndexedDB (or an injected adapter for testing).
 */
export function createStore(backend) {
  async function getAll(storeName) {
    return backend.getAll(storeName);
  }
  async function get(storeName, key) {
    return backend.get(storeName, key);
  }
  async function put(storeName, value) {
    return backend.put(storeName, value);
  }
  async function clearAll() {
    return backend.clearAll();
  }

  async function getSetting(key, fallback = null) {
    const row = await get("settings", key);
    return row ? row.value : fallback;
  }

  async function setSetting(key, value) {
    await put("settings", { key, value });
  }

  async function getTodayStats(dateKey = localDateKey()) {
    const existing = await get("stats", dateKey);
    return (
      existing || {
        date: dateKey,
        xp: 0,
        minutes: 0,
        cardsReviewed: 0,
        newCardsToday: 0,
        accuracy: {}
      }
    );
  }

  async function addStudyActivity({
    xp = 0,
    cardsReviewed = 0,
    newCards = 0,
    category = null,
    isCorrect = null,
    dateKey = localDateKey()
  } = {}) {
    const current = await getTodayStats(dateKey);
    const nextAccuracy = { ...(current.accuracy ?? {}) };

    if (category && ACCURACY_CATEGORIES.includes(category) && typeof isCorrect === "boolean") {
      const prevCat = nextAccuracy[category] ?? { right: 0, total: 0 };
      nextAccuracy[category] = {
        right: prevCat.right + (isCorrect ? 1 : 0),
        total: prevCat.total + 1
      };
    }

    const updated = {
      ...current,
      xp: (current.xp ?? 0) + xp,
      cardsReviewed: (current.cardsReviewed ?? 0) + cardsReviewed,
      newCardsToday: (current.newCardsToday ?? 0) + newCards,
      accuracy: nextAccuracy
    };
    await put("stats", updated);
    return updated;
  }

  async function markLessonComplete(lessonId, score) {
    const existing = await get("progress", lessonId);
    await put("progress", {
      lessonId,
      completed: true,
      bestScore: Math.max(score, existing?.bestScore ?? 0),
      lastScore: score,
      completedAt: new Date().toISOString()
    });
  }

  async function logMistake({ exerciseId, wordId = null, category = "mc", wrongAnswer, rule }) {
    const existingAll = await getAll("mistakes");
    const dup = existingAll.find(
      (m) => !m.resolved && m.wordId === wordId && m.category === category
    );

    if (dup) {
      await put("mistakes", {
        ...dup,
        exerciseId,
        wrongAnswer,
        rule,
        attempts: (dup.attempts ?? 1) + 1,
        createdAt: new Date().toISOString()
      });
      return dup.id;
    }

    return put("mistakes", {
      exerciseId,
      wordId,
      category,
      wrongAnswer,
      rule,
      attempts: 1,
      createdAt: new Date().toISOString(),
      resolved: false
    });
  }

  async function getUnresolvedMistakes() {
    const all = await getAll("mistakes");
    return all.filter((m) => !m.resolved);
  }

  async function resolveMistake(id) {
    const row = await get("mistakes", id);
    if (!row) return;
    await put("mistakes", {
      ...row,
      resolved: true,
      resolvedAt: new Date().toISOString()
    });
  }

  async function exportAll() {
    const data = {};
    for (const name of STORE_NAMES) {
      data[name] = await getAll(name);
    }
    const now = new Date().toISOString();
    await setSetting("lastBackupAt", now);
    data.settings = await getAll("settings");
    return buildExportPayload(data, now);
  }

  async function importAll(rawJson) {
    const payload = parseImportPayload(rawJson);
    await clearAll();
    for (const name of STORE_NAMES) {
      for (const item of payload.stores[name]) {
        await put(name, item);
      }
    }
    return payload;
  }

  return {
    getAll,
    get,
    put,
    clearAll,
    getSetting,
    setSetting,
    getTodayStats,
    addStudyActivity,
    markLessonComplete,
    logMistake,
    getUnresolvedMistakes,
    resolveMistake,
    exportAll,
    importAll
  };
}

/**
 * Create the browser IndexedDB backend adapter.
 */
export async function createBrowserStore() {
  const db = await openLinguaflowDB();

  function runTx(storeName, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  const backend = {
    getAll: (storeName) => runTx(storeName, "readonly", (s) => s.getAll()),
    get: (storeName, key) => runTx(storeName, "readonly", (s) => s.get(key)),
    put: (storeName, value) => runTx(storeName, "readwrite", (s) => s.put(value)),
    clearAll: () =>
      Promise.all(STORE_NAMES.map((name) => runTx(name, "readwrite", (s) => s.clear())))
  };

  if (navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {});
  }

  return createStore(backend);
}
