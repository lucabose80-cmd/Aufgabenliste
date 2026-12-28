import test from 'node:test';
import assert from 'node:assert/strict';
import { getLogicalDateString, normalizeResetHour } from '../src/utils/logicalDay.js';
import { mergeCategories } from '../src/utils/localDataTransfer.js';
import { computeDayProgress, computePeriodScore, isPerfectDay } from '../src/utils/routineScore.js';
import { readResetHour, UNCHOSEN_RESET_HOUR_AT } from '../src/utils/resetHourSync.js';
import { getDueTimeSetAt, getTimeStatusForToday } from '../src/utils/taskReminders.js';
import { computeTaskStreak, isTaskDueOnDay, normalizeTask } from '../src/utils/taskSchedule.js';
import { computeTaskConsistencyScore } from '../src/utils/taskScoring.js';
import { endVacation, isVacationDay, startVacation } from '../src/utils/vacation.js';

const today = '2026-12-28'; // Monday
const day = (n) => new Date(2026, 11, 28 + n);
const ymd = (n) => {
  const d = day(n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => ymd(from + i));
const makeTask = (extra = {}) => normalizeTask({ id: 't', type: 'daily', createdAt: day(-60).toISOString(), ...extra });

test('midnight is a valid reset hour', () => {
  assert.equal(normalizeResetHour(0), 0);
  assert.equal(normalizeResetHour('0'), 0);
  assert.equal(normalizeResetHour(undefined), 3);
  assert.equal(normalizeResetHour(24), 3);
  assert.equal(getLogicalDateString(0, new Date(2026, 11, 28, 1)), '2026-12-28');
  assert.equal(getLogicalDateString(3, new Date(2026, 11, 28, 1)), '2026-12-27');
  const status = getTimeStatusForToday('01:00', false, new Date(2026, 11, 28, 2), 0);
  assert.equal(status.state, 'overdue');
});

test('an hour nobody chose is older than any chosen one', () => {
  assert.deepEqual(readResetHour({ resetHour: 0 }), { hour: 0, updatedAt: UNCHOSEN_RESET_HOUR_AT });
  assert.ok(UNCHOSEN_RESET_HOUR_AT < '2026-01-01T00:00:00.000Z');
  assert.equal(readResetHour({}), null);
});

test('vacation days do not break a daily streak', () => {
  const task = makeTask({ completedDates: [...range(-20, -11), ymd(-1)] });
  assert.equal(computeTaskStreak(task, today), 1);
  const periods = endVacation(startVacation([], ymd(-10)), ymd(-1));
  assert.deepEqual(periods, [{ start: ymd(-10), end: ymd(-2) }]);
  assert.equal(computeTaskStreak(task, today, periods), 11);
  assert.equal(computeTaskConsistencyScore({ ...task, createdAt: day(-20).toISOString() }, today, periods).consistencyScore, 100);
});

test('a missed day outside vacation still breaks the streak', () => {
  const task = makeTask({ completedDates: [...range(-20, -11), ymd(-1)] });
  assert.equal(computeTaskStreak(task, today, [{ start: ymd(-10), end: ymd(-3) }]), 1);
});

test('vacation that ends on its first day leaves no period', () => {
  assert.deepEqual(endVacation(startVacation([], today), today), []);
  assert.equal(isVacationDay([{ start: ymd(-2), end: null }], today), true);
});

test('vacation weeks do not break a weekly streak', () => {
  const task = makeTask({ type: 'x-times', targetCount: 2, completedDates: [ymd(-21), ymd(-20), ymd(-7), ymd(-6)] });
  assert.equal(computeTaskStreak(task, today), 1);
  assert.equal(computeTaskStreak(task, today, [{ start: ymd(-14), end: ymd(-9) }]), 2);
});

test('a reached weekly goal is not due again until next week', () => {
  const task = makeTask({ type: 'x-times', targetCount: 1, completedDates: [today] });
  assert.equal(isTaskDueOnDay(task, day(1)), false);
  assert.equal(isTaskDueOnDay(task, day(7)), true);
  assert.equal(isTaskDueOnDay(makeTask({ type: 'specific-days', specificDays: [2] }), day(0)), false);
});

test('scores ignore to-dos and vacation days', () => {
  const tasks = [makeTask({ completedDates: [ymd(-1)] }), makeTask({ id: 'g', type: 'general', isShared: true })];
  assert.equal(isPerfectDay(tasks, day(-1), today), true);
  assert.equal(computeDayProgress(tasks, day(0), today).total, 1);
  assert.equal(computePeriodScore(tasks, [day(-3), day(-2), day(-1)], today), 33);
  assert.equal(computePeriodScore(tasks, [day(-3), day(-2), day(-1)], today, [{ start: ymd(-3), end: ymd(-2) }]), 100);
});

test('a to-do entered after its due time is due the next day', () => {
  const now = new Date(2026, 11, 28, 14);
  const task = { type: 'general', createdAt: now.toISOString() };
  assert.equal(getTimeStatusForToday('09:00', false, now, 3, getDueTimeSetAt(task)).minutesLeft, 19 * 60);
  const nextDay = new Date(2026, 11, 29, 10);
  assert.equal(getTimeStatusForToday('09:00', false, nextDay, 3, getDueTimeSetAt(task)).state, 'overdue');
  assert.equal(getDueTimeSetAt({ ...task, type: 'daily' }), null);
});

test('guest categories are matched by name', () => {
  const existing = [{ id: '1', name: 'Arbeit' }, { id: '9', name: 'Lernen' }];
  const incoming = [{ id: '1', name: 'Allgemein' }, { id: '2', name: 'Unbenutzt' }, { id: '3', name: 'lernen' }];
  const { newCategories, tasks } = mergeCategories(existing, incoming, [{ id: 'a', categoryId: '1' }, { id: 'b', categoryId: '3' }]);
  assert.deepEqual(newCategories.map((c) => c.name), ['Allgemein']);
  assert.notEqual(newCategories[0].id, '1');
  assert.deepEqual(tasks.map((t) => t.categoryId), [newCategories[0].id, '9']);
});
