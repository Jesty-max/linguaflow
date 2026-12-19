/**
 * SM-2 Spaced Repetition Scheduler with intra-session learning steps.
 */

export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

export const LEARNING_STEPS_MINUTES = [1, 10];
export const GRADUATING_GOOD_DAYS = 1;
export const GRADUATING_EASY_DAYS = 4;

export const DEFAULT_EASE = 2.5;
export const MIN_EASE = 1.3;
export const LAPSE_EASE_PENALTY = 0.2;

export const DEFAULT_DAILY_LIMITS = {
  newPerDay: 20,
  reviewsPerDay: 100
};

/**
 * Create a new SRS card record.
 * @param {object} params
 * @param {string} params.cardId
 * @param {string} [params.wordId]
 * @param {'word'|'reverse'|'cloze'|'grammar'} [params.type]
 * @param {number} [params.now]
 */
export function createCard({ cardId, wordId = null, type = "word", now = Date.now() }) {
  return {
    cardId,
    wordId,
    type,
    state: "learning", // 'learning' | 'review'
    stepIndex: 0,
    ease: DEFAULT_EASE,
    interval: 0, // days (0 while in learning)
    reps: 0,
    lapses: 0,
    isNew: true,
    createdAt: now,
    dueAt: now,
    lastReviewedAt: null
  };
}

function roundEase(val) {
  return Math.max(MIN_EASE, Math.round(val * 100) / 100);
}

/**
 * Apply an SM-2 review rating to a card and return the updated card + session hint.
 * @param {object} card
 * @param {'again'|'hard'|'good'|'easy'} rating
 * @param {number} [now]
 * @returns {{ card: object, requeueInSession: boolean }}
 */
export function reviewCard(card, rating, now = Date.now()) {
  if (!["again", "hard", "good", "easy"].includes(rating)) {
    throw new Error(`Invalid SRS rating: ${rating}`);
  }

  const next = {
    ...card,
    isNew: false,
    lastReviewedAt: now
  };

  if (next.state === "learning") {
    if (rating === "again") {
      next.stepIndex = 0;
      next.dueAt = now + LEARNING_STEPS_MINUTES[0] * MINUTE_MS;
      return { card: next, requeueInSession: true };
    }

    if (rating === "hard") {
      const stepMins = LEARNING_STEPS_MINUTES[next.stepIndex] ?? LEARNING_STEPS_MINUTES[0];
      next.dueAt = now + stepMins * MINUTE_MS;
      return { card: next, requeueInSession: true };
    }

    if (rating === "good") {
      const nextStep = next.stepIndex + 1;
      if (nextStep < LEARNING_STEPS_MINUTES.length) {
        next.stepIndex = nextStep;
        next.dueAt = now + LEARNING_STEPS_MINUTES[nextStep] * MINUTE_MS;
        return { card: next, requeueInSession: true };
      }
      // Graduate to review
      next.state = "review";
      next.stepIndex = 0;
      next.interval = GRADUATING_GOOD_DAYS;
      next.reps += 1;
      next.dueAt = now + next.interval * DAY_MS;
      return { card: next, requeueInSession: false };
    }

    // rating === 'easy' -> graduate immediately
    next.state = "review";
    next.stepIndex = 0;
    next.interval = GRADUATING_EASY_DAYS;
    next.reps += 1;
    next.dueAt = now + next.interval * DAY_MS;
    return { card: next, requeueInSession: false };
  }

  // Review state
  if (rating === "again") {
    next.ease = roundEase(next.ease - LAPSE_EASE_PENALTY);
    next.lapses += 1;
    next.state = "learning";
    next.stepIndex = 0;
    next.interval = 0;
    next.dueAt = now + LEARNING_STEPS_MINUTES[0] * MINUTE_MS;
    return { card: next, requeueInSession: true };
  }

  if (rating === "hard") {
    next.interval = Math.max(1, Math.round(next.interval * 1.2));
    next.reps += 1;
    next.dueAt = now + next.interval * DAY_MS;
    return { card: next, requeueInSession: false };
  }

  if (rating === "good") {
    next.interval = Math.max(1, Math.round(next.interval * next.ease));
    next.reps += 1;
    next.dueAt = now + next.interval * DAY_MS;
    return { card: next, requeueInSession: false };
  }

  // rating === 'easy'
  next.interval = Math.max(1, Math.round(next.interval * next.ease * 1.3));
  next.ease = roundEase(next.ease + 0.15);
  next.reps += 1;
  next.dueAt = now + next.interval * DAY_MS;
  return { card: next, requeueInSession: false };
}

export function formatIntervalLabel(ms) {
  if (ms < DAY_MS) {
    const mins = Math.max(1, Math.round(ms / MINUTE_MS));
    return `${mins}m`;
  }
  const days = Math.round(ms / DAY_MS);
  return days === 1 ? "1d" : `${days}d`;
}

/**
 * Preview interval labels for all 4 rating buttons.
 */
export function previewRatings(card, now = Date.now()) {
  const ratings = ["again", "hard", "good", "easy"];
  const labels = {};
  for (const r of ratings) {
    const { card: simulated } = reviewCard(card, r, now);
    labels[r] = formatIntervalLabel(Math.max(MINUTE_MS, simulated.dueAt - now));
  }
  return labels;
}

export function isCardDue(card, now = Date.now()) {
  return (card.dueAt ?? 0) <= now;
}

/**
 * Select cards due for study respecting daily limits.
 */
export function selectDueQueue(cards, { now = Date.now(), limits = DEFAULT_DAILY_LIMITS, reviewedToday = 0, newToday = 0 } = {}) {
  const remainingNew = Math.max(0, limits.newPerDay - newToday);
  const remainingReviews = Math.max(0, limits.reviewsPerDay - reviewedToday);

  const learningDue = [];
  const reviewDue = [];
  const newCards = [];

  for (const card of cards) {
    if (card.isNew) {
      newCards.push(card);
    } else if (card.state === "learning") {
      // Learning cards stay available during the session even if step timer is short
      if (card.dueAt <= now + 15 * MINUTE_MS) {
        learningDue.push(card);
      }
    } else if (isCardDue(card, now)) {
      reviewDue.push(card);
    }
  }

  learningDue.sort((a, b) => a.dueAt - b.dueAt);
  reviewDue.sort((a, b) => a.dueAt - b.dueAt);
  newCards.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));

  const pickedReviews = reviewDue.slice(0, remainingReviews);
  const pickedNew = newCards.slice(0, remainingNew);

  return [...learningDue, ...pickedReviews, ...pickedNew];
}
