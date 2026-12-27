import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, query,
  serverTimestamp, setDoc, updateDoc, where, setLogLevel,
} from 'firebase/firestore';

let env;
let alice;
let bob;
let eve;
let anon;

before(async () => {
  setLogLevel('silent');
  env = await initializeTestEnvironment({
    projectId: 'rules-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
  const as = (uid) => env.authenticatedContext(uid, { email: `${uid}@Example.com` }).firestore();
  alice = as('alice');
  bob = as('bob');
  eve = as('eve');
  anon = env.unauthenticatedContext().firestore();
});

after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/alice'), { email: 'alice@example.com', fcmToken: 't' });
    await setDoc(doc(db, 'users/alice/calorieLogs/d1'), { kcal: 1 });
    await setDoc(doc(db, 'profiles/alice'), { displayName: 'Alice', updatedAt: 'x' });
    await setDoc(doc(db, 'emailIndex/alice@example.com'), { uid: 'alice' });
    await setDoc(doc(db, 'shared_tasks/t1'), { title: 'T', members: ['alice'], pendingMembers: ['bob'] });
    await setDoc(doc(db, 'shared_tasks/t2'), { title: 'T2', members: ['alice', 'bob'], pendingMembers: [] });
    // Lists are created without pendingMembers
    await setDoc(doc(db, 'shared_lists/l1'), { name: 'L', members: ['alice'] });
    await setDoc(doc(db, 'shared_lists/l2'), { name: 'L2', members: ['alice'], pendingMembers: ['bob'] });
    await setDoc(doc(db, 'shared_lists/l1/items/i1'), { text: 'Milch' });
    await setDoc(doc(db, 'shared_shelves/shelf123'), { ownerUid: 'alice', books: [] });
  });
});

const byField = (db, col, field, uid) => getDocs(query(collection(db, col), where(field, 'array-contains', uid)));

test('private data is owner only', async () => {
  await assertSucceeds(getDoc(doc(alice, 'users/alice')));
  await assertSucceeds(setDoc(doc(alice, 'users/alice/books/b1'), { name: 'B' }));
  await assertSucceeds(getDocs(collection(alice, 'users/alice/calorieLogs')));
  for (const db of [eve, anon]) {
    await assertFails(getDoc(doc(db, 'users/alice')));
    await assertFails(getDocs(collection(db, 'users')));
    await assertFails(getDocs(collection(db, 'users/alice/calorieLogs')));
    await assertFails(setDoc(doc(db, 'users/alice/tasks/x'), { a: 1 }));
    await assertFails(deleteDoc(doc(db, 'users/alice/calorieLogs/d1')));
  }
});

test('profiles and e-mail index: lookup yes, listing and forging no', async () => {
  await assertSucceeds(getDoc(doc(bob, 'profiles/alice')));
  await assertSucceeds(getDoc(doc(bob, 'emailIndex/alice@example.com')));
  await assertSucceeds(getDoc(doc(bob, 'emailIndex/nobody@example.com')));
  await assertSucceeds(setDoc(doc(bob, 'profiles/bob'), { displayName: 'Bob', resetHour: 3, updatedAt: 'x' }));
  await assertSucceeds(setDoc(doc(bob, 'emailIndex/bob@example.com'), { uid: 'bob' }));
  await assertFails(getDocs(collection(bob, 'profiles')));
  await assertFails(getDocs(collection(bob, 'emailIndex')));
  await assertFails(getDoc(doc(anon, 'profiles/alice')));
  await assertFails(getDoc(doc(anon, 'emailIndex/alice@example.com')));
  await assertFails(setDoc(doc(bob, 'profiles/alice'), { displayName: 'X', updatedAt: 'x' }));
  await assertFails(setDoc(doc(bob, 'profiles/bob'), { displayName: 'Bob', email: 'b', updatedAt: 'x' }));
  await assertFails(setDoc(doc(bob, 'emailIndex/alice@example.com'), { uid: 'bob' }));
  await assertFails(setDoc(doc(bob, 'emailIndex/bob@example.com'), { uid: 'alice' }));
});

test('shared documents are visible to members and invited users only', async () => {
  for (const col of ['shared_tasks', 'shared_lists']) {
    await assertSucceeds(byField(alice, col, 'members', 'alice'));
    await assertSucceeds(byField(bob, col, 'pendingMembers', 'bob'));
    await assertFails(byField(eve, col, 'members', 'alice'));
    await assertFails(getDocs(collection(eve, col)));
  }
  await assertFails(getDoc(doc(eve, 'shared_tasks/t1')));
  await assertFails(getDoc(doc(eve, 'shared_lists/l1')));
  await assertFails(deleteDoc(doc(eve, 'shared_tasks/t1')));
  await assertFails(deleteDoc(doc(bob, 'shared_tasks/t1')));
});

test('invite, accept, reject and leave', async () => {
  await assertSucceeds(updateDoc(doc(alice, 'shared_lists/l1'), { pendingMembers: arrayUnion('bob') }));
  await assertFails(setDoc(doc(bob, 'shared_lists/l1'), { name: 'Hacked' }, { merge: true }));
  await assertFails(getDocs(collection(bob, 'shared_lists/l1/items')));
  await assertFails(updateDoc(doc(bob, 'shared_lists/l1'), { members: ['bob'], pendingMembers: [] }));
  await assertFails(updateDoc(doc(bob, 'shared_lists/l1'), { members: arrayUnion('bob', 'eve'), pendingMembers: [] }));
  await assertSucceeds(setDoc(doc(bob, 'shared_lists/l1'), {
    members: arrayUnion('bob'), pendingMembers: arrayRemove('bob'),
  }, { merge: true }));
  await assertSucceeds(getDocs(collection(bob, 'shared_lists/l1/items')));
  await assertSucceeds(updateDoc(doc(bob, 'shared_lists/l1'), { members: arrayRemove('bob') }));
  await assertFails(getDocs(collection(bob, 'shared_lists/l1/items')));

  await assertSucceeds(setDoc(doc(bob, 'shared_tasks/t1'), { pendingMembers: arrayRemove('bob') }, { merge: true }));
  await assertFails(setDoc(doc(bob, 'shared_tasks/t1'), { members: arrayUnion('bob') }, { merge: true }));
});

test('nobody can be added without consent', async () => {
  await assertFails(updateDoc(doc(alice, 'shared_tasks/t1'), { members: arrayUnion('eve') }));
  await assertFails(updateDoc(doc(eve, 'shared_tasks/t1'), { members: arrayUnion('eve') }));
  await assertFails(setDoc(doc(eve, 'shared_tasks/new'), { title: 'Spam', members: ['eve', 'alice'] }));
  await assertFails(setDoc(doc(eve, 'shared_lists/new'), { name: 'Spam', members: ['alice'] }));
  await assertSucceeds(setDoc(doc(eve, 'shared_tasks/new'), { title: 'OK', members: ['eve'], pendingMembers: ['alice'] }));
  await assertSucceeds(setDoc(doc(eve, 'shared_lists/new'), { name: 'OK', members: ['eve'] }));
});

test('list items are for members only', async () => {
  await assertSucceeds(setDoc(doc(alice, 'shared_lists/l1/items/i2'), { text: 'Brot' }));
  await assertSucceeds(updateDoc(doc(alice, 'shared_lists/l1/items/i1'), { completed: true }));
  await assertSucceeds(deleteDoc(doc(alice, 'shared_lists/l1/items/i1')));
  await assertFails(getDocs(collection(eve, 'shared_lists/l1/items')));
  await assertFails(setDoc(doc(eve, 'shared_lists/l1/items/x'), { text: 'x' }));
});

test('a deleted shared task can be restored with its members', async () => {
  const receipt = (members) => ({ members, title: 'T2', createdAt: serverTimestamp() });
  const task = { title: 'T2', members: ['alice', 'bob'], pendingMembers: [] };
  await assertFails(setDoc(doc(eve, 'shared_task_receipts/t2'), receipt(['alice', 'bob'])));
  await assertFails(setDoc(doc(alice, 'shared_task_receipts/t2'), receipt(['alice', 'bob', 'eve'])));
  await assertFails(setDoc(doc(alice, 'shared_task_receipts/none'), receipt(['alice', 'bob'])));
  await assertSucceeds(setDoc(doc(alice, 'shared_task_receipts/t2'), receipt(['alice', 'bob'])));
  await assertFails(getDoc(doc(alice, 'shared_task_receipts/t2')));
  await assertSucceeds(deleteDoc(doc(alice, 'shared_tasks/t2')));
  await assertFails(setDoc(doc(eve, 'shared_tasks/t2'), { ...task, members: ['eve', 'alice'] }));
  await assertFails(setDoc(doc(alice, 'shared_tasks/t2'), { ...task, members: ['alice', 'bob', 'eve'] }));
  await assertSucceeds(setDoc(doc(alice, 'shared_tasks/t2'), task));
});

test('shared shelves: open by id, change only as owner', async () => {
  await assertSucceeds(getDoc(doc(bob, 'shared_shelves/shelf123')));
  await assertFails(getDocs(collection(bob, 'shared_shelves')));
  await assertFails(updateDoc(doc(bob, 'shared_shelves/shelf123'), { title: 'x' }));
  await assertFails(setDoc(doc(bob, 'shared_shelves/other123'), { ownerUid: 'alice' }));
  await assertSucceeds(updateDoc(doc(alice, 'shared_shelves/shelf123'), { title: 'x' }));
});

test('sync settings keep working without sign-in for whoever knows the code', async () => {
  const path = 'dailySyncSettings/abcdefghijklmnopqrstuvwx';
  const data = { ownerUid: 'alice', resetHour: 3, resetHourUpdatedAt: 'x', updatedAt: 'x' };
  await assertSucceeds(setDoc(doc(alice, path), data, { merge: true }));
  await assertSucceeds(getDoc(doc(anon, path)));
  await assertFails(setDoc(doc(bob, path), { ...data, ownerUid: 'bob' }));
});
