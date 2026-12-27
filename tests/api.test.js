import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

// Emulators only. The app is initialised here first, so the handlers do not sign in to the real project.
assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, 'run via npm run test:firebase');
const projectId = 'demo-aufgabenliste';
initializeApp({ projectId });
const db = getFirestore();
const pushes = [];
getMessaging().send = async (message) => { pushes.push(message); };

// The Auth emulator only accepts tokens of existing users
for (const uid of ['alice', 'bob', 'eve']) await getAuth().createUser({ uid });

const { default: notify } = await import('../api/notify.js');
const { default: shopping } = await import('../api/shopping.js');
const { default: cron } = await import('../api/cron.js');

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const tokenFor = (uid) => {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
    iss: `https://securetoken.google.com/${projectId}`, aud: projectId, sub: uid, user_id: uid,
    iat: now, auth_time: now, exp: now + 3600,
  })}.`;
};

const call = async (handler, { method = 'POST', token, body = {} } = {}) => {
  const res = {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; return this; },
  };
  await handler({ method, body, headers: token ? { authorization: `Bearer ${token}` } : {} }, res);
  return res;
};

beforeEach(async () => {
  pushes.length = 0;
  for (const uid of ['alice', 'bob', 'eve']) {
    await db.doc(`users/${uid}`).set({ fcmToken: `fcm-${uid}`, displayName: uid });
  }
  await db.doc('shared_tasks/t1').set({ title: 'Müll', members: ['alice', 'bob'] });
  await db.doc('shared_task_receipts/gone').set({ title: 'Einmalig', members: ['alice', 'bob'], createdAt: new Date() });
  await db.doc('shared_lists/l1').set({ name: 'Wochenende', members: ['alice', 'bob'] });
});

test('push endpoints refuse strangers and send nothing', async () => {
  for (const [handler, body] of [[notify, { taskId: 't1' }], [shopping, { listId: 'l1' }]]) {
    assert.equal((await call(handler, { body })).code, 401);
    assert.equal((await call(handler, { body, token: 'nonsense' })).code, 401);
    assert.equal((await call(handler, { body, token: tokenFor('eve') })).code, 403);
    assert.equal((await call(handler, { body: {}, token: tokenFor('alice') })).code, 400);
  }
  assert.equal((await call(notify, { body: { userIds: ['bob'], title: 'x', body: 'y' } })).code, 401);
  assert.equal(pushes.length, 0);
});

test('members notify only the other members, with a text built on the server', async () => {
  const token = tokenFor('alice');
  assert.equal((await call(notify, { token, body: { taskId: 't1', title: 'forged' } })).data.sent, 1);
  assert.equal((await call(notify, { token, body: { taskId: 'gone' } })).data.sent, 1);
  assert.equal((await call(shopping, { token, body: { listId: 'l1' } })).data.sent, 1);
  assert.deepEqual(pushes.map((p) => p.token), ['fcm-bob', 'fcm-bob', 'fcm-bob']);
  assert.deepEqual(pushes.map((p) => p.notification.body), [
    'alice hat die Aufgabe "Müll" abgeschlossen.',
    'alice hat die Aufgabe "Einmalig" abgeschlossen.',
    'Alles von der Liste "Wochenende" wurde eingekauft.',
  ]);
});

test('cron needs CRON_SECRET and removes old receipts', async () => {
  delete process.env.CRON_SECRET;
  assert.equal((await call(cron, { method: 'GET', token: 'undefined' })).code, 401);
  process.env.CRON_SECRET = 'test-secret';
  assert.equal((await call(cron, { method: 'GET' })).code, 401);
  assert.equal((await call(cron, { method: 'GET', token: 'wrong' })).code, 401);
  await db.doc('shared_task_receipts/old').set({ createdAt: new Date(Date.now() - 72 * 3600 * 1000) });
  assert.equal((await call(cron, { method: 'GET', token: 'test-secret' })).code, 200);
  assert.equal((await db.doc('shared_task_receipts/old').get()).exists, false);
  assert.equal((await db.doc('shared_task_receipts/gone').get()).exists, true);
});
