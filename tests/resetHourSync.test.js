import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setLogLevel } from 'firebase/firestore';
import { UNCHOSEN_RESET_HOUR_AT, pushResetHourIfNewer, readResetHour } from '../src/utils/resetHourSync.js';

let env;
let db;
let settingsRef;

const owner = { ownerUid: 'alice', updatedAt: '2026-12-28T10:00:00.000Z' };
const push = (hour, updatedAt) => pushResetHourIfNewer(db, settingsRef, { hour, updatedAt }, owner);
const stored = async () => readResetHour((await getDoc(settingsRef)).data());

before(async () => {
  setLogLevel('silent');
  env = await initializeTestEnvironment({
    projectId: 'reset-hour-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  db = env.authenticatedContext('alice').firestore();
  settingsRef = doc(db, 'dailySyncSettings/abcdefghijklmnopqrstuvwx');
});

test('the newest choice wins, whichever order the writes arrive in', async () => {
  await push(5, '2026-12-28T10:00:00.000Z');
  await push(0, '2026-12-28T11:00:00.000Z');
  await push(5, '2026-12-28T10:00:00.000Z');
  assert.deepEqual(await stored(), { hour: 0, updatedAt: '2026-12-28T11:00:00.000Z' });
});

test('an hour nobody has chosen never replaces a chosen one', async () => {
  await push(4, '2026-12-28T10:00:00.000Z');
  await push(3, UNCHOSEN_RESET_HOUR_AT);
  assert.equal((await stored()).hour, 4);
});
