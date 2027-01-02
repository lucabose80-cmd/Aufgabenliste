import test from 'node:test';
import assert from 'node:assert/strict';
import { getPeriodDates, getWeekdayRange, isTaskDoneOnDate } from '../src/utils/taskPeriod.js';
import { computeSubTaskConsistencyScore, computeTaskConsistencyScore } from '../src/utils/taskScoring.js';
import { computeDayProgress } from '../src/utils/routineScore.js';
import { computeTaskStreak } from '../src/utils/taskSchedule.js';

// 2027-01-08 is a Friday.
const [fri, sat, sun, mon] = ['2027-01-08', '2027-01-09', '2027-01-10', '2027-01-11'];
const day = (ymd) => new Date(`${ymd}T12:00:00`);
const clean = (extra = {}) => ({
  id: 't',
  type: 'period',
  specificDays: [5, 6, 0],
  createdAt: new Date(2027, 0, 8, 8).toISOString(),
  completedDates: [],
  partialCompletions: { [fri]: 0.5 },
  subTaskCompletions: { [fri]: ['a'] },
  subTasks: [{ id: 'a', completed: true }, { id: 'b', completed: false }],
  ...extra,
});
const score = (task, today) => computeTaskConsistencyScore(task, today).consistencyScore;

test('a period spans its weekdays, also across the week end and over a whole week', () => {
  assert.deepEqual(getWeekdayRange(5, 0), [5, 6, 0]);
  assert.deepEqual(getPeriodDates(clean(), sat), [fri, sat, sun]);
  assert.deepEqual(getPeriodDates(clean({ specificDays: getWeekdayRange(6, 1) }), sun), [sat, sun, mon]);
  assert.equal(getPeriodDates(clean({ specificDays: getWeekdayRange(1, 0) }), sun).length, 7);
  assert.equal(getPeriodDates(clean(), mon), null);
});

test('specific days stay as before: every day on its own', () => {
  const task = clean({ type: 'specific-days', completedDates: [sat] });
  assert.equal(getPeriodDates(task, sat), null);
  assert.ok(!isTaskDoneOnDate(task, sun));
  assert.equal(computeDayProgress([task], day(fri), sat).total, 1);
});

test('a running period does not count against anything', () => {
  assert.equal(score(clean(), sat), null);
  assert.equal(computeDayProgress([clean()], day(sat), sat).total, 0);
  assert.equal(computeDayProgress([clean()], day(fri), sat).total, 0);
  // The finished weekend before (3 days) is neither broken nor extended.
  const earlier = clean({ createdAt: new Date(2027, 0, 1, 8).toISOString(), completedDates: ['2027-01-02'] });
  assert.equal(computeTaskStreak(earlier, sat), 3);
});

test('the last day counts like any due day', () => {
  assert.deepEqual(computeDayProgress([clean()], day(sun), sun), { total: 1, done: 0, percent: 50, hasPartialCredit: true });
});

test('finishing on any day completes the whole period', () => {
  const task = clean({ completedDates: [sat], partialCompletions: { [sat]: 1 } });
  assert.ok([fri, sat, sun].every((d) => isTaskDoneOnDate(task, d)));
  assert.ok(!isTaskDoneOnDate(task, mon));
  assert.equal(score(task, mon), 100);
  assert.equal(computeTaskStreak(task, sun), 3);
});

test('an unfinished period counts with what was checked in the end', () => {
  // On Monday the checks have been reset.
  const task = clean({ subTasks: [{ id: 'a' }, { id: 'b' }] });
  assert.equal(score(task, mon), 50);
  assert.equal(computeSubTaskConsistencyScore(task, task.subTasks[0], mon).consistencyScore, 100);
  assert.equal(computeSubTaskConsistencyScore(task, task.subTasks[1], mon).consistencyScore, 0);
  assert.equal(computeTaskStreak(task, mon), 0);
});
