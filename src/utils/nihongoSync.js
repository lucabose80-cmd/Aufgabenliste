import { getApps, initializeApp } from 'firebase/app';
import { doc, getDoc, getFirestore, onSnapshot } from 'firebase/firestore';

export const SYNC_CODE_RE = /^[A-Za-z0-9_-]{16,64}$/;
export const NIHONGO_SYNC_CODE_KEY = 'nihongoSyncCode';
export const NIHONGO_SYNC_CACHE_KEY = 'aufgabenliste_nihongo_sync_cache';

const NIHONGO_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBR17coMzX62oXwQJqUQ7OKo6oenefLfCk',
  authDomain: 'nihongo-trainer-lb80.firebaseapp.com',
  projectId: 'nihongo-trainer-lb80',
  storageBucket: 'nihongo-trainer-lb80.firebasestorage.app',
  messagingSenderId: '1053152483437',
  appId: '1:1053152483437:web:e23c8fbf71439a5fcb8764',
};

export const NIHONGO_SYNC_SOURCES = [
  {
    id: 'kanji',
    label: 'Kanji-Trainer',
    shortLabel: 'Kanji',
    defaultTitle: 'Kanji-Training',
    url: 'https://kanji-trainer-fawn.vercel.app',
  },
  {
    id: 'bunpou',
    label: 'Bunpou-Trainer',
    shortLabel: 'Bunpou',
    defaultTitle: 'Bunpou-Training',
    url: 'https://bunpou-trainer.vercel.app',
  },
  {
    id: 'both',
    label: 'Beide (Kanji + Bunpou)',
    shortLabel: 'Kanji & Bunpou',
    defaultTitle: 'Japanisch-Training (Kanji & Bunpou)',
    url: 'https://kanji-trainer-fawn.vercel.app',
  },
  {
    id: 'italiano',
    label: 'Italiano-Trainer',
    shortLabel: 'Italiano',
    defaultTitle: 'Italienisch-Training',
    url: 'https://italiano-trainer-liart.vercel.app',
  },
  {
    id: 'reading',
    label: 'Lesezeit',
    shortLabel: 'Lesen',
    defaultTitle: 'Täglich lesen',
    internalTab: 'reading-speed',
  },
];

let nihongoDbInstance = null;

function getNihongoDb() {
  if (nihongoDbInstance) return nihongoDbInstance;
  const existing = getApps().find((a) => a.name === 'nihongo-sync');
  const app = existing || initializeApp(NIHONGO_FIREBASE_CONFIG, 'nihongo-sync');
  nihongoDbInstance = getFirestore(app);
  return nihongoDbInstance;
}

export function normalizeSyncSource(value) {
  if (value === 'kanji' || value === 'bunpou' || value === 'both' || value === 'italiano' || value === 'reading') return value;
  return null;
}

export function normalizeAutoSyncTargetMinutes(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < 1 || num > 1440) return null;
  return num;
}

export function normalizeSyncCode(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return SYNC_CODE_RE.test(trimmed) ? trimmed : null;
}

export function getSyncSourceMeta(source) {
  const normalized = normalizeSyncSource(source);
  if (!normalized) return null;
  return NIHONGO_SYNC_SOURCES.find((s) => s.id === normalized) || null;
}

export function loadCachedNihongoStatus() {
  try {
    const raw = localStorage.getItem(NIHONGO_SYNC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCachedNihongoStatus(data) {
  try {
    if (data && typeof data === 'object') {
      localStorage.setItem(NIHONGO_SYNC_CACHE_KEY, JSON.stringify(data));
    } else {
      localStorage.removeItem(NIHONGO_SYNC_CACHE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function subscribeNihongoDailySync(syncCode, onChange, onError) {
  const validCode = normalizeSyncCode(syncCode);
  if (!validCode) return () => {};
  const db = getNihongoDb();
  const ref = doc(db, 'dailySync', validCode);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onChange(null, false);
        return;
      }
      const data = snap.data();
      saveCachedNihongoStatus(data);
      onChange(data, true);
    },
    (error) => {
      if (onError) onError(error);
    },
  );
}

export async function fetchNihongoDailySyncOnce(syncCode) {
  const validCode = normalizeSyncCode(syncCode);
  if (!validCode) return { exists: false, data: null };
  const db = getNihongoDb();
  const snap = await getDoc(doc(db, 'dailySync', validCode));
  if (!snap.exists()) {
    return { exists: false, data: null };
  }
  const data = snap.data();
  saveCachedNihongoStatus(data);
  return { exists: true, data };
}

function getLocalCalendarTodayStr(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readEntryForDate(entry, todayStr, calendarTodayStr = getLocalCalendarTodayStr()) {
  if (!entry || typeof entry !== 'object') {
    return { done: 0, goal: null, completed: false, streakDays: 0 };
  }
  const goal = Number.isFinite(entry.goal) && entry.goal > 0 ? Math.round(entry.goal) : null;
  const matchesDay =
    entry.date === todayStr ||
    (calendarTodayStr > todayStr && entry.date === calendarTodayStr);
  if (!matchesDay) {
    return { done: 0, goal, completed: false, streakDays: Number(entry.streakDays) || 0 };
  }
  const done = Number.isFinite(entry.answered) && entry.answered >= 0 ? Math.round(entry.answered) : 0;
  const completed = Boolean(entry.completed) || (goal !== null && done >= goal);
  return { done, goal, completed, streakDays: Number(entry.streakDays) || 0 };
}

export function evaluateSyncStatusForDate(syncData, source, todayStr) {
  const normalized = normalizeSyncSource(source);
  const calendarTodayStr = getLocalCalendarTodayStr();
  const k = readEntryForDate(syncData?.kanji, todayStr, calendarTodayStr);
  const b = readEntryForDate(syncData?.bunpou, todayStr, calendarTodayStr);
  const it = readEntryForDate(syncData?.italiano, todayStr, calendarTodayStr);

  const kText = k.goal ? `${k.done}/${k.goal}` : `${k.done}`;
  const bText = b.goal ? `${b.done}/${b.goal}` : `${b.done}`;
  const itText = it.goal ? `${it.done}/${it.goal}` : `${it.done}`;

  const base = {
    kanjiDone: k.done,
    kanjiGoal: k.goal,
    kanjiDoneToday: k.completed,
    bunpouDone: b.done,
    bunpouGoal: b.goal,
    bunpouDoneToday: b.completed,
    italianoDone: it.done,
    italianoGoal: it.goal,
    italianoDoneToday: it.completed,
  };

  if (normalized === 'kanji') {
    return {
      ...base,
      completed: k.completed,
      shortLabel: `Kanji ${kText}${k.completed ? ' ✓' : ''}`,
      label: k.completed
        ? `Kanji-Trainer heute erledigt (${kText})`
        : `Kanji-Trainer heute: ${kText}`,
    };
  }

  if (normalized === 'bunpou') {
    return {
      ...base,
      completed: b.completed,
      shortLabel: `Bunpou ${bText}${b.completed ? ' ✓' : ''}`,
      label: b.completed
        ? `Bunpou-Trainer heute erledigt (${bText})`
        : `Bunpou-Trainer heute: ${bText}`,
    };
  }

  if (normalized === 'both') {
    const completed = k.completed && b.completed;
    return {
      ...base,
      completed,
      shortLabel: `Kanji ${kText} · Bunpou ${bText}${completed ? ' ✓' : ''}`,
      label: completed
        ? `Kanji & Bunpou heute erledigt (${kText} · ${bText})`
        : `Heute: Kanji ${kText} · Bunpou ${bText}`,
    };
  }

  if (normalized === 'italiano') {
    return {
      ...base,
      completed: it.completed,
      shortLabel: `Italiano ${itText}${it.completed ? ' ✓' : ''}`,
      label: it.completed
        ? `Italiano-Trainer heute erledigt (${itText})`
        : `Italiano-Trainer heute: ${itText}`,
    };
  }

  return {
    ...base,
    completed: false,
    shortLabel: '',
    label: '',
  };
}

export function evaluateReadingSyncForDate(readingSessions, todayStr, options = {}) {
  const list = Array.isArray(readingSessions) ? readingSessions : [];
  const todaySec = list.reduce((acc, s) => {
    if (s?.date && String(s.date).slice(0, 10) === todayStr) {
      return acc + (Number(s.timeSpent) || 0);
    }
    return acc;
  }, 0);
  const doneMinutes = Math.floor(todaySec / 60);
  const goal =
    normalizeAutoSyncTargetMinutes(options.targetMinutes) ||
    normalizeAutoSyncTargetMinutes(options.globalGoalMinutes) ||
    null;

  if (goal) {
    const completed = todaySec >= goal * 60;
    return {
      completed,
      shortLabel: `Lesen ${doneMinutes}/${goal} Min${completed ? ' ✓' : ''}`,
      label: completed
        ? `Leseziel heute erreicht (${doneMinutes}/${goal} Min)`
        : `Heute gelesen: ${doneMinutes}/${goal} Min`,
      doneMinutes,
      goalMinutes: goal,
      todaySec,
    };
  }

  const completed = todaySec > 0;
  return {
    completed,
    shortLabel:
      doneMinutes > 0
        ? `Lesen ${doneMinutes} Min ✓`
        : todaySec > 0
          ? 'Lesen <1 Min ✓'
          : 'Lesen 0 Min',
    label:
      todaySec > 0
        ? `Heute gelesen (${Math.max(1, doneMinutes)} Min)`
        : 'Heute noch keine Lese-Session gespeichert',
    doneMinutes,
    goalMinutes: null,
    todaySec,
  };
}
