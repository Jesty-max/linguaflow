import test from "node:test";
import assert from "node:assert/strict";
import {
  createCard,
  reviewCard,
  selectDueQueue,
  MIN_EASE,
  MINUTE_MS,
  DAY_MS
} from "../js/srs.js";

test("new card moves through 1m -> 10m learning steps before graduating to 1 day", () => {
  const t0 = 1_700_000_000_000;
  let card = createCard({ cardId: "word:a1-0001", wordId: "a1-0001", now: t0 });

  // Step 0 -> Good -> Step 1 (10 min)
  let res = reviewCard(card, "good", t0);
  assert.equal(res.requeueInSession, true);
  assert.equal(res.card.state, "learning");
  assert.equal(res.card.stepIndex, 1);
  assert.equal(res.card.dueAt, t0 + 10 * MINUTE_MS);

  // Step 1 -> Good -> Graduates to review at 1 day
  const t1 = t0 + 10 * MINUTE_MS;
  res = reviewCard(res.card, "good", t1);
  assert.equal(res.requeueInSession, false);
  assert.equal(res.card.state, "review");
  assert.equal(res.card.interval, 1);
  assert.equal(res.card.dueAt, t1 + 1 * DAY_MS);
});

test("easy graduates a new card immediately to 4 days", () => {
  const t0 = 1_700_000_000_000;
  const card = createCard({ cardId: "word:a1-0002", wordId: "a1-0002", now: t0 });
  const res = reviewCard(card, "easy", t0);

  assert.equal(res.requeueInSession, false);
  assert.equal(res.card.state, "review");
  assert.equal(res.card.interval, 4);
  assert.equal(res.card.dueAt, t0 + 4 * DAY_MS);
});

test("again on a learning card resets to step 0 and re-queues in session", () => {
  const t0 = 1_700_000_000_000;
  let card = createCard({ cardId: "word:a1-0003", wordId: "a1-0003", now: t0 });
  card = reviewCard(card, "good", t0).card; // now stepIndex 1

  const res = reviewCard(card, "again", t0 + 60_000);
  assert.equal(res.requeueInSession, true);
  assert.equal(res.card.state, "learning");
  assert.equal(res.card.stepIndex, 0);
  assert.equal(res.card.dueAt, t0 + 60_000 + 1 * MINUTE_MS);
});

test("review card advances further on Easy than Good, and Hard uses 1.2x", () => {
  const t0 = 1_700_000_000_000;
  const baseReview = {
    ...createCard({ cardId: "word:a1-0004", wordId: "a1-0004", now: t0 }),
    isNew: false,
    state: "review",
    interval: 10,
    ease: 2.5,
    reps: 3
  };

  const hardRes = reviewCard(baseReview, "hard", t0);
  const goodRes = reviewCard(baseReview, "good", t0);
  const easyRes = reviewCard(baseReview, "easy", t0);

  assert.equal(hardRes.card.interval, 12);
  assert.equal(goodRes.card.interval, 25);
  assert.ok(easyRes.card.interval > goodRes.card.interval);
  assert.equal(easyRes.card.interval, 33); // round(10 * 2.5 * 1.3) = 33
});

test("lapse drops ease by 0.2, resets to learning, and respects MIN_EASE floor (1.3)", () => {
  const t0 = 1_700_000_000_000;
  let card = {
    ...createCard({ cardId: "word:a1-0005", wordId: "a1-0005", now: t0 }),
    isNew: false,
    state: "review",
    interval: 10,
    ease: 1.4,
    reps: 4,
    lapses: 0
  };

  // First lapse: 1.4 -> 1.3 (clamped at MIN_EASE)
  let res = reviewCard(card, "again", t0);
  assert.equal(res.requeueInSession, true);
  assert.equal(res.card.state, "learning");
  assert.equal(res.card.lapses, 1);
  assert.equal(res.card.ease, MIN_EASE);

  // Graduate and lapse again: should remain at MIN_EASE
  res = reviewCard(res.card, "easy", t0 + 1000);
  res = reviewCard(res.card, "again", t0 + 2000);
  assert.equal(res.card.ease, MIN_EASE);
  assert.equal(res.card.lapses, 2);
});

test("selectDueQueue respects daily new and review limits", () => {
  const now = 1_700_000_000_000;
  const cards = [
    createCard({ cardId: "n1", wordId: "w1", now }),
    createCard({ cardId: "n2", wordId: "w2", now: now + 1 }),
    createCard({ cardId: "n3", wordId: "w3", now: now + 2 }),
    {
      ...createCard({ cardId: "r1", wordId: "w4", now }),
      isNew: false,
      state: "review",
      dueAt: now - 1000
    },
    {
      ...createCard({ cardId: "r2", wordId: "w5", now }),
      isNew: false,
      state: "review",
      dueAt: now + DAY_MS // not due yet
    }
  ];

  const picked = selectDueQueue(cards, {
    now,
    limits: { newPerDay: 2, reviewsPerDay: 5 },
    newToday: 1,
    reviewedToday: 0
  });

  assert.deepEqual(
    picked.map((c) => c.cardId),
    ["r1", "n1"]
  );
});
