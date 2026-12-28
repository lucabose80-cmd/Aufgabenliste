import { v4 as uuidv4 } from 'uuid';
import { collection, doc, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { normalizeTask } from './taskSchedule.js';

const listOf = (value, isValid) => (Array.isArray(value) ? value.filter((entry) => entry && isValid(entry)) : []);
// Older backups contain this display-only marker
const withoutSyncState = (session) => {
  const clean = { ...session };
  delete clean._hasPendingWrites;
  return clean;
};
const hasId = (entry) => typeof entry.id === 'string' && entry.id !== '';

/** Reads a backup file. Throws with a readable message when the file is something else. */
export const parseBackup = (text) => {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Die Datei ist kein gültiges Backup.');
  }
  if (!raw || !Array.isArray(raw.tasks) || !Array.isArray(raw.categories)) {
    throw new Error('Die Datei ist kein Backup der Aufgabenliste.');
  }
  return {
    tasks: listOf(raw.tasks, hasId).map(normalizeTask),
    categories: listOf(raw.categories, hasId),
    books: listOf(raw.books, hasId),
    readingSessions: listOf(raw.readingSessions, hasId).map(withoutSyncState),
    calorieLogs: listOf(raw.calorieLogs, (log) => typeof log.date === 'string' && log.date !== ''),
    shoppingLists: listOf(raw.shoppingLists, hasId),
    settings: raw.settings && typeof raw.settings === 'object' ? raw.settings : {},
  };
};

/** Existing entries with the same id take the backup's state, everything else stays. */
export const mergeById = (current, incoming, key = 'id') => [
  ...new Map([...current, ...incoming].map((entry) => [entry[key], entry])).values(),
];

export const loadShoppingLists = async (db, uid) => {
  const snap = await getDocs(query(collection(db, 'shared_lists'), where('members', 'array-contains', uid)));
  return Promise.all(snap.docs.map(async (listDoc) => {
    const items = await getDocs(collection(db, 'shared_lists', listDoc.id, 'items'));
    return {
      id: listDoc.id,
      name: listDoc.data().name || '',
      items: items.docs.map((itemDoc) => {
        const { createdAt, ...item } = itemDoc.data();
        return { ...item, id: itemDoc.id, createdAt: createdAt?.toDate?.().toISOString() || null };
      }),
    };
  }));
};

const buildItemWrite = (db, listId, item) => [
  doc(db, 'shared_lists', listId, 'items', item.id),
  { ...item, createdAt: item.createdAt ? new Date(item.createdAt) : serverTimestamp() },
];

/**
 * Lists the person still has only get their missing items back. Lists that are gone are created
 * again for this person alone. `lists` must be written before `items`, whose rules read the list.
 */
export const buildShoppingWrites = (db, uid, currentLists, backupLists) => {
  const lists = [];
  const items = [];
  backupLists.forEach((backupList) => {
    const backupItems = listOf(backupList.items, hasId);
    const current = currentLists.find((list) => list.id === backupList.id);
    if (current) {
      const known = new Set(current.items.map((item) => item.id));
      backupItems.filter((item) => !known.has(item.id)).forEach((item) => items.push(buildItemWrite(db, current.id, item)));
      return;
    }
    const id = uuidv4();
    lists.push([doc(db, 'shared_lists', id), {
      name: backupList.name || 'Einkaufsliste',
      createdBy: uid,
      createdAt: serverTimestamp(),
      members: [uid],
    }]);
    backupItems.forEach((item) => items.push(buildItemWrite(db, id, item)));
  });
  return { lists, items };
};
