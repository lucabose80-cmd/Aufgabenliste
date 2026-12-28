import { v4 as uuidv4 } from 'uuid';
import { doc, writeBatch } from 'firebase/firestore';
import { normalizeTask } from './taskSchedule.js';

const readJson = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

const readList = (key) => {
  const value = readJson(key, []);
  return Array.isArray(value) ? value : [];
};

export const readGuestData = () => ({
  tasks: readList('tasks').map(normalizeTask),
  categories: readList('categories'),
  books: readList('books'),
  readingSessions: readList('readingSessions'),
  calorieLogs: readList('calorieLogs'),
});

/** Entries the person made themselves; the default categories do not count. */
export const countGuestEntries = (data) =>
  data.tasks.length + data.books.length + data.readingSessions.length + data.calorieLogs.length;

/** Removes what now lives in the account, so it is neither shown nor copied a second time. */
export const clearGuestData = () => {
  ['tasks', 'categories', 'books', 'readingSessions', 'calorieLogs'].forEach((key) => localStorage.removeItem(key));
};

/**
 * Points incoming tasks at the account's category with the same name and
 * returns the categories that the account is still missing.
 */
export const mergeCategories = (existing, incoming, tasks) => {
  const byName = new Map(existing.map((c) => [String(c.name).trim().toLowerCase(), c.id]));
  const takenIds = new Set(existing.map((c) => c.id));
  const usedIds = new Set(tasks.map((t) => t.categoryId));
  const idMap = new Map();
  const newCategories = [];
  incoming.forEach((cat) => {
    const name = String(cat.name).trim().toLowerCase();
    if (byName.has(name)) {
      idMap.set(cat.id, byName.get(name));
      return;
    }
    if (!usedIds.has(cat.id)) return;
    const id = takenIds.has(cat.id) ? uuidv4() : cat.id;
    idMap.set(cat.id, id);
    byName.set(name, id);
    takenIds.add(id);
    newCategories.push({ ...cat, id, order: (existing.length + newCategories.length) * 1000 });
  });
  return {
    newCategories,
    tasks: tasks.map((t) => (idMap.has(t.categoryId) ? { ...t, categoryId: idMap.get(t.categoryId) } : t)),
  };
};

// Firestore allows 500 writes per batch.
const BATCH_SIZE = 400;

/** `writes`: list of [documentReference, data, setOptions?]. */
export const commitInChunks = async (db, writes) => {
  for (let i = 0; i < writes.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    writes.slice(i, i + BATCH_SIZE).forEach(([ref, data, options]) => batch.set(ref, data, options || {}));
    await batch.commit();
  }
};

/** Turns collections into writes below users/{uid}. */
export const buildUserWrites = (db, uid, { tasks, categories, books, readingSessions, calorieLogs }) => [
  ...categories.map((c) => [doc(db, 'users', uid, 'categories', c.id), c]),
  ...tasks.map((t) => [doc(db, 'users', uid, 'tasks', t.id), t]),
  ...books.map((b) => [doc(db, 'users', uid, 'books', b.id), b]),
  ...readingSessions.map((s) => [doc(db, 'users', uid, 'readingSessions', s.id), s]),
  ...calorieLogs.map((l) => [doc(db, 'users', uid, 'calorieLogs', l.date), l]),
];
