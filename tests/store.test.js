import test from "node:test";
import assert from "node:assert/strict";
import {
  createStore,
  computeStreak,
  localDateKey,
  summarizeAccuracy,
  buildStreakCalendar
} from "../js/store.js";
import { createCard } from "../js/srs.js";

function createMemoryBackend() {
  const tables = {
    progress: new Map(),
    cards: new Map(),
    mistakes: new Map(),
    stats: new Map(),
    settings: new Map()
  };
  let nextMistakeId = 1;

  const keyField = {
    progress: "lessonId",
    cards: "cardId",
    mistakes: "id",
    stats: "date",
    settings: "key"
  };

  return {
    async getAll(storeName) {
      return [...tables[storeName].values()];
    },
    async get(storeName, key) {
      return tables[storeName].get(key) ?? undefined;
    },
    async put(storeName, value) {
      const kField = keyField[storeName];
      const item = { ...value };
      if (storeName === "mistakes" && item[kField] === undefined) {
        item[kField] = nextMistakeId++;
      }
      tables[storeName].set(item[kField], item);
      return item[kField];
    },
    async clearAll() {
      for (const map of Object.values(tables)) map.clear();
      nextMistakeId = 1;
    }
  };
}

test("exportAll and importAll preserve all stores across a clean store round-trip", async () => {
  const storeA = createStore(createMemoryBackend());
  await storeA.markLessonComplete("a1-u01-l1", 92);
  await storeA.put("cards", createCard({ cardId: "word:a1-0001", wordId: "a1-0001", now: 1_700_000_000_000 }));
  await storeA.logMistake({
    exerciseId: "a1-u01-l1-art-a1-0008",
    wordId: "a1-0008",
    wrongAnswer: "die",
    rule: "der Morgen"
  });
  await storeA.addStudyActivity({ xp: 45, cardsReviewed: 3, newCards: 1, dateKey: "2026-12-18" });
  await storeA.setSetting("theme", "light");

  const exported = await storeA.exportAll();
  const serialized = JSON.stringify(exported);

  const storeB = createStore(createMemoryBackend());
  await storeB.importAll(serialized);

  assert.equal((await storeB.get("progress", "a1-u01-l1")).bestScore, 92);
  assert.equal((await storeB.get("cards", "word:a1-0001")).wordId, "a1-0001");
  assert.equal((await storeB.getAll("mistakes")).length, 1);
  assert.equal((await storeB.get("stats", "2026-12-18")).xp, 45);
  assert.equal(await storeB.getSetting("theme"), "light");
  assert.ok(await storeB.getSetting("lastBackupAt"));
});

test("importAll rejects malformed or foreign JSON backups", async () => {
  const store = createStore(createMemoryBackend());
  await assert.rejects(() => store.importAll(JSON.stringify({ app: "other" })), /Invalid backup/);
});

test("computeStreak counts consecutive days including yesterday if today has no activity yet", () => {
  const today = new Date(2026, 11, 18); // Dec 18, 2026
  const rows = [
    { date: localDateKey(new Date(2026, 11, 17)), xp: 25 },
    { date: localDateKey(new Date(2026, 11, 16)), xp: 30 },
    { date: localDateKey(new Date(2026, 11, 14)), xp: 20 } // gap on Dec 15
  ];
  assert.equal(computeStreak(rows, today), 2);
});

test("logMistake deduplicates active mistakes and resolveMistake clears them", async () => {
  const store = createStore(createMemoryBackend());
  await store.logMistake({
    exerciseId: "a1-u01-l1-art-a1-0008",
    wordId: "a1-0008",
    category: "article",
    wrongAnswer: "die",
    rule: "der Morgen"
  });
  await store.logMistake({
    exerciseId: "a1-u01-l1-art-a1-0008",
    wordId: "a1-0008",
    category: "article",
    wrongAnswer: "das",
    rule: "der Morgen"
  });

  const active = await store.getUnresolvedMistakes();
  assert.equal(active.length, 1);
  assert.equal(active[0].attempts, 2);
  assert.equal(active[0].wrongAnswer, "das");

  await store.resolveMistake(active[0].id);
  const afterResolve = await store.getUnresolvedMistakes();
  assert.equal(afterResolve.length, 0);
});

test("summarizeAccuracy and buildStreakCalendar compute category percentages and 28-day grid", () => {
  const today = new Date(2026, 11, 18);
  const stats = [
    {
      date: localDateKey(today),
      xp: 85,
      cardsReviewed: 12,
      accuracy: { mc: { right: 8, total: 10 }, article: { right: 3, total: 4 } }
    }
  ];

  const acc = summarizeAccuracy(stats);
  assert.equal(acc.mc.pct, 80);
  assert.equal(acc.article.pct, 75);
  assert.equal(acc.typing.pct, null);

  const cal = buildStreakCalendar(stats, 28, today);
  assert.equal(cal.length, 28);
  assert.equal(cal[27].date, localDateKey(today));
  assert.equal(cal[27].level, 3);
});
