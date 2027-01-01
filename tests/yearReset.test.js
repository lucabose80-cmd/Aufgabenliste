import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTaskConsistencyScore } from '../src/utils/taskScoring.js';
import { computeTaskStreak, normalizeTask } from '../src/utils/taskSchedule.js';
import { computeYearWrapped, getWrappedYears } from '../src/utils/yearWrapped.js';

const task = (completedDates) => normalizeTask({
  id: 't', type: 'daily', title: 'Lesen',
  createdAt: new Date(2026, 11, 1, 12).toISOString(), completedDates,
});
const score = (t, today) => computeTaskConsistencyScore(t, today).consistencyScore;

test('percentages start over on January 1st, streaks carry on', () => {
  const t = task(['2026-12-30', '2026-12-31']);
  assert.equal(score(t, '2027-01-01'), null);
  assert.equal(computeTaskStreak(t, '2027-01-01'), 2);

  const done = task(['2026-12-31', '2027-01-01']);
  assert.equal(score(done, '2027-01-01'), 100);
  assert.equal(computeTaskStreak(done, '2027-01-01'), 2);
  // December no longer counts: 1 of 2 days in 2027
  assert.equal(score(task(['2027-01-01']), '2027-01-03'), 50);
});

test('the yearly review only counts its own year', () => {
  const tasks = [task(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'])];
  assert.deepEqual(getWrappedYears(tasks, '2027-01-01'), [2026]);
  const wrapped = computeYearWrapped(tasks, 2026, '2027-01-01');
  assert.equal(wrapped.completions, 3);
  assert.equal(wrapped.perfectDays, 3);
  assert.equal(wrapped.score, 10); // 3 of 31 days since the task exists
  assert.deepEqual(wrapped.bestMonth, { month: 11, score: 10 });
  assert.equal(wrapped.longestStreak.days, 3);
});
