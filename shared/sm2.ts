export interface Sm2State {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
}

/**
 * SM-2 spaced repetition update.
 * quality: 1 = Needs Revision (lapse), 3 = Hard, 4 = Good/Known, 5 = Easy/Mastered
 */
export function updateSm2(state: Sm2State, quality: 1 | 3 | 4 | 5): Sm2State & { dueAt: Date; status: 'learning' | 'review' | 'known' } {
  let { easeFactor, intervalDays, repetitions, lapses } = state;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 0;
    lapses += 1;
    easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
    const dueAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    return { easeFactor, intervalDays, repetitions, lapses, dueAt, status: 'learning' };
  }

  if (repetitions === 0) {
    intervalDays = quality === 5 ? 3 : 1;
  } else if (repetitions === 1) {
    intervalDays = quality === 5 ? 8 : 6;
  } else {
    intervalDays = Math.round(intervalDays * easeFactor * (quality === 3 ? 0.8 : quality === 5 ? 1.25 : 1));
  }

  repetitions += 1;
  easeFactor = Math.max(
    1.3,
    Number((easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))).toFixed(2))
  );

  const dueAt = new Date(Date.now() + intervalDays * 24 * 60 * 60 * 1000);
  const status = repetitions >= 3 && intervalDays >= 6 ? 'known' : 'review';
  return { easeFactor, intervalDays, repetitions, lapses, dueAt, status };
}
