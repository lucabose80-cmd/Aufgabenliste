import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSubTaskConsistencyScore,
  computeTaskConsistencyScore,
  withUpdatedSubTaskCompletions,
} from '../src/utils/taskScoring.js';

const today = '2026-12-27';
const makeTask = (extra = {}) => ({
  type: 'daily',
  createdAt: new Date(2026, 11, 23, 12).toISOString(),
  completedDates: ['2026-12-23', '2026-12-24'],
  partialCompletions: { '2026-12-25': 0.5, '2026-12-26': 0.5 },
  subTaskCompletions: { '2026-12-25': ['a'], '2026-12-26': ['a'] },
  subTasks: [
    { id: 'a', completed: false },
    { id: 'b', completed: false },
  ],
  ...extra,
});
const score = (task, index) => computeSubTaskConsistencyScore(task, task.subTasks[index], today).consistencyScore;

test('each subtask gets its own percentage', () => {
  const task = makeTask();
  assert.equal(score(task, 0), 100);
  assert.equal(score(task, 1), 50);
  assert.equal(computeTaskConsistencyScore(task, today).consistencyScore, 75);
});

test('a subtask done today counts immediately, an open one does not lower the score', () => {
  const task = makeTask({ subTasks: [{ id: 'a', completed: false }, { id: 'b', completed: true }] });
  assert.equal(score(task, 0), 100);
  assert.equal(score(task, 1), 60);
});

test('partial days without a record are left out instead of counted as missed', () => {
  const task = makeTask({ subTaskCompletions: undefined });
  assert.equal(score(task, 0), 100);
  assert.equal(score(task, 1), 100);
  const onlyUnknown = makeTask({
    createdAt: new Date(2026, 11, 26, 12).toISOString(),
    completedDates: [],
    subTaskCompletions: undefined,
  });
  assert.equal(score(onlyUnknown, 0), null);
});

test('fully missed days count as missed', () => {
  const task = makeTask({ completedDates: [], partialCompletions: {}, subTaskCompletions: {} });
  assert.equal(score(task, 0), 0);
});

test('a subtask added later is only measured from its creation', () => {
  const id = `${new Date(2026, 11, 26, 12).getTime()}-x`;
  const task = makeTask({
    subTaskCompletions: { '2026-12-26': [id] },
    subTasks: [{ id: 'a', completed: false }, { id, completed: false }],
  });
  assert.equal(score(task, 1), 100);
});

test('general to-dos have no percentage', () => {
  assert.equal(score(makeTask({ type: 'general' }), 0), null);
});

test('only partially completed days are recorded', () => {
  const subs = (a, b) => [{ id: 'a', completed: a }, { id: 'b', completed: b }];
  assert.deepEqual(withUpdatedSubTaskCompletions(undefined, today, subs(true, false)), { [today]: ['a'] });
  assert.deepEqual(withUpdatedSubTaskCompletions({ [today]: ['a'] }, today, subs(true, true)), {});
  assert.deepEqual(withUpdatedSubTaskCompletions({ [today]: ['a'] }, today, subs(false, false)), {});
});
