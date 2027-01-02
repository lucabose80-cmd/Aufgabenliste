import { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { format, parseISO, subDays } from 'date-fns';
import { useAuth } from './AuthContext';
import { db, commitFirestoreWrite } from '../firebase';
import { collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch, getDocs, query, where, arrayUnion, arrayRemove, serverTimestamp } from 'firebase/firestore';
import {
  syncNativeBooks,
  syncNativeTasks,
  syncNativeReadingStats,
  syncNativeReminders,
  getNativePendingState,
  clearNativePendingFinish,
  clearNativePendingTaskCompletions,
  clearNativePendingShoppingChecks,
  clearNativePendingOpenTab,
  cacheNativeCovers,
} from '../utils/nativeBridge';
import {
  normalizeLanguages,
  normalizeLanguageEditions,
  computeBookCompletedFromEditions,
  isBookFullyCompleted,
  isBookPlanned,
  getPrimaryActiveLanguage,
  getBookCoverForLanguage,
} from '../utils/bookLanguages';
import { computeBookEditionStats } from '../utils/bookStats';
import { normalizeCategories, normalizeTags } from '../utils/bookCategories';
import { fetchBookGenresAndTags } from '../utils/bookCoverApi';
import { normalizeDueTime, normalizeReminderOffsets, buildUpcomingReminders } from '../utils/taskReminders';
import { normalizeDesignStyle } from '../utils/shelfStyles';
import { buildProfile, publishProfile, subscribeProfile } from '../utils/userDirectory';
import { requestPush } from '../utils/pushApi';
import { computeSubTaskRatio, withUpdatedPartialCompletion, withUpdatedSubTaskCompletions } from '../utils/taskScoring';
import { DEFAULT_RESET_HOUR, getLogicalDateString, getLogicalNow } from '../utils/logicalDay';
import { hasOpenSubTasks, isDailyRoutine, isTaskDoneOnDate, isTaskDueOnDay, normalizeTask } from '../utils/taskSchedule';
import { getPeriodDates, isPeriodPending, isSamePeriod, withoutOtherPeriodDays } from '../utils/taskPeriod';
import { endVacation, hasOpenVacation, normalizeVacationPeriods, startVacation } from '../utils/vacation';
import { UNCHOSEN_RESET_HOUR_AT, loadLocalResetHour, pushResetHourIfNewer, readResetHour, saveLocalResetHour } from '../utils/resetHourSync';
import { buildUserWrites, clearGuestData, commitInChunks, countGuestEntries, mergeCategories, readGuestData } from '../utils/localDataTransfer';
import { buildShoppingWrites, loadShoppingLists, mergeById } from '../utils/backup';
import { fireSafeConfetti, resetSafeConfetti } from '../utils/safeConfetti';
import {
  NIHONGO_SYNC_CODE_KEY,
  normalizeSyncSource,
  normalizeAutoSyncTargetMinutes,
  normalizeSyncCode,
  loadCachedNihongoStatus,
  saveCachedNihongoStatus,
  subscribeNihongoDailySync,
  fetchNihongoDailySyncOnce,
  evaluateSyncStatusForDate,
  evaluateReadingSyncForDate,
} from '../utils/nihongoSync';

const TaskContext = createContext();

export const useTaskContext = () => useContext(TaskContext);

const TIMER_STORAGE_KEY = 'aufgabenliste_timer_state';

const readSavedTimerState = () => {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return { running: false, seconds: 0, baseSeconds: 0, startedAtEpochMs: null };
    const parsed = JSON.parse(raw);
    const base = Math.max(0, Number(parsed.baseSeconds) || 0);
    if (parsed.running && parsed.startedAtEpochMs) {
      const startedAt = Number(parsed.startedAtEpochMs);
      const extra = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      return { running: true, seconds: base + extra, baseSeconds: base, startedAtEpochMs: startedAt };
    }
    return { running: false, seconds: base, baseSeconds: base, startedAtEpochMs: null };
  } catch {
    return { running: false, seconds: 0, baseSeconds: 0, startedAtEpochMs: null };
  }
};

const writeSavedTimerState = (running, baseSeconds, startedAtEpochMs) => {
  try {
    localStorage.setItem(
      TIMER_STORAGE_KEY,
      JSON.stringify({
        running: !!running,
        baseSeconds: Math.max(0, Math.round(Number(baseSeconds) || 0)),
        startedAtEpochMs: running ? (startedAtEpochMs || Date.now()) : null,
      })
    );
  } catch {
    // ignore storage errors
  }
};

const EDITORIAL_DEFAULT_ACCENT = '#C4633B';
const LEGACY_DEFAULT_ACCENTS = new Set(['#6366f1', '#1a73e8', '#8ab4f8']);

export const TaskProvider = ({ children }) => {
  const { user } = useAuth();
  
  // States
  const [personalTasks, setPersonalTasks] = useState([]);
  const [sharedTasks, setSharedTasks] = useState([]);
  
  const tasks = useMemo(
    () => (!user ? personalTasks : Array.from(new Map([...personalTasks, ...sharedTasks].map(t => [t.id, t])).values())),
    [user, personalTasks, sharedTasks]
  );

  const [categories, setCategories] = useState([]);
  const [readingSessions, setReadingSessions] = useState([]);
  const [books, setBooks] = useState([]);
  const [calorieLogs, setCalorieLogs] = useState([]);
  const [calorieGoal, setCalorieGoal] = useState(2000);
  // People this user shares something with or has invited before (never all users)
  const [contacts, setContacts] = useState([]);
  const [listMemberKey, setListMemberKey] = useState('');
  const [profilesByUid, setProfilesByUid] = useState({});

  // Invitations
  const [pendingTasks, setPendingTasks] = useState([]);
  const [pendingLists, setPendingLists] = useState([]);
  
  // Settings
  const [theme, setTheme] = useState('dark');
  const [accentColor, setAccentColor] = useState(EDITORIAL_DEFAULT_ACCENT);
  const [shoppingListId, setShoppingListId] = useState(null);
  const [pinnedNavItems, setPinnedNavItems] = useState(['home', 'reading-speed', 'shopping']);
  const [dashboardOrder, setDashboardOrder] = useState(['tracker', 'highlights', 'chart', 'quickStats']);
  const [pastReviewOrder, setPastReviewOrder] = useState(['tasks', 'perfectDays', 'reading', 'speed', 'calories']);
  const [initialResetHour] = useState(loadLocalResetHour);
  const [resetHour, setResetHour] = useState(initialResetHour.hour);
  // Always holds the latest { hour, updatedAt, owner }; the newest choice wins in every app
  const resetHourRef = useRef(initialResetHour);
  const [resetHourVersion, setResetHourVersion] = useState('');
  const [vacationMode, setVacationMode] = useState(false);
  const [vacationPeriods, setVacationPeriods] = useState([]);
  const [enableReadingFeature, setEnableReadingFeature] = useState(false);
  const [taskColumns, setTaskColumns] = useState(() => {
    const saved = localStorage.getItem('taskColumns');
    return saved === '2' ? 2 : 1;
  });
  const [designStyle, setDesignStyle] = useState(() =>
    normalizeDesignStyle(localStorage.getItem('designStyle'))
  );
  const [readingGoalBooksPerYear, setReadingGoalBooksPerYear] = useState(() => {
    const saved = parseInt(localStorage.getItem('readingGoalBooksPerYear') || '', 10);
    return saved > 0 ? saved : null;
  });
  const [readingGoalMinutesPerDay, setReadingGoalMinutesPerDay] = useState(() => {
    const saved = parseInt(localStorage.getItem('readingGoalMinutesPerDay') || '', 10);
    return saved > 0 ? saved : null;
  });
  const [savedShelfShareId, setSavedShelfShareId] = useState(() => {
    return localStorage.getItem('savedShelfShareId') || null;
  });
  const [nihongoSyncCode, setNihongoSyncCode] = useState(() => {
    return normalizeSyncCode(localStorage.getItem(NIHONGO_SYNC_CODE_KEY) || '') || '';
  });
  const [nihongoDailyStatus, setNihongoDailyStatus] = useState(() => loadCachedNihongoStatus());
  const [nihongoSyncState, setNihongoSyncState] = useState('idle');
  const autoCompletedTodayRef = useRef(new Set());
  const [isLoading, setIsLoading] = useState(true);

  // Global Reading Timer (persisted in localStorage so offline reloads never lose progress)
  const [initialTimerState] = useState(() => readSavedTimerState());
  const [timerRunning, setTimerRunningState] = useState(initialTimerState.running);
  const [timerSeconds, setTimerSecondsState] = useState(initialTimerState.seconds);
  const timerRunningRef = useRef(initialTimerState.running);
  const timerSecondsRef = useRef(initialTimerState.seconds);
  const timerStartRef = useRef(initialTimerState.startedAtEpochMs);
  const timerInitialSecondsRef = useRef(initialTimerState.baseSeconds);

  const setTimerRunning = useCallback((nextValOrFn) => {
    const next = typeof nextValOrFn === 'function' ? !!nextValOrFn(timerRunningRef.current) : !!nextValOrFn;
    if (next === timerRunningRef.current) return;
    if (next) {
      const now = Date.now();
      timerStartRef.current = now;
      timerInitialSecondsRef.current = timerSecondsRef.current;
      timerRunningRef.current = true;
      writeSavedTimerState(true, timerInitialSecondsRef.current, now);
      setTimerRunningState(true);
    } else {
      const currentSec = timerStartRef.current
        ? timerInitialSecondsRef.current + Math.max(0, Math.floor((Date.now() - timerStartRef.current) / 1000))
        : timerSecondsRef.current;
      timerStartRef.current = null;
      timerInitialSecondsRef.current = currentSec;
      timerSecondsRef.current = currentSec;
      timerRunningRef.current = false;
      writeSavedTimerState(false, currentSec, null);
      setTimerSecondsState(currentSec);
      setTimerRunningState(false);
    }
  }, []);

  const setTimerSeconds = useCallback((nextValOrFn) => {
    const raw = typeof nextValOrFn === 'function' ? nextValOrFn(timerSecondsRef.current) : nextValOrFn;
    const clean = Math.max(0, Math.round(Number(raw) || 0));
    timerSecondsRef.current = clean;
    timerInitialSecondsRef.current = clean;
    if (timerRunningRef.current) {
      const now = Date.now();
      timerStartRef.current = now;
      writeSavedTimerState(true, clean, now);
    } else {
      timerStartRef.current = null;
      writeSavedTimerState(false, clean, null);
    }
    setTimerSecondsState(clean);
  }, []);

  useEffect(() => {
    let interval;
    if (timerRunning) {
      if (!timerStartRef.current) {
        const now = Date.now();
        timerStartRef.current = now;
        timerInitialSecondsRef.current = timerSecondsRef.current;
        writeSavedTimerState(true, timerInitialSecondsRef.current, now);
      }
      interval = setInterval(() => {
        const elapsed = Math.max(0, Math.floor((Date.now() - timerStartRef.current) / 1000));
        const nextSec = timerInitialSecondsRef.current + elapsed;
        timerSecondsRef.current = nextSec;
        setTimerSecondsState(nextSec);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [timerRunning]);

  // Load from LocalStorage if NOT logged in
  useEffect(() => {
    if (!user) {
      const savedTasks = localStorage.getItem('tasks');
      const loadedTasks = savedTasks ? JSON.parse(savedTasks) : [];
      setPersonalTasks(loadedTasks.map(normalizeTask));

      const savedCategories = localStorage.getItem('categories');
      const loadedCategories = savedCategories ? JSON.parse(savedCategories) : [
        { id: '1', name: 'Allgemein', color: '#C4633B' },
        { id: '2', name: 'Gesundheit', color: '#3E6E4F' },
        { id: '3', name: 'Lernen', color: '#B57B20' },
      ];
      setCategories(loadedCategories);

      const savedReading = localStorage.getItem('readingSessions');
      setReadingSessions(savedReading ? JSON.parse(savedReading) : []);
      
      const savedBooks = localStorage.getItem('books');
      setBooks(savedBooks ? JSON.parse(savedBooks) : []);

      const savedCalories = localStorage.getItem('calorieLogs');
      setCalorieLogs(savedCalories ? JSON.parse(savedCalories) : []);

      const savedGoal = localStorage.getItem('calorieGoal');
      setCalorieGoal(savedGoal || 2000);

      const savedTheme = localStorage.getItem('theme');
      if (savedTheme) setTheme(savedTheme);

      const savedColor = localStorage.getItem('accentColor');
      const editorialMigrated = localStorage.getItem('editorial_accent_migrated_v1') === '1';
      if (savedColor) {
        if (!editorialMigrated && LEGACY_DEFAULT_ACCENTS.has(savedColor.toLowerCase())) {
          setAccentColor(EDITORIAL_DEFAULT_ACCENT);
          localStorage.setItem('accentColor', EDITORIAL_DEFAULT_ACCENT);
          localStorage.setItem('editorial_accent_migrated_v1', '1');
        } else {
          setAccentColor(savedColor);
        }
      }

      const savedList = localStorage.getItem('shoppingListId');
      if (savedList) setShoppingListId(savedList);

      const savedPinned = localStorage.getItem('pinnedNavItems');
      if (savedPinned) setPinnedNavItems(JSON.parse(savedPinned));

      const savedDash = localStorage.getItem('dashboardOrder');
      if (savedDash) setDashboardOrder(JSON.parse(savedDash));

      const savedPastDash = localStorage.getItem('pastReviewOrder');
      if (savedPastDash) setPastReviewOrder(JSON.parse(savedPastDash));

      const vacationIsOn = localStorage.getItem('vacationMode') === 'true';
      const savedPeriods = normalizeVacationPeriods(JSON.parse(localStorage.getItem('vacationPeriods') || '[]'));
      setVacationMode(vacationIsOn);
      setVacationPeriods(vacationIsOn
        ? startVacation(savedPeriods, getLogicalDateString(resetHourRef.current.hour))
        : savedPeriods);

      const savedEnableReading = localStorage.getItem('enableReadingFeature');
      if (savedEnableReading !== null) setEnableReadingFeature(savedEnableReading === 'true');

      const savedDesignStyle = localStorage.getItem('designStyle');
      if (savedDesignStyle) setDesignStyle(normalizeDesignStyle(savedDesignStyle));

      const savedShare = localStorage.getItem('savedShelfShareId');
      if (savedShare) setSavedShelfShareId(savedShare);

      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user && !isLoading) {
      localStorage.setItem('tasks', JSON.stringify(personalTasks));
      localStorage.setItem('categories', JSON.stringify(categories));
      localStorage.setItem('readingSessions', JSON.stringify(readingSessions));
      localStorage.setItem('books', JSON.stringify(books));
      localStorage.setItem('calorieLogs', JSON.stringify(calorieLogs));
      localStorage.setItem('calorieGoal', calorieGoal);
      localStorage.setItem('theme', theme);
      localStorage.setItem('accentColor', accentColor);
      localStorage.setItem('shoppingListId', shoppingListId || '');
      localStorage.setItem('pinnedNavItems', JSON.stringify(pinnedNavItems));
      localStorage.setItem('dashboardOrder', JSON.stringify(dashboardOrder));
      localStorage.setItem('pastReviewOrder', JSON.stringify(pastReviewOrder));
      localStorage.setItem('resetHour', resetHour.toString());
      localStorage.setItem('vacationMode', vacationMode ? 'true' : 'false');
      localStorage.setItem('vacationPeriods', JSON.stringify(vacationPeriods));
      localStorage.setItem('enableReadingFeature', enableReadingFeature ? 'true' : 'false');
      localStorage.setItem('designStyle', designStyle);
      if (savedShelfShareId) localStorage.setItem('savedShelfShareId', savedShelfShareId);
    }
  }, [personalTasks, categories, readingSessions, books, calorieLogs, calorieGoal, theme, accentColor, shoppingListId, pinnedNavItems, dashboardOrder, pastReviewOrder, resetHour, vacationMode, vacationPeriods, enableReadingFeature, designStyle, savedShelfShareId, user, isLoading]);

  const [userDisplayName, setUserDisplayName] = useState('');

  // What a guest set up on this device; a new account starts with it
  const guestSettingsRef = useRef({});
  useEffect(() => {
    if (user) return;
    guestSettingsRef.current = {
      theme, accentColor, pinnedNavItems, dashboardOrder, pastReviewOrder, calorieGoal,
      vacationMode, vacationPeriods, enableReadingFeature, taskColumns, designStyle,
      readingGoalBooksPerYear, readingGoalMinutesPerDay,
    };
  }, [user, theme, accentColor, pinnedNavItems, dashboardOrder, pastReviewOrder, calorieGoal, vacationMode, vacationPeriods, enableReadingFeature, taskColumns, designStyle, readingGoalBooksPerYear, readingGoalMinutesPerDay]);

  const applyResetHour = useCallback(({ hour, updatedAt }) => {
    const owner = user?.uid || '';
    resetHourRef.current = { hour, updatedAt, owner };
    saveLocalResetHour(resetHourRef.current);
    setResetHour(hour);
    setResetHourVersion(`${owner}:${updatedAt}`);
  }, [user?.uid]);

  // Brings the account and the trainers' copy up to date whenever this device knows a newer choice
  const pushResetHour = useCallback(() => {
    const local = resetHourRef.current;
    if (!user || (local.owner && local.owner !== user.uid)) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    commitFirestoreWrite(pushResetHourIfNewer(db, doc(db, 'users', user.uid), local));
    const syncCode = normalizeSyncCode(nihongoSyncCode);
    if (syncCode) {
      commitFirestoreWrite(pushResetHourIfNewer(db, doc(db, 'dailySyncSettings', syncCode), local, {
        ownerUid: user.uid,
        updatedAt: new Date().toISOString(),
      }));
    }
  }, [user, nihongoSyncCode]);

  const pushResetHourRef = useRef(pushResetHour);
  useEffect(() => {
    pushResetHourRef.current = pushResetHour;
    pushResetHour();
    window.addEventListener('online', pushResetHour);
    return () => window.removeEventListener('online', pushResetHour);
  }, [pushResetHour, resetHourVersion]);

  // Firestore Realtime Listeners
  useEffect(() => {
    if (!user) {
      setUserDisplayName('');
      return;
    }

    setIsLoading(true);
    const snapErr = (label) => (err) => console.warn(`Firestore snapshot warning (${label}):`, err);

    // Offline safety fallback so logged-in startup never hangs on a loading spinner
    const fallbackMs = (typeof navigator !== 'undefined' && navigator.onLine === false) ? 1200 : 4000;
    const loadingFallbackTimer = setTimeout(() => {
      setIsLoading(false);
    }, fallbackMs);

    let publishedProfile = '';
    const userProfileRef = doc(db, 'users', user.uid);
    const unsubscribeUserProfile = onSnapshot(userProfileRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const profile = buildProfile(user, data);
        if (JSON.stringify(profile) !== publishedProfile) {
          publishedProfile = JSON.stringify(profile);
          publishProfile(user.uid, profile);
        }
        if (data.displayName) setUserDisplayName(data.displayName);
        const remote = readResetHour(data);
        const local = resetHourRef.current;
        const isForeign = Boolean(local.owner) && local.owner !== user.uid;
        if (remote) {
          if (isForeign || remote.updatedAt >= local.updatedAt) {
            applyResetHour(remote);
          } else if (!docSnap.metadata.fromCache) {
            pushResetHourRef.current();
          }
        } else if (isForeign && !docSnap.metadata.fromCache) {
          applyResetHour({ hour: DEFAULT_RESET_HOUR, updatedAt: UNCHOSEN_RESET_HOUR_AT });
        }
        if (data.vacationMode !== undefined) setVacationMode(data.vacationMode);
      } else {
        setUserDisplayName('');
      }
    }, snapErr('userProfile'));

    const contactsRef = collection(db, 'users', user.uid, 'contacts');
    const unsubscribeContacts = onSnapshot(contactsRef, (snapshot) => {
      setContacts(snapshot.docs.map(doc => ({ ...doc.data(), uid: doc.id })));
    }, snapErr('contacts'));

    const tasksRef = collection(db, 'users', user.uid, 'tasks');
    const unsubscribeTasks = onSnapshot(tasksRef, (snapshot) => {
      // Older versions copied shared tasks in here as well; those copies never change again
      const fbTasks = snapshot.docs.map(doc => doc.data()).filter(t => !t.isShared);
      setPersonalTasks(fbTasks.map(normalizeTask));
    }, snapErr('tasks'));

    const sharedTasksRef = collection(db, 'shared_tasks');
    const qShared = query(sharedTasksRef, where('members', 'array-contains', user.uid));
    const unsubscribeSharedTasks = onSnapshot(qShared, (snapshot) => {
      const fbSharedTasks = snapshot.docs.map(doc => doc.data());
      setSharedTasks(fbSharedTasks.map(normalizeTask));
    }, snapErr('sharedTasks'));

    const qPendingTasks = query(sharedTasksRef, where('pendingMembers', 'array-contains', user.uid));
    const unsubscribePendingTasks = onSnapshot(qPendingTasks, (snapshot) => {
      setPendingTasks(snapshot.docs.map(doc => doc.data()));
    }, snapErr('pendingTasks'));

    const sharedListsRef = collection(db, 'shared_lists');
    const qMyLists = query(sharedListsRef, where('members', 'array-contains', user.uid));
    const unsubscribeListMembers = onSnapshot(qMyLists, (snapshot) => {
      const uids = snapshot.docs.flatMap(doc => [...(doc.data().members || []), ...(doc.data().pendingMembers || [])]);
      setListMemberKey([...new Set(uids)].sort().join(','));
    }, snapErr('listMembers'));

    const qPendingLists = query(sharedListsRef, where('pendingMembers', 'array-contains', user.uid));
    const unsubscribePendingLists = onSnapshot(qPendingLists, (snapshot) => {
      setPendingLists(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, snapErr('pendingLists'));

    const categoriesRef = collection(db, 'users', user.uid, 'categories');
    const unsubscribeCategories = onSnapshot(categoriesRef, (snapshot) => {
      const fbCategories = snapshot.docs.map(doc => doc.data());
      setCategories(fbCategories);
    }, snapErr('categories'));

    const readingRef = collection(db, 'users', user.uid, 'readingSessions');
    const unsubscribeReading = onSnapshot(readingRef, { includeMetadataChanges: true }, (snapshot) => {
      setReadingSessions(snapshot.docs.map(doc => ({
        ...doc.data(),
        _hasPendingWrites: doc.metadata.hasPendingWrites
      })));
    }, snapErr('readingSessions'));

    const booksRef = collection(db, 'users', user.uid, 'books');
    const unsubscribeBooks = onSnapshot(booksRef, (snapshot) => {
      setBooks(snapshot.docs.map(doc => doc.data()));
    }, snapErr('books'));

    const caloriesRef = collection(db, 'users', user.uid, 'calorieLogs');
    const unsubscribeCalories = onSnapshot(caloriesRef, (snapshot) => {
      setCalorieLogs(snapshot.docs.map(doc => doc.data()));
    }, snapErr('calories'));

    const settingsRef = doc(db, 'users', user.uid, 'settings', 'general');
    const unsubscribeSettings = onSnapshot(settingsRef, (docSnap) => {
      clearTimeout(loadingFallbackTimer);
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.calorieGoal !== undefined) setCalorieGoal(data.calorieGoal);
        if (data.theme) setTheme(data.theme);
        if (data.accentColor) {
          const editorialMigrated = localStorage.getItem('editorial_accent_migrated_v1') === '1';
          if (!editorialMigrated && LEGACY_DEFAULT_ACCENTS.has(String(data.accentColor).toLowerCase())) {
            setAccentColor(EDITORIAL_DEFAULT_ACCENT);
            localStorage.setItem('accentColor', EDITORIAL_DEFAULT_ACCENT);
            localStorage.setItem('editorial_accent_migrated_v1', '1');
            setDoc(settingsRef, { accentColor: EDITORIAL_DEFAULT_ACCENT }, { merge: true }).catch(() => {});
          } else {
            setAccentColor(data.accentColor);
          }
        }
        if (data.shoppingListId !== undefined) setShoppingListId(data.shoppingListId);
        if (data.pinnedNavItems) setPinnedNavItems(data.pinnedNavItems);
        if (data.dashboardOrder) setDashboardOrder(data.dashboardOrder);
        if (data.pastReviewOrder) setPastReviewOrder(data.pastReviewOrder);
        if (data.vacationMode !== undefined) setVacationMode(data.vacationMode);
        const savedPeriods = normalizeVacationPeriods(data.vacationPeriods);
        const periods = data.vacationMode
          ? startVacation(savedPeriods, getLogicalDateString(resetHourRef.current.hour))
          : savedPeriods;
        setVacationPeriods(periods);
        if (data.vacationMode && !hasOpenVacation(savedPeriods) && !docSnap.metadata.fromCache) {
          // Vacation was switched on before the app recorded its days
          commitFirestoreWrite(setDoc(settingsRef, { vacationPeriods: periods }, { merge: true }));
        }
        if (data.enableReadingFeature !== undefined) setEnableReadingFeature(data.enableReadingFeature);
        if (data.taskColumns !== undefined) {
          setTaskColumns(data.taskColumns);
          localStorage.setItem('taskColumns', String(data.taskColumns));
        }
        if (data.designStyle !== undefined) {
          const validStyle = normalizeDesignStyle(data.designStyle);
          setDesignStyle(validStyle);
          localStorage.setItem('designStyle', validStyle);
        }
        if (data.readingGoalBooksPerYear !== undefined) {
          const val = parseInt(data.readingGoalBooksPerYear, 10);
          const clean = val > 0 ? val : null;
          setReadingGoalBooksPerYear(clean);
          localStorage.setItem('readingGoalBooksPerYear', clean ? String(clean) : '');
        }
        if (data.readingGoalMinutesPerDay !== undefined) {
          const val = parseInt(data.readingGoalMinutesPerDay, 10);
          const clean = val > 0 ? val : null;
          setReadingGoalMinutesPerDay(clean);
          localStorage.setItem('readingGoalMinutesPerDay', clean ? String(clean) : '');
        }
        if (data.savedShelfShareId !== undefined) {
          const cleanId = typeof data.savedShelfShareId === 'string' && data.savedShelfShareId.trim()
            ? data.savedShelfShareId.trim()
            : null;
          setSavedShelfShareId(cleanId);
          if (cleanId) localStorage.setItem('savedShelfShareId', cleanId);
        }
        if (data.nihongoSyncCode !== undefined) {
          const cleanCode = normalizeSyncCode(data.nihongoSyncCode || '') || '';
          setNihongoSyncCode(cleanCode);
          try {
            if (cleanCode) localStorage.setItem(NIHONGO_SYNC_CODE_KEY, cleanCode);
            else localStorage.removeItem(NIHONGO_SYNC_CODE_KEY);
          } catch {
            // ignore storage errors
          }
        }
      }
      setIsLoading(false);
    }, (err) => {
      clearTimeout(loadingFallbackTimer);
      snapErr('settings')(err);
      setIsLoading(false);
    });

    const guestSettings = guestSettingsRef.current;
    const migrateLocalData = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const hasMigrated = localStorage.getItem('migrated_' + user.uid);
      if (hasMigrated) return;

      try {
        const guest = readGuestData();
        const cloudCategories = (await getDocs(categoriesRef)).docs.map(d => d.data());

        if (cloudCategories.length === 0) {
          const guestCategories = guest.categories.length > 0 ? guest.categories : [
            { id: '1', name: 'Allgemein', color: '#C4633B' },
            { id: '2', name: 'Gesundheit', color: '#3E6E4F' },
            { id: '3', name: 'Lernen', color: '#B57B20' },
          ];
          await commitInChunks(db, [
            ...buildUserWrites(db, user.uid, { ...guest, categories: guestCategories }),
            [settingsRef, guestSettings, { merge: true }],
          ]);
        } else {
          const count = countGuestEntries(guest);
          if (count === 0) return;
          const accepted = window.confirm(
            `Auf diesem Gerät ${count === 1 ? 'liegt noch 1 Eintrag' : `liegen noch ${count} Einträge`} (Aufgaben, Bücher, Lesezeiten) aus der Zeit ohne Anmeldung. In dein Konto übernehmen?`
          );
          if (!accepted) {
            localStorage.setItem('migrated_' + user.uid, 'true');
            return;
          }
          const merged = mergeCategories(cloudCategories, guest.categories, guest.tasks);
          await commitInChunks(db, buildUserWrites(db, user.uid, {
            ...guest,
            tasks: merged.tasks,
            categories: merged.newCategories,
          }));
        }
        clearGuestData();
      } catch (err) {
        console.error("Migration failed:", err);
      }
    };

    migrateLocalData();

    return () => {
      clearTimeout(loadingFallbackTimer);
      unsubscribeUserProfile();
      unsubscribeContacts();
      unsubscribeListMembers();
      unsubscribeTasks();
      unsubscribeSharedTasks();
      unsubscribePendingTasks();
      unsubscribePendingLists();
      unsubscribeCategories();
      unsubscribeReading();
      unsubscribeBooks();
      unsubscribeCalories();
      unsubscribeSettings();
    };
  }, [user, applyResetHour]);

  const knownUidKey = useMemo(() => {
    if (!user) return '';
    const uids = [
      ...contacts.map(c => c.uid),
      ...listMemberKey.split(','),
      ...sharedTasks.flatMap(t => [...(t.members || []), ...(t.pendingMembers || [])]),
    ];
    return [...new Set(uids)].filter(uid => uid && uid !== user.uid).sort().join(',');
  }, [user, contacts, listMemberKey, sharedTasks]);

  useEffect(() => {
    if (!knownUidKey) return undefined;
    const unsubs = knownUidKey.split(',').map(uid => subscribeProfile(uid, (profile) => {
      setProfilesByUid(prev => ({ ...prev, [uid]: profile }));
    }));
    return () => unsubs.forEach(unsub => unsub());
  }, [knownUidKey]);

  const knownUsers = useMemo(() => (knownUidKey ? knownUidKey.split(',') : []).map(uid => ({
    uid,
    displayName: profilesByUid[uid]?.displayName || contacts.find(c => c.uid === uid)?.email || 'Unbekannter Nutzer',
    resetHour: profilesByUid[uid]?.resetHour,
  })), [knownUidKey, profilesByUid, contacts]);

  const getTodayDateString = (task = null) => {
    let effectiveResetHour = resetHour;
    if (task && task.isShared && task.members && knownUsers.length > 0) {
      let maxHour = resetHour;
      task.members.forEach(memberId => {
        const memberUser = knownUsers.find(u => u.uid === memberId);
        if (memberUser && memberUser.resetHour !== undefined) {
          if (memberUser.resetHour > maxHour) {
            maxHour = memberUser.resetHour;
          }
        }
      });
      effectiveResetHour = maxHour;
    }
    return getLogicalDateString(effectiveResetHour);
  };

  // Changes when a new day begins for this user or for someone they share tasks with
  const resetHoursKey = [...new Set([resetHour, ...knownUsers.map(u => u.resetHour ?? resetHour)])].join(',');
  const [dayKey, setDayKey] = useState('');
  useEffect(() => {
    const updateDayKey = () => setDayKey(resetHoursKey.split(',').map(hour => getLogicalDateString(hour)).join(','));
    updateDayKey();
    const intervalId = setInterval(updateDayKey, 30000);
    document.addEventListener('visibilitychange', updateDayKey);
    window.addEventListener('focus', updateDayKey);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', updateDayKey);
      window.removeEventListener('focus', updateDayKey);
    };
  }, [resetHoursKey]);

  // Auto-reset subtasks for a new day
  useEffect(() => {
    if (tasks.length === 0 || isLoading || vacationMode) return;
    let hasChanges = false;
    const updatedTasks = tasks.map(task => {
      const today = getTodayDateString(task);
      if (task.type !== 'general' && task.subTasks && task.subTasks.length > 0) {
        const lastDay = task.lastResetDate || format(subDays(parseISO(today), 1), 'yyyy-MM-dd');
        if (isSamePeriod(task, lastDay, today)) {
          // Checks carry over to the next day of the same period.
          if (task.lastResetDate !== today) {
            hasChanges = true;
            return { ...task, lastResetDate: today };
          }
        } else if (!isTaskDoneOnDate(task, today) && task.lastResetDate !== today) {
          const needsReset = task.subTasks.some(st => st.completed);
          if (needsReset) {
            hasChanges = true;
            const prevDate = lastDay;
            let nextPartials = task.partialCompletions && typeof task.partialCompletions === 'object'
              ? { ...task.partialCompletions }
              : {};
            let nextSubTaskCompletions = task.subTaskCompletions || {};
            if (
              prevDate &&
              prevDate !== today &&
              !isTaskDoneOnDate(task, prevDate) &&
              !(getPeriodDates(task, prevDate) || [prevDate]).some(date => nextSubTaskCompletions[date])
            ) {
              nextSubTaskCompletions = withUpdatedSubTaskCompletions(nextSubTaskCompletions, prevDate, task.subTasks);
            }
            if (
              prevDate &&
              prevDate !== today &&
              !isTaskDoneOnDate(task, prevDate) &&
              !(getPeriodDates(task, prevDate) || [prevDate]).some(date => task.partialCompletions?.[date] != null)
            ) {
              const prevRatio = computeSubTaskRatio(task.subTasks);
              nextPartials = withUpdatedPartialCompletion(nextPartials, prevDate, prevRatio);
            }
            return {
              ...task,
              subTasks: task.subTasks.map(st => ({ ...st, completed: false })),
              lastResetDate: today,
              partialCompletions: nextPartials,
              subTaskCompletions: nextSubTaskCompletions,
            };
          } else if (task.lastResetDate !== today) {
            hasChanges = true;
            return { ...task, lastResetDate: today };
          }
        }
      }
      return task;
    });

    if (hasChanges) {
      if (!user) {
        setPersonalTasks(updatedTasks.filter(t => !t.isShared));
      } else {
        const batch = writeBatch(db);
        updatedTasks.forEach(t => {
          const original = tasks.find(orig => orig.id === t.id);
          if (
            original && (
              original.lastResetDate !== t.lastResetDate ||
              JSON.stringify(original.subTasks) !== JSON.stringify(t.subTasks) ||
              JSON.stringify(original.partialCompletions || {}) !== JSON.stringify(t.partialCompletions || {}) ||
              JSON.stringify(original.subTaskCompletions || {}) !== JSON.stringify(t.subTaskCompletions || {})
            )
          ) {
            const ref = t.isShared 
              ? doc(db, 'shared_tasks', t.id) 
              : doc(db, 'users', user.uid, 'tasks', t.id);
            batch.update(ref, {
              subTasks: t.subTasks,
              lastResetDate: t.lastResetDate,
              partialCompletions: t.partialCompletions || {},
              subTaskCompletions: t.subTaskCompletions || {},
            });
          }
        });
        batch.commit().catch(err => console.error("Auto-reset error:", err));
      }
    }
  }, [tasks, isLoading, user, vacationMode, dayKey]);

  const saveTaskToFirestore = (taskData) => {
    if (!user) return;
    if (taskData.isShared) {
      commitFirestoreWrite(setDoc(doc(db, 'shared_tasks', taskData.id), taskData));
    } else {
      commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'tasks', taskData.id), taskData));
    }
  };

  const deleteTaskFromFirestore = (task) => {
    if (!user) return;
    if (task.isShared) {
      // The receipt allows undoing the deletion with all members and lets the server notify them
      commitFirestoreWrite(setDoc(doc(db, 'shared_task_receipts', task.id), {
        members: task.members || [],
        title: String(task.title || '').slice(0, 200),
        createdAt: serverTimestamp(),
      }));
      commitFirestoreWrite(deleteDoc(doc(db, 'shared_tasks', task.id)));
    } else {
      commitFirestoreWrite(deleteDoc(doc(db, 'users', user.uid, 'tasks', task.id)));
    }
  };

  const addTask = async (taskData) => {
    const normalizedSubTasks = Array.isArray(taskData.subTasks)
      ? taskData.subTasks.map((st) => ({
          ...st,
          dueTime: normalizeDueTime(st?.dueTime),
        }))
      : [];
    const newTask = {
      id: uuidv4(),
      title: taskData.title,
      categoryId: taskData.categoryId || '1',
      type: taskData.type || 'general',
      targetCount: taskData.targetCount || 1,
      specificDays: taskData.specificDays || [],
      hasTimer: false,
      dueTime: normalizeDueTime(taskData.dueTime),
      reminderOffsets: normalizeReminderOffsets(taskData.reminderOffsets),
      alarmMode: Boolean(taskData.alarmMode),
      autoSyncSource: normalizeSyncSource(taskData.autoSyncSource),
      autoSyncTargetMinutes: normalizeAutoSyncTargetMinutes(taskData.autoSyncTargetMinutes),
      subTasks: normalizedSubTasks,
      completedDates: [],
      partialCompletions: {},
      subTaskCompletions: {},
      timerLogs: [],
      averageSpeed: null,
      isPaused: taskData.isPaused || false,
      createdAt: new Date().toISOString(),
      dueTimeSetAt: new Date().toISOString(),
      order: Date.now(),
      isShared: taskData.isShared || false,
      members: taskData.members || [],
      pendingMembers: taskData.pendingMembers || []
    };

    if (newTask.isShared) {
      setSharedTasks(prev => (prev.some(t => t.id === newTask.id) ? prev : [...prev, newTask]));
    } else {
      setPersonalTasks(prev => (prev.some(t => t.id === newTask.id) ? prev : [...prev, newTask]));
    }
    saveTaskToFirestore(newTask);
  };

  const updateTask = async (id, updates) => {
    const currentTasks = tasksRef.current;
    const task = currentTasks.find(t => t.id === id);
    if (!task) return;
    const normalizedUpdates = { ...updates };
    if ('dueTime' in normalizedUpdates) {
      normalizedUpdates.dueTime = normalizeDueTime(normalizedUpdates.dueTime);
      if (normalizedUpdates.dueTime !== normalizeDueTime(task.dueTime)) {
        normalizedUpdates.dueTimeSetAt = new Date().toISOString();
      }
    }
    if ('reminderOffsets' in normalizedUpdates) {
      normalizedUpdates.reminderOffsets = normalizeReminderOffsets(normalizedUpdates.reminderOffsets);
    }
    if ('alarmMode' in normalizedUpdates) {
      normalizedUpdates.alarmMode = Boolean(normalizedUpdates.alarmMode);
    }
    if ('autoSyncSource' in normalizedUpdates) {
      normalizedUpdates.autoSyncSource = normalizeSyncSource(normalizedUpdates.autoSyncSource);
    }
    if ('autoSyncTargetMinutes' in normalizedUpdates) {
      normalizedUpdates.autoSyncTargetMinutes = normalizeAutoSyncTargetMinutes(normalizedUpdates.autoSyncTargetMinutes);
    }
    if (Array.isArray(normalizedUpdates.subTasks)) {
      normalizedUpdates.subTasks = normalizedUpdates.subTasks.map((st) => ({
        ...st,
        dueTime: normalizeDueTime(st?.dueTime),
      }));
      if ((normalizedUpdates.type || task.type) !== 'general') {
        const today = getTodayDateString(task);
        if (!isTaskDoneOnDate(task, today)) {
          normalizedUpdates.partialCompletions = withUpdatedPartialCompletion(
            withoutOtherPeriodDays(task.partialCompletions, task, today),
            today,
            computeSubTaskRatio(normalizedUpdates.subTasks)
          );
          normalizedUpdates.subTaskCompletions = withUpdatedSubTaskCompletions(
            withoutOtherPeriodDays(task.subTaskCompletions, task, today),
            today,
            normalizedUpdates.subTasks
          );
        }
      }
    }
    const updatedTask = { ...task, ...normalizedUpdates };
    if (task.isShared !== updatedTask.isShared) {
      if (updatedTask.isShared) {
        setPersonalTasks(prev => prev.filter(t => t.id !== id));
        setSharedTasks(prev => (prev.some(t => t.id === id) ? prev.map(t => t.id === id ? updatedTask : t) : [...prev, updatedTask]));
      } else {
        setSharedTasks(prev => prev.filter(t => t.id !== id));
        setPersonalTasks(prev => (prev.some(t => t.id === id) ? prev.map(t => t.id === id ? updatedTask : t) : [...prev, updatedTask]));
      }
      deleteTaskFromFirestore(task);
    } else if (updatedTask.isShared) {
      setSharedTasks(prev => prev.map(t => t.id === id ? updatedTask : t));
    } else {
      setPersonalTasks(prev => prev.map(t => t.id === id ? updatedTask : t));
    }

    saveTaskToFirestore(updatedTask);
  };

  const reorderTasks = async (activeId, overId) => {
    const sortedTasks = [...tasks].sort((a, b) => (a.order || 0) - (b.order || 0));
    const activeIndex = sortedTasks.findIndex(t => t.id === activeId);
    const targetIndex = sortedTasks.findIndex(t => t.id === overId);
    if (activeIndex === -1 || targetIndex === -1) return;
    const newSorted = [...sortedTasks];
    const [moved] = newSorted.splice(activeIndex, 1);
    newSorted.splice(targetIndex, 0, moved);
    const updatedTasks = newSorted.map((t, idx) => ({ ...t, order: idx * 1000 }));
    
    if (!user) {
      setPersonalTasks(current => current.map(t => {
        const update = updatedTasks.find(ut => ut.id === t.id);
        return update ? { ...t, order: update.order } : t;
      }));
    }
    
    if (user) {
      const batch = writeBatch(db);
      updatedTasks.forEach(t => {
        const ref = t.isShared 
          ? doc(db, 'shared_tasks', t.id) 
          : doc(db, 'users', user.uid, 'tasks', t.id);
        batch.update(ref, { order: t.order });
      });
      commitFirestoreWrite(batch.commit());
    }
  };

  const resetTaskStatistics = async () => {
    try {
      if (!user) {
        const updatedTasks = personalTasks.map(t => ({ 
          ...t, 
          completedDates: [], 
          completedByMap: {}, 
          partialCompletions: {},
          subTaskCompletions: {},
          timerLogs: [], 
          createdAt: new Date().toISOString(),
          subTasks: (t.subTasks || []).map(st => ({ ...st, completed: false, completedBy: null })) 
        }));
        setPersonalTasks(updatedTasks);
        alert('Statistiken erfolgreich zurückgesetzt!');
      } else {
        const batch = writeBatch(db);
        tasks.forEach(t => {
          const ref = t.isShared 
            ? doc(db, 'shared_tasks', t.id) 
            : doc(db, 'users', user.uid, 'tasks', t.id);
          batch.set(ref, { 
            completedDates: [], 
            completedByMap: {}, 
            partialCompletions: {},
            subTaskCompletions: {},
            timerLogs: [], 
            createdAt: new Date().toISOString(),
            subTasks: (t.subTasks || []).map(st => ({ ...st, completed: false, completedBy: null })) 
          }, { merge: true });
        });
        commitFirestoreWrite(batch.commit());
        alert('Statistiken erfolgreich zurückgesetzt!');
      }
    } catch (error) {
      console.error("Fehler beim Zurücksetzen der Statistiken:", error);
      alert('Fehler beim Zurücksetzen: ' + error.message);
    }
  };

  const deleteTask = async (taskId) => {
    const task = tasksRef.current.find(t => t.id === taskId);
    if (!task) return;

    if (task.isShared) {
      setSharedTasks(prev => prev.filter(t => t.id !== taskId));
    } else {
      setPersonalTasks(prev => prev.filter(t => t.id !== taskId));
    }
    deleteTaskFromFirestore(task);
  };

  const toggleSubTask = async (taskId, subTaskId) => {
    const currentTasks = tasksRef.current;
    const task = currentTasks.find(t => t.id === taskId);
    if (!task) return;
    const today = getTodayDateString(task);
    const myName = userDisplayName || user?.email || 'Unbekannt';
    const updatedSubTasks = task.subTasks.map(st =>
      st.id === subTaskId
        ? { ...st, completed: !st.completed, completedBy: !st.completed ? myName : null }
        : st
    );
    const allCompleted = updatedSubTasks.every(st => st.completed);
    let updatedCompletedDates = [...(task.completedDates || [])];
    let newCompletedByMap = { ...(task.completedByMap || {}) };
    let updatedPartialCompletions = task.partialCompletions;
    let updatedSubTaskCompletions = task.subTaskCompletions;

    if (task.type === 'general') {
      if (allCompleted) { deleteTask(taskId); return; }
    } else {
      const isMainCompletedToday = isTaskDoneOnDate(task, today);
      if (allCompleted && !isMainCompletedToday) {
        updatedCompletedDates.push(today);
        newCompletedByMap[today] = myName;
      }
      else if (!allCompleted && isMainCompletedToday) {
        // The completion may sit on an earlier day of the same period.
        (getPeriodDates(task, today) || [today]).forEach((date) => {
          updatedCompletedDates = updatedCompletedDates.filter(d => d !== date);
          delete newCompletedByMap[date];
        });
      }
      updatedPartialCompletions = withUpdatedPartialCompletion(
        withoutOtherPeriodDays(task.partialCompletions, task, today),
        today,
        allCompleted ? 1 : computeSubTaskRatio(updatedSubTasks)
      );
      updatedSubTaskCompletions = withUpdatedSubTaskCompletions(
        withoutOtherPeriodDays(task.subTaskCompletions, task, today), today, updatedSubTasks);
    }
    const updatedTask = {
      ...task,
      subTasks: updatedSubTasks,
      completedDates: updatedCompletedDates,
      completedByMap: newCompletedByMap,
      partialCompletions: updatedPartialCompletions || {},
      subTaskCompletions: updatedSubTaskCompletions || {},
    };
    if (task.isShared) {
      setSharedTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
    } else {
      setPersonalTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
    }
    saveTaskToFirestore(updatedTask);
  };

  // Keep a ref of tasks to prevent stale closures in async functions like onUndo
  const tasksRef = useRef(tasks);
  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  const [snackbarInfo, setSnackbarInfo] = useState({ open: false, message: '', onUndo: null });

  const showSnackbar = useCallback((message, onUndo = null) => {
    setSnackbarInfo({ open: true, message, onUndo });
  }, []);
  const closeSnackbar = useCallback(() => {
    setSnackbarInfo(prev => ({ ...prev, open: false }));
  }, []);

  const audioCtxRef = useRef(null);

  useEffect(() => {
    const clearConfettiAndSuspendAudio = () => {
      resetSafeConfetti();
      if (typeof document !== 'undefined' && document.hidden) {
        const ctx = audioCtxRef.current;
        if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
          ctx.suspend().catch(() => {});
        }
      }
    };
    const handleVisibility = () => {
      // Clear both when entering background AND when returning to foreground
      clearConfettiAndSuspendAudio();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('pause', clearConfettiAndSuspendAudio);
    document.addEventListener('resume', clearConfettiAndSuspendAudio);
    window.addEventListener('pagehide', clearConfettiAndSuspendAudio);
    window.addEventListener('pageshow', clearConfettiAndSuspendAudio);
    window.addEventListener('blur', clearConfettiAndSuspendAudio);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('pause', clearConfettiAndSuspendAudio);
      document.removeEventListener('resume', clearConfettiAndSuspendAudio);
      window.removeEventListener('pagehide', clearConfettiAndSuspendAudio);
      window.removeEventListener('pageshow', clearConfettiAndSuspendAudio);
      window.removeEventListener('blur', clearConfettiAndSuspendAudio);
      resetSafeConfetti();
      const ctx = audioCtxRef.current;
      if (ctx && ctx.state !== 'closed' && typeof ctx.close === 'function') {
        ctx.close().catch(() => {});
      }
      audioCtxRef.current = null;
    };
  }, []);

  const playDing = () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        // Fallback vibration here just in case
        navigator.vibrate([60, 40, 60]);
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      let ctx = audioCtxRef.current;
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioCtx();
        audioCtxRef.current = ctx;
      }

      const scheduleChime = () => {
        if (!ctx || ctx.state === 'closed') return;
        const playTone = (freq, startTime, duration, vol, type = 'sine') => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.type = type;
          osc.frequency.setValueAtTime(freq, startTime);
          gain.gain.setValueAtTime(0, startTime);
          gain.gain.linearRampToValueAtTime(vol, startTime + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
          osc.onended = () => {
            try {
              osc.disconnect();
              gain.disconnect();
            } catch {
              // ignore disconnect errors
            }
          };
          osc.start(startTime);
          osc.stop(startTime + duration);
        };

        const now = ctx.currentTime;
        // Duolingo-style warm satisfying chime (G4 -> C5 with some triangle texture for a "marimba" feel)
        playTone(392.00, now, 0.12, 1.5, 'sine');
        playTone(392.00, now, 0.12, 0.6, 'triangle');

        playTone(523.25, now + 0.1, 0.5, 1.5, 'sine');
        playTone(523.25, now + 0.1, 0.5, 0.6, 'triangle');
      };

      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        ctx.resume().then(scheduleChime).catch(() => {});
      } else {
        scheduleChime();
      }
    } catch (e) {
      console.warn('Audio/Vibration feedback failed', e);
    }
  };

  const toggleTaskCompletion = async (taskId, date = null, options = {}) => {
    const silent = Boolean(options && options.silent);
    // Use tasksRef to always get the latest state
    const currentTasks = tasksRef.current;
    const task = currentTasks.find(t => t.id === taskId);
    if (!task) return;
    const today = getTodayDateString(task);
    const effectiveDate = date || today;

    if (effectiveDate === today && !options?.ignoreSubTasks && !isTaskDoneOnDate(task, today) && hasOpenSubTasks(task)) {
      showSnackbar(`Bei „${task.title}“ sind noch Unterpunkte offen.`);
      return;
    }

    if (task.type === 'general') {
      if (!silent) playDing();
      deleteTask(taskId);
      showSnackbar('Aufgabe erledigt!', () => {
        if (task.isShared) {
          setSharedTasks(prev => (prev.some(t => t.id === task.id) ? prev : [...prev, task]));
        } else {
          setPersonalTasks(prev => (prev.some(t => t.id === task.id) ? prev : [...prev, task]));
        }
        saveTaskToFirestore(task);
      });
      if (!silent) fireSafeConfetti();
      if (task.isShared && task.members && user && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        if (task.members.some(m => m !== user.uid)) {
          requestPush(user, '/api/notify', { taskId: task.id });
        }
      }
      return;
    }

    const myName = userDisplayName || user?.email || 'Unbekannt';
    const isCompletedOnDate = isTaskDoneOnDate(task, effectiveDate);
    const affectedDates = getPeriodDates(task, effectiveDate) || [effectiveDate];
    const newCompletedDates = isCompletedOnDate ? (task.completedDates || []).filter(d => !affectedDates.includes(d)) : [...(task.completedDates || []), effectiveDate];

    const newCompletedByMap = { ...(task.completedByMap || {}) };
    if (!isCompletedOnDate) {
      if (!silent) playDing();
      newCompletedByMap[effectiveDate] = myName;
    } else {
      affectedDates.forEach((date) => delete newCompletedByMap[date]);
    }

    const newPartialCompletions = !isCompletedOnDate
      ? withUpdatedPartialCompletion(task.partialCompletions, effectiveDate, 1)
      : (effectiveDate === getTodayDateString(task) && Array.isArray(task.subTasks) && task.subTasks.length > 0
          ? withUpdatedPartialCompletion(task.partialCompletions, effectiveDate, computeSubTaskRatio(task.subTasks))
          : (task.partialCompletions && typeof task.partialCompletions === 'object' ? { ...task.partialCompletions } : {}));

    const updatedTask = {
      ...task,
      completedDates: newCompletedDates,
      completedByMap: newCompletedByMap,
      partialCompletions: newPartialCompletions,
    };

    if (task.isShared) {
      setSharedTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
    } else {
      setPersonalTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
    }
    saveTaskToFirestore(updatedTask);

    if (!isCompletedOnDate) {
      // Create a fresh reference for the undo action
      const undoAction = () => {
        const latestTasks = tasksRef.current;
        const currentTaskState = latestTasks.find(t => t.id === taskId);
        if (currentTaskState) {
          const undoDates = (currentTaskState.completedDates || []).filter(d => d !== effectiveDate);
          const undoMap = { ...(currentTaskState.completedByMap || {}) };
          delete undoMap[effectiveDate];
          const undoPartials = (effectiveDate === getTodayDateString(currentTaskState) && Array.isArray(currentTaskState.subTasks) && currentTaskState.subTasks.length > 0)
            ? withUpdatedPartialCompletion(currentTaskState.partialCompletions, effectiveDate, computeSubTaskRatio(currentTaskState.subTasks))
            : (currentTaskState.partialCompletions && typeof currentTaskState.partialCompletions === 'object' ? { ...currentTaskState.partialCompletions } : {});
          const revertedTask = {
            ...currentTaskState,
            completedDates: undoDates,
            completedByMap: undoMap,
            partialCompletions: undoPartials,
          };
          if (currentTaskState.isShared) {
            setSharedTasks(prev => prev.map(t => t.id === taskId ? revertedTask : t));
          } else {
            setPersonalTasks(prev => prev.map(t => t.id === taskId ? revertedTask : t));
          }
          saveTaskToFirestore(revertedTask);
        }
      };
      showSnackbar('Aufgabe erledigt!', undoAction);
      if (!silent) fireSafeConfetti();

      if (task.isShared && task.members && user && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        if (task.members.some(m => m !== user.uid)) {
          requestPush(user, '/api/notify', { taskId: task.id });
        }
      }
    }
  };

  const addCategory = async (name, color) => {
    const newCat = { id: uuidv4(), name, color, order: categories.length * 1000 };
    if (!user) setCategories(prev => [...prev, newCat]);
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'categories', newCat.id), newCat));
  };

  const updateCategory = async (id, name, color) => {
    const cat = categories.find(c => c.id === id);
    if (!cat) return;
    const updated = { ...cat, name, color };
    if (!user) setCategories(prev => prev.map(c => c.id === id ? updated : c));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'categories', id), updated));
  };

  const reorderCategories = async (activeId, overId) => {
    const sortedCats = [...categories].sort((a, b) => (a.order || 0) - (b.order || 0));
    const activeIndex = sortedCats.findIndex(c => c.id === activeId);
    const targetIndex = sortedCats.findIndex(c => c.id === overId);
    if (activeIndex === -1 || targetIndex === -1) return;
    const newSorted = [...sortedCats];
    const [moved] = newSorted.splice(activeIndex, 1);
    newSorted.splice(targetIndex, 0, moved);
    const updatedCats = newSorted.map((c, idx) => ({ ...c, order: idx * 1000 }));
    setCategories(current => current.map(c => {
      const update = updatedCats.find(uc => uc.id === c.id);
      return update ? { ...c, order: update.order } : c;
    }));
    if (user) {
      const batch = writeBatch(db);
      updatedCats.forEach(c => batch.set(doc(db, 'users', user.uid, 'categories', c.id), c, { merge: true }));
      commitFirestoreWrite(batch.commit());
    }
  };

  // Where the tasks of a deleted category go
  const getFallbackCategory = (deletedId) => {
    const others = categories
      .filter(c => c.id !== deletedId)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    return others.find(c => c.name === 'Allgemein') || others[0] || null;
  };

  const deleteCategory = async (id) => {
    const fallbackCategory = getFallbackCategory(id);
    if (!fallbackCategory) return;
    const tasksToUpdate = tasks.filter(t => t.categoryId === id);
    tasksToUpdate.forEach(t => updateTask(t.id, { categoryId: fallbackCategory.id }));
    if (!user) setCategories(prev => prev.filter(c => c.id !== id));
    if (user) commitFirestoreWrite(deleteDoc(doc(db, 'users', user.uid, 'categories', id)));
  };

  const [pendingCompletionModal, setPendingCompletionModal] = useState(null);

  const triggerBookCompletionModal = useCallback((bookId, langCode = null, justSavedSession = null) => {
    if (!bookId) return;
    setPendingCompletionModal({
      bookId,
      langCode: langCode || null,
      justSavedSession: justSavedSession || null,
      openedAt: Date.now(),
    });
  }, []);

  const dismissBookCompletionModal = useCallback(() => {
    setPendingCompletionModal(null);
  }, []);

  const checkAutoCompleteBookAfterSession = (targetBook, sessionsList, targetLang = null, justSavedSession = null) => {
    if (!targetBook) return null;
    const langs = normalizeLanguages(targetBook);
    const code = langs.length > 0
      ? (targetLang && langs.includes(targetLang) ? targetLang : langs[0])
      : null;
    const ed = code ? ((targetBook.languageEditions || {})[code] || {}) : null;
    const total = Number(ed?.totalPages || targetBook.totalPages) || 0;
    const alreadyDone = code
      ? (ed?.completed !== undefined ? !!ed.completed : (langs[0] === code && !!targetBook.completed))
      : !!targetBook.completed;

    if (total <= 0 || alreadyDone) return null;

    const relevantSessions = sessionsList
      .filter((s) => s.bookId === targetBook.id)
      .filter((s) => !(langs.length >= 2 && code) || (s.language ? s.language.toLowerCase() === code : langs[0] === code));

    const maxEnded = Math.max(0, ...relevantSessions.map(s => s.endedOnPage || 0));
    const totalAmount = relevantSessions.reduce((acc, s) => acc + (s.amount || 0), 0);
    const pagesRead = maxEnded > 0 ? maxEnded : totalAmount;
    const lastEnd = justSavedSession?.endedOnPage || 0;
    const lastAmt = justSavedSession?.amount || 0;

    if ((lastEnd > 0 || lastAmt > 0) && pagesRead >= total) {
      if (code) {
        updateBookEdition(targetBook.id, code, { completed: true, planned: false });
      } else {
        updateBook(
          targetBook.id,
          targetBook.name,
          targetBook.author,
          targetBook.series,
          true,
          targetBook.wordsPerPage,
          targetBook.seriesNumber,
          targetBook.universe,
          targetBook.totalPages,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          false
        );
      }
      triggerBookCompletionModal(targetBook.id, code || null, justSavedSession);
      return { autoCompleted: true, bookId: targetBook.id, langCode: code || null };
    }
    return null;
  };

  const saveReadingSession = async (timeSpent, amount, endedOnPage = null, bookId = null, overrideDate = null, overrideCreatedAt = null, language = null) => {
    const date = overrideDate || getTodayDateString();
    const normalizedLang = language ? String(language).trim().toLowerCase() : null;
    const newSession = { 
      id: uuidv4(), 
      date, 
      timeSpent, 
      amount: parseFloat(amount) || 0,
      endedOnPage: endedOnPage ? parseInt(endedOnPage, 10) : null,
      bookId: bookId || null,
      language: normalizedLang || null,
      createdAt: overrideCreatedAt || new Date().toISOString()
    };
    if (!user) setReadingSessions(prev => [...prev, newSession]);
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'readingSessions', newSession.id), newSession));

    // Buch automatisch auf „Gelesen“ setzen + Bewertungs-Popup öffnen, wenn die letzte Seite erreicht wurde
    const sessionBook = bookId ? books.find(b => b.id === bookId) : null;
    const autoResult = checkAutoCompleteBookAfterSession(
      sessionBook,
      [...readingSessions, newSession],
      normalizedLang,
      newSession
    );
    return autoResult || { autoCompleted: false, bookId: bookId || null, langCode: normalizedLang || null };
  };

  const deleteReadingSession = async (id) => {
    if (!user) setReadingSessions(prev => prev.filter(s => s.id !== id));
    if (user) commitFirestoreWrite(deleteDoc(doc(db, 'users', user.uid, 'readingSessions', id)));
  };

  const updateReadingSession = async (id, timeSpent, amount, endedOnPage = null, bookId = null, overrideDate = null, language = undefined) => {
    const session = readingSessions.find(s => s.id === id);
    if (!session) return;
    const resolvedLanguage = language !== undefined
      ? (language ? String(language).trim().toLowerCase() : null)
      : (session.language || null);
    const updatedSession = { 
      ...session, 
      timeSpent, 
      amount: parseFloat(amount) || 0,
      endedOnPage: endedOnPage ? parseInt(endedOnPage, 10) : null,
      bookId: bookId || null,
      language: resolvedLanguage
    };
    if (overrideDate) updatedSession.date = overrideDate;

    if (!user) setReadingSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'readingSessions', id), updatedSession));

    if (updatedSession.bookId) {
      const targetBook = books.find(b => b.id === updatedSession.bookId);
      checkAutoCompleteBookAfterSession(
        targetBook,
        readingSessions.map(s => (s.id === id ? updatedSession : s)),
        resolvedLanguage,
        updatedSession
      );
    }
  };

  const assignBookToUnassignedSessions = async (bookId) => {
    const sessionsToUpdate = readingSessions.filter(s => !s.bookId || !books.some(b => b.id === s.bookId));
    if (sessionsToUpdate.length === 0) return;

    if (!user) {
      setReadingSessions(prev => prev.map(s => {
        if (!s.bookId || !books.some(b => b.id === s.bookId)) return { ...s, bookId };
        return s;
      }));
    } else {
      const batch = writeBatch(db);
      sessionsToUpdate.forEach(s => {
        const ref = doc(db, 'users', user.uid, 'readingSessions', s.id);
        batch.update(ref, { bookId });
      });
      commitFirestoreWrite(batch.commit());
    }
  };

  const addBook = async (name, author, series, wordsPerPage, seriesNumber, universe, totalPages, coverUrl = null, rating = null, notes = '', languages = [], languageEditions = undefined, categories = [], tags = [], planned = false, completed = false, ownership = {}) => {
    const parsedRating = rating !== null && rating !== '' && rating !== undefined ? parseInt(rating, 10) : null;
    const cleanRating = parsedRating && parsedRating >= 1 && parsedRating <= 10 ? parsedRating : null;
    const cleanNotes = (notes || '').trim();
    const cleanPages = totalPages ? parseInt(totalPages, 10) : null;
    const isPlanned = !!planned;
    const isCompleted = !!completed;
    const normalizedLangs = normalizeLanguages(languages);
    const normalizedEditions = normalizeLanguageEditions(
      normalizedLangs,
      languageEditions || {},
      coverUrl || null,
      isCompleted,
      cleanRating,
      cleanNotes,
      cleanPages,
      isPlanned
    );
    const resolvedCompleted = normalizedLangs.length > 0
      ? computeBookCompletedFromEditions(normalizedLangs, normalizedEditions, isCompleted)
      : isCompleted;
    const resolvedPlanned = resolvedCompleted
      ? false
      : (normalizedLangs.length > 0
        ? normalizedLangs.filter((c) => !normalizedEditions[c]?.completed).every((c) => !!normalizedEditions[c]?.planned)
        : isPlanned);
    const primaryCover = coverUrl || (normalizedLangs.length > 0 ? normalizedEditions[normalizedLangs[0]]?.coverUrl || null : null);
    const normalizedCats = normalizeCategories(categories);
    const normalizedTags = normalizeTags(tags);
    const ownedPhysical = Boolean(ownership?.ownedPhysical);
    const physicalFormat = ownedPhysical ? String(ownership?.physicalFormat || '').trim() : '';
    const cleanDescription = String(ownership?.description || '').trim().slice(0, 1600);
    const newBook = {
      id: uuidv4(),
      name,
      author: author || '',
      series: series || '',
      completed: resolvedCompleted,
      planned: resolvedPlanned,
      wordsPerPage: wordsPerPage ? parseInt(wordsPerPage, 10) : null,
      seriesNumber: seriesNumber ? parseInt(seriesNumber, 10) : null,
      universe: universe || '',
      totalPages: cleanPages,
      coverUrl: primaryCover,
      rating: cleanRating,
      notes: cleanNotes,
      description: cleanDescription,
      descriptionAutoFetched: Boolean(cleanDescription),
      languages: normalizedLangs,
      languageEditions: normalizedEditions,
      categories: normalizedCats,
      categoriesAutoFetched: normalizedCats.length > 0,
      tags: normalizedTags,
      tagsAutoFetched: normalizedTags.length > 0,
      frontLanguage: null,
      ownedPhysical,
      physicalFormat,
      lentTo: '',
      lentAt: null,
      lentNote: '',
      loanHistory: [],
      createdAt: new Date().toISOString()
    };
    if (!user) setBooks(prev => [...prev, newBook]);
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', newBook.id), newBook));
  };

  const updateBook = async (id, name, author, series, completed, wordsPerPage, seriesNumber, universe, totalPages, coverUrl = undefined, rating = undefined, notes = undefined, languages = undefined, languageEditions = undefined, categories = undefined, tags = undefined, planned = undefined, ownership = undefined) => {
    const book = books.find(b => b.id === id);
    if (!book) return;
    const resolvedRating = rating !== undefined
      ? (rating !== null && rating !== '' ? parseInt(rating, 10) : null)
      : (book.rating || null);
    const cleanRating = resolvedRating && resolvedRating >= 1 && resolvedRating <= 10 ? resolvedRating : null;
    const cleanNotes = notes !== undefined ? (notes || '').trim() : (book.notes || '');
    const resolvedPages = totalPages !== undefined ? (totalPages ? parseInt(totalPages, 10) : null) : book.totalPages;
    const resolvedLangs = languages !== undefined ? normalizeLanguages(languages) : normalizeLanguages(book);
    const resolvedCover = coverUrl !== undefined ? (coverUrl || null) : (book.coverUrl || null);
    const resolvedCategories = categories !== undefined ? normalizeCategories(categories) : normalizeCategories(book);
    const resolvedTags = tags !== undefined ? normalizeTags(tags) : normalizeTags(book);
    const fallbackPlanned = planned !== undefined ? !!planned : !!book.planned;

    let rawEditions = languageEditions !== undefined
      ? languageEditions
      : (book.languageEditions || {});

    // When toggling overall `completed` directly (without explicit languageEditions), apply to editions
    if (completed !== undefined && languageEditions === undefined && resolvedLangs.length > 0) {
      const base = normalizeLanguageEditions(
        resolvedLangs,
        rawEditions,
        resolvedCover,
        !!book.completed,
        cleanRating,
        cleanNotes,
        resolvedPages,
        !!book.planned
      );
      const next = {};
      resolvedLangs.forEach((code) => {
        next[code] = { ...base[code], completed: !!completed, planned: completed ? false : base[code].planned };
      });
      rawEditions = next;
    }

    const normalizedEditions = normalizeLanguageEditions(
      resolvedLangs,
      rawEditions,
      resolvedCover,
      completed !== undefined ? !!completed : !!book.completed,
      cleanRating,
      cleanNotes,
      resolvedPages,
      fallbackPlanned
    );

    const resolvedCompleted = resolvedLangs.length > 0
      ? computeBookCompletedFromEditions(resolvedLangs, normalizedEditions, completed !== undefined ? !!completed : !!book.completed)
      : (completed !== undefined ? !!completed : !!book.completed);

    const resolvedPlanned = resolvedCompleted
      ? false
      : (resolvedLangs.length > 0
        ? resolvedLangs.filter((c) => !normalizedEditions[c]?.completed).every((c) => !!normalizedEditions[c]?.planned)
        : fallbackPlanned);

    const syncedCover = resolvedCover || (resolvedLangs.length > 0 ? normalizedEditions[resolvedLangs[0]]?.coverUrl || null : null);
    const syncedFrontLang = book.frontLanguage && resolvedLangs.includes(book.frontLanguage) ? book.frontLanguage : null;
    const manualCategoriesTouched = categories !== undefined && (resolvedCategories.length > 0 || normalizeCategories(book).length > 0);
    const manualTagsTouched = tags !== undefined && (resolvedTags.length > 0 || normalizeTags(book).length > 0);
    const resolvedOwnedPhysical = ownership && ownership.ownedPhysical !== undefined
      ? (Boolean(ownership.ownedPhysical) || Boolean(book.lentTo))
      : Boolean(book.ownedPhysical);
    const resolvedPhysicalFormat = resolvedOwnedPhysical
      ? (ownership && ownership.physicalFormat !== undefined
        ? String(ownership.physicalFormat || '').trim()
        : String(book.physicalFormat || ''))
      : '';
    const resolvedDescription = ownership && ownership.description !== undefined
      ? String(ownership.description || '').trim().slice(0, 1600)
      : String(book.description || '');

    const updatedBook = { 
      ...book, 
      name, 
      author: author || '', 
      series: series || '', 
      completed: resolvedCompleted,
      planned: resolvedPlanned,
      wordsPerPage: wordsPerPage ? parseInt(wordsPerPage, 10) : null,
      seriesNumber: seriesNumber !== undefined ? (seriesNumber ? parseInt(seriesNumber, 10) : null) : book.seriesNumber,
      universe: universe !== undefined ? universe : (book.universe || ''),
      totalPages: resolvedPages,
      coverUrl: syncedCover,
      rating: cleanRating,
      notes: cleanNotes,
      description: resolvedDescription,
      descriptionAutoFetched: (ownership && ownership.description !== undefined)
        ? true
        : Boolean(book.descriptionAutoFetched || resolvedDescription),
      languages: resolvedLangs,
      languageEditions: normalizedEditions,
      categories: resolvedCategories,
      categoriesAutoFetched: manualCategoriesTouched ? true : !!book.categoriesAutoFetched,
      tags: resolvedTags,
      tagsAutoFetched: manualTagsTouched ? true : !!book.tagsAutoFetched,
      frontLanguage: syncedFrontLang,
      ownedPhysical: resolvedOwnedPhysical,
      physicalFormat: resolvedPhysicalFormat,
      lentTo: book.lentTo || '',
      lentAt: book.lentAt || null,
      lentNote: book.lentNote || '',
      loanHistory: Array.isArray(book.loanHistory) ? book.loanHistory : [],
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook));
  };

  const updateBookCover = async (id, coverUrl, langCode = null) => {
    const book = books.find(b => b.id === id);
    if (!book) return;
    const langs = normalizeLanguages(book);
    const editions = normalizeLanguageEditions(
      langs,
      book.languageEditions || {},
      book.coverUrl || null,
      !!book.completed,
      book.rating || null,
      book.notes || '',
      book.totalPages || null,
      !!book.planned
    );
    const targetLang = langCode || (langs.length === 1 ? langs[0] : null);
    if (targetLang && langs.includes(targetLang)) {
      editions[targetLang] = { ...editions[targetLang], coverUrl: coverUrl || null };
    }
    const nextMainCover = (!langCode || langs[0] === langCode) ? (coverUrl || null) : (book.coverUrl || null);
    const updatedBook = {
      ...book,
      coverUrl: nextMainCover,
      languageEditions: editions,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const updateBookReview = async (id, rating, notes, langCode = null) => {
    const book = books.find(b => b.id === id);
    if (!book) return;
    const parsedRating = rating !== null && rating !== '' && rating !== undefined ? parseInt(rating, 10) : null;
    const cleanRating = parsedRating && parsedRating >= 1 && parsedRating <= 10 ? parsedRating : null;
    const cleanNotes = (notes || '').trim();
    const langs = normalizeLanguages(book);
    const normalizedLang = langCode ? String(langCode).trim().toLowerCase() : null;

    if (normalizedLang && langs.includes(normalizedLang)) {
      const editions = normalizeLanguageEditions(
        langs,
        book.languageEditions || {},
        book.coverUrl || null,
        !!book.completed,
        book.rating || null,
        book.notes || '',
        book.totalPages || null,
        !!book.planned
      );
      editions[normalizedLang] = {
        ...editions[normalizedLang],
        rating: cleanRating,
        notes: cleanNotes,
      };
      const isPrimary = langs[0] === normalizedLang;
      const updatedBook = {
        ...book,
        languageEditions: editions,
        ...(isPrimary ? { rating: cleanRating, notes: cleanNotes } : {}),
      };
      if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
      if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
      return;
    }

    const updatedBook = {
      ...book,
      rating: cleanRating,
      notes: cleanNotes,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const updateBookLanguages = async (id, languages, languageEditions = undefined) => {
    const book = books.find(b => b.id === id);
    if (!book) return;
    const prevLangs = normalizeLanguages(book);
    const nextLangs = normalizeLanguages(languages);
    const prevEditions = normalizeLanguageEditions(
      prevLangs,
      book.languageEditions || {},
      book.coverUrl || null,
      !!book.completed,
      book.rating || null,
      book.notes || '',
      book.totalPages || null,
      !!book.planned
    );

    const mergedEditions = {};
    nextLangs.forEach((code) => {
      if (languageEditions && languageEditions[code]) {
        const isComp = !!languageEditions[code].completed;
        mergedEditions[code] = {
          coverUrl: languageEditions[code].coverUrl || null,
          completed: isComp,
          planned: isComp ? false : !!languageEditions[code].planned,
          rating: languageEditions[code].rating ?? null,
          notes: String(languageEditions[code].notes || '').trim(),
          totalPages: languageEditions[code].totalPages ? parseInt(languageEditions[code].totalPages, 10) : null,
        };
      } else if (prevEditions[code]) {
        mergedEditions[code] = prevEditions[code];
      } else {
        // Newly added language starts as NOT completed and with independent empty rating/notes!
        const isComp = prevLangs.length === 0 ? !!book.completed : false;
        mergedEditions[code] = {
          coverUrl: prevLangs.length === 0 ? (book.coverUrl || null) : null,
          completed: isComp,
          planned: !isComp && prevLangs.length === 0 ? !!book.planned : false,
          rating: prevLangs.length === 0 ? (book.rating || null) : null,
          notes: prevLangs.length === 0 ? (book.notes || '') : '',
          totalPages: prevLangs.length === 0 ? (book.totalPages || null) : null,
        };
      }
    });

    const nextCompleted = nextLangs.length > 0
      ? computeBookCompletedFromEditions(nextLangs, mergedEditions, !!book.completed)
      : !!book.completed;
    const nextPlanned = nextCompleted
      ? false
      : (nextLangs.length > 0
        ? nextLangs.filter((c) => !mergedEditions[c]?.completed).every((c) => !!mergedEditions[c]?.planned)
        : !!book.planned);

    const nextMainCover = book.coverUrl || (nextLangs.length > 0 ? mergedEditions[nextLangs[0]]?.coverUrl || null : null);
    const nextFrontLang = book.frontLanguage && nextLangs.includes(book.frontLanguage) ? book.frontLanguage : null;

    const updatedBook = {
      ...book,
      languages: nextLangs,
      languageEditions: mergedEditions,
      completed: nextCompleted,
      planned: nextPlanned,
      coverUrl: nextMainCover,
      frontLanguage: nextFrontLang,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const updateBookEdition = async (id, langCode, patch = {}) => {
    const book = books.find(b => b.id === id);
    if (!book || !langCode) return;
    const code = String(langCode).trim().toLowerCase();
    const prevLangs = normalizeLanguages(book);
    const nextLangs = normalizeLanguages([...prevLangs, code]);
    const prevEditions = normalizeLanguageEditions(
      prevLangs,
      book.languageEditions || {},
      book.coverUrl || null,
      !!book.completed,
      book.rating || null,
      book.notes || '',
      book.totalPages || null,
      !!book.planned
    );
    const existing = prevEditions[code] || { coverUrl: null, completed: false, planned: false, rating: null, notes: '', totalPages: null };

    const parsedPatchRating = patch.rating !== undefined
      ? (patch.rating !== null && patch.rating !== '' ? parseInt(patch.rating, 10) : null)
      : existing.rating;
    const cleanPatchRating = parsedPatchRating && parsedPatchRating >= 1 && parsedPatchRating <= 10 ? parsedPatchRating : null;
    const nextEdCompleted = patch.completed !== undefined ? !!patch.completed : !!existing.completed;
    const nextEdPlanned = nextEdCompleted
      ? false
      : (patch.planned !== undefined ? !!patch.planned : !!existing.planned);

    const nextEditions = {
      ...prevEditions,
      [code]: {
        coverUrl: patch.coverUrl !== undefined ? (patch.coverUrl || null) : existing.coverUrl,
        completed: nextEdCompleted,
        planned: nextEdPlanned,
        rating: cleanPatchRating,
        notes: patch.notes !== undefined ? String(patch.notes || '').trim() : (existing.notes || ''),
        totalPages: patch.totalPages !== undefined
          ? (patch.totalPages ? parseInt(patch.totalPages, 10) : null)
          : (existing.totalPages || null),
      },
    };

    const nextCompleted = computeBookCompletedFromEditions(nextLangs, nextEditions, !!book.completed);
    const nextPlanned = nextCompleted
      ? false
      : nextLangs.filter((c) => !nextEditions[c]?.completed).every((c) => !!nextEditions[c]?.planned);
    const nextMainCover = (nextLangs[0] === code && patch.coverUrl !== undefined)
      ? (patch.coverUrl || book.coverUrl || null)
      : (book.coverUrl || nextEditions[nextLangs[0]]?.coverUrl || null);

    const updatedBook = {
      ...book,
      languages: nextLangs,
      languageEditions: nextEditions,
      completed: nextCompleted,
      planned: nextPlanned,
      coverUrl: nextMainCover,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const updateBookPlanned = async (id, planned, langCode = null) => {
    const book = books.find(b => b.id === id);
    if (!book) return;
    const isPlanned = !!planned;
    if (langCode) {
      updateBookEdition(id, langCode, { planned: isPlanned, completed: false });
      return;
    }
    const langs = normalizeLanguages(book);
    if (langs.length > 0) {
      const base = normalizeLanguageEditions(
        langs,
        book.languageEditions || {},
        book.coverUrl || null,
        !!book.completed,
        book.rating || null,
        book.notes || '',
        book.totalPages || null,
        !!book.planned
      );
      const nextEditions = {};
      langs.forEach((c) => {
        nextEditions[c] = { ...base[c], planned: base[c].completed ? false : isPlanned };
      });
      const updatedBook = {
        ...book,
        planned: book.completed ? false : isPlanned,
        languageEditions: nextEditions,
      };
      if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
      if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
      return;
    }
    const updatedBook = {
      ...book,
      planned: isPlanned,
      completed: isPlanned ? false : !!book.completed,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const updateBookCategories = async (id, categories) => {
    const book = books.find(b => b.id === id);
    if (!book) return;
    const updatedBook = {
      ...book,
      categories: normalizeCategories(categories),
      categoriesAutoFetched: true,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const updateBookTags = async (id, tags) => {
    const book = books.find(b => b.id === id);
    if (!book) return;
    const updatedBook = {
      ...book,
      tags: normalizeTags(tags),
      tagsAutoFetched: true,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const updateBookFrontLanguage = async (bookIds, frontLanguage) => {
    const ids = Array.isArray(bookIds) ? bookIds : [bookIds];
    const cleanLang = frontLanguage ? String(frontLanguage).trim().toLowerCase() : null;
    if (!user) {
      setBooks(prev => prev.map(b => ids.includes(b.id) ? { ...b, frontLanguage: cleanLang } : b));
      return;
    }
    const batch = writeBatch(db);
    ids.forEach((bId) => {
      const ref = doc(db, 'users', user.uid, 'books', bId);
      batch.set(ref, { frontLanguage: cleanLang }, { merge: true });
    });
    commitFirestoreWrite(batch.commit());
  };

  const updateBookPhysical = async (id, ownedPhysical, physicalFormat = undefined) => {
    const book = books.find((b) => b.id === id);
    if (!book) return;
    const resolvedOwned = Boolean(ownedPhysical) || Boolean(book.lentTo && book.lentTo.trim());
    const resolvedFormat = resolvedOwned
      ? (physicalFormat !== undefined ? String(physicalFormat || '').trim() : String(book.physicalFormat || ''))
      : '';
    const updatedBook = {
      ...book,
      ownedPhysical: resolvedOwned,
      physicalFormat: resolvedFormat,
    };
    if (!user) setBooks((prev) => prev.map((b) => (b.id === id ? updatedBook : b)));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const updateBookDescription = async (id, description) => {
    const book = books.find((b) => b.id === id);
    if (!book) return;
    const cleanDescription = String(description || '').trim().slice(0, 1600);
    const updatedBook = {
      ...book,
      description: cleanDescription,
      descriptionAutoFetched: true,
    };
    if (!user) setBooks((prev) => prev.map((b) => (b.id === id ? updatedBook : b)));
    if (user) {
      commitFirestoreWrite(
        setDoc(doc(db, 'users', user.uid, 'books', id), {
          description: cleanDescription,
          descriptionAutoFetched: true,
        }, { merge: true })
      );
    }
  };

  const lendBook = async (id, borrowerName, lentAt = null, lentNote = '') => {
    const book = books.find((b) => b.id === id);
    const cleanBorrower = String(borrowerName || '').trim();
    if (!book || !cleanBorrower) return;
    const dateStr = (lentAt && String(lentAt).trim()) || format(new Date(), 'yyyy-MM-dd');
    const updatedBook = {
      ...book,
      ownedPhysical: true,
      lentTo: cleanBorrower,
      lentAt: dateStr,
      lentNote: String(lentNote || '').trim(),
    };
    if (!user) setBooks((prev) => prev.map((b) => (b.id === id ? updatedBook : b)));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const returnLentBook = async (id) => {
    const book = books.find((b) => b.id === id);
    if (!book) return;
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const prevHistory = Array.isArray(book.loanHistory) ? book.loanHistory : [];
    const nextHistory = book.lentTo && book.lentTo.trim()
      ? [
          ...prevHistory,
          {
            to: book.lentTo.trim(),
            from: book.lentAt || todayStr,
            returnedAt: todayStr,
            note: book.lentNote || '',
          },
        ].slice(-20)
      : prevHistory;
    const updatedBook = {
      ...book,
      lentTo: '',
      lentAt: null,
      lentNote: '',
      loanHistory: nextHistory,
    };
    if (!user) setBooks((prev) => prev.map((b) => (b.id === id ? updatedBook : b)));
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true }));
  };

  const saveShelfShareId = async (shareId) => {
    const cleanId = shareId ? String(shareId).trim() : null;
    setSavedShelfShareId(cleanId);
    if (cleanId) {
      localStorage.setItem('savedShelfShareId', cleanId);
    } else {
      localStorage.removeItem('savedShelfShareId');
    }
    if (user && cleanId) {
      commitFirestoreWrite(
        setDoc(doc(db, 'users', user.uid, 'settings', 'general'), { savedShelfShareId: cleanId }, { merge: true })
      );
    }
  };

  const renameAuthor = async (oldName, newName) => {
    const booksToUpdate = books.filter(b => b.author === oldName);
    if (!user) {
      setBooks(prev => prev.map(b => b.author === oldName ? { ...b, author: newName } : b));
    } else {
      const batch = writeBatch(db);
      booksToUpdate.forEach(b => {
        const ref = doc(db, 'users', user.uid, 'books', b.id);
        batch.update(ref, { author: newName });
      });
      commitFirestoreWrite(batch.commit());
    }
  };

  const deleteAuthor = async (oldName) => {
    renameAuthor(oldName, '');
  };

  const renameSeries = async (oldName, newName) => {
    const booksToUpdate = books.filter(b => b.series === oldName);
    if (!user) {
      setBooks(prev => prev.map(b => b.series === oldName ? { ...b, series: newName } : b));
    } else {
      const batch = writeBatch(db);
      booksToUpdate.forEach(b => {
        const ref = doc(db, 'users', user.uid, 'books', b.id);
        batch.update(ref, { series: newName });
      });
      commitFirestoreWrite(batch.commit());
    }
  };

  const deleteSeries = async (oldName) => {
    renameSeries(oldName, '');
  };

  const deleteBook = async (id) => {
    if (!user) setBooks(prev => prev.filter(b => b.id !== id));
    if (user) commitFirestoreWrite(deleteDoc(doc(db, 'users', user.uid, 'books', id)));
  };

  const saveCalorieLog = async (difference, date = getTodayDateString()) => {
    const newLog = { id: date, date, difference: parseInt(difference, 10) || 0 };
    if (!user) {
      const exists = calorieLogs.find(l => l.date === date);
      if (exists) setCalorieLogs(prev => prev.map(l => l.date === date ? { ...l, difference: newLog.difference } : l));
      else setCalorieLogs(prev => [...prev, newLog]);
    }
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'calorieLogs', date), newLog));
  };

  const deleteCalorieLog = async (date) => {
    if (!user) setCalorieLogs(prev => prev.filter(l => l.date !== date));
    if (user) commitFirestoreWrite(deleteDoc(doc(db, 'users', user.uid, 'calorieLogs', date)));
  };

  const updateCalorieGoal = async (goal) => {
    setCalorieGoal(goal);
    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'settings', 'general'), { calorieGoal: goal }, { merge: true }));
  };

  const saveSettings = async (newTheme, newAccentColor, newShoppingListId, newPinned, newDashboardOrder, newPastReviewOrder, newResetHour, newEnableReadingFeature) => {
    if (newTheme) setTheme(newTheme);
    if (newAccentColor) {
      setAccentColor(newAccentColor);
      localStorage.setItem('editorial_accent_migrated_v1', '1');
    }
    if (newShoppingListId !== undefined) setShoppingListId(newShoppingListId);
    if (newPinned) setPinnedNavItems(newPinned);
    if (newDashboardOrder) setDashboardOrder(newDashboardOrder);
    if (newPastReviewOrder) setPastReviewOrder(newPastReviewOrder);
    if (newResetHour !== undefined) {
      const cleanHour = Math.max(0, Math.min(23, Math.round(Number(newResetHour))));
      const nowIso = new Date().toISOString();
      applyResetHour({ hour: cleanHour, updatedAt: nowIso });
      if (user) {
        commitFirestoreWrite(
          setDoc(doc(db, 'users', user.uid), { resetHour: cleanHour, resetHourUpdatedAt: nowIso }, { merge: true })
        );
        const validCode = normalizeSyncCode(nihongoSyncCode);
        if (validCode) {
          commitFirestoreWrite(
            setDoc(
              doc(db, 'dailySyncSettings', validCode),
              {
                ownerUid: user.uid,
                resetHour: cleanHour,
                resetHourUpdatedAt: nowIso,
                updatedAt: nowIso,
              },
              { merge: true }
            )
          );
        }
      }
    }
    if (newEnableReadingFeature !== undefined) {
      setEnableReadingFeature(newEnableReadingFeature);
    }

    const payload = {
      theme: newTheme || theme,
      accentColor: newAccentColor || accentColor,
      shoppingListId: newShoppingListId !== undefined ? newShoppingListId : shoppingListId,
      pinnedNavItems: newPinned || pinnedNavItems,
      dashboardOrder: newDashboardOrder || dashboardOrder,
      pastReviewOrder: newPastReviewOrder || pastReviewOrder,
      enableReadingFeature: newEnableReadingFeature !== undefined ? newEnableReadingFeature : enableReadingFeature,
      calorieGoal
    };

    if (user) commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'settings', 'general'), payload, { merge: true }));
  };

  const saveVacationMode = async (mode) => {
    const today = getTodayDateString();
    const periods = mode ? startVacation(vacationPeriods, today) : endVacation(vacationPeriods, today);
    setVacationMode(mode);
    setVacationPeriods(periods);
    if (user) {
      commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'settings', 'general'), { vacationMode: mode, vacationPeriods: periods }, { merge: true }));
    }
  };

  const saveTaskColumns = async (cols) => {
    const validCols = cols === 2 ? 2 : 1;
    setTaskColumns(validCols);
    localStorage.setItem('taskColumns', String(validCols));
    if (user) {
      commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'settings', 'general'), { taskColumns: validCols }, { merge: true }));
    }
  };

  const saveDesignStyle = async (style) => {
    const validStyle = normalizeDesignStyle(style);
    setDesignStyle(validStyle);
    localStorage.setItem('designStyle', validStyle);
    if (user) {
      commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'settings', 'general'), { designStyle: validStyle }, { merge: true }));
    }
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.setProperty('--accent-primary', accentColor);
  }, [theme, accentColor]);

  const forceSync = async () => {
    if (!user) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      alert('Offline — Änderungen sind lokal gespeichert und synchronisieren sich automatisch, sobald du wieder online bist.');
      return;
    }
    try {
      await commitInChunks(db, buildUserWrites(db, user.uid, {
        tasks: personalTasks, categories, books: [], readingSessions: [], calorieLogs: [],
      }));
      alert("Erfolgreich synchronisiert!");
    } catch (err) {
      alert("Fehler beim Sync: " + err.message);
    }
  };

  const exportShoppingLists = async () => (user ? loadShoppingLists(db, user.uid) : []);

  // Entries from the backup replace the ones with the same id; everything else stays
  const importBackup = async (backup) => {
    const sharedIds = new Set(sharedTasks.map(t => t.id));
    const ownTasks = backup.tasks
      .filter(t => !sharedIds.has(t.id))
      .map(t => ({ ...t, isShared: false, members: [], pendingMembers: [] }));
    const merged = mergeCategories(categories, backup.categories, ownTasks);
    const data = {
      tasks: merged.tasks,
      categories: merged.newCategories,
      books: backup.books,
      readingSessions: backup.readingSessions,
      calorieLogs: backup.calorieLogs,
    };

    if (!user) {
      setPersonalTasks(prev => mergeById(prev, data.tasks));
      setCategories(prev => mergeById(prev, data.categories));
      setBooks(prev => mergeById(prev, data.books));
      setReadingSessions(prev => mergeById(prev, data.readingSessions));
      setCalorieLogs(prev => mergeById(prev, data.calorieLogs, 'date'));
      return;
    }

    await commitInChunks(db, buildUserWrites(db, user.uid, data));
    if (backup.shoppingLists.length > 0) {
      const { lists, items } = buildShoppingWrites(db, user.uid, await loadShoppingLists(db, user.uid), backup.shoppingLists);
      await commitInChunks(db, lists);
      await commitInChunks(db, items);
    }
  };

  const acceptTaskInvitation = async (taskId) => {
    const taskRef = doc(db, 'shared_tasks', taskId);
    commitFirestoreWrite(setDoc(taskRef, {
      members: arrayUnion(user.uid),
      pendingMembers: arrayRemove(user.uid)
    }, { merge: true }));
  };

  const rejectTaskInvitation = async (taskId) => {
    const taskRef = doc(db, 'shared_tasks', taskId);
    commitFirestoreWrite(setDoc(taskRef, {
      pendingMembers: arrayRemove(user.uid)
    }, { merge: true }));
  };

  const acceptListInvitation = async (listId) => {
    const listRef = doc(db, 'shared_lists', listId);
    commitFirestoreWrite(setDoc(listRef, {
      members: arrayUnion(user.uid),
      pendingMembers: arrayRemove(user.uid)
    }, { merge: true }));
  };

  const rejectListInvitation = async (listId) => {
    const listRef = doc(db, 'shared_lists', listId);
    commitFirestoreWrite(setDoc(listRef, {
      pendingMembers: arrayRemove(user.uid)
    }, { merge: true }));
  };

  const [pendingWidgetFinish, setPendingWidgetFinish] = useState(null);
  const [widgetSelectedBookId, setWidgetSelectedBookId] = useState('');
  const [pendingOpenTab, setPendingOpenTab] = useState(null);
  const [pendingWidgetTaskIds, setPendingWidgetTaskIds] = useState([]);
  const [pendingWidgetShoppingChecks, setPendingWidgetShoppingChecks] = useState([]);
  // Raised when the widget ticked off a task that has to stay open
  const [widgetResyncCount, setWidgetResyncCount] = useState(0);

  const clearPendingWidgetFinish = async () => {
    setPendingWidgetFinish(null);
    await clearNativePendingFinish();
  };

  const clearPendingOpenTab = async () => {
    setPendingOpenTab(null);
    await clearNativePendingOpenTab();
  };

  // Sync open tasks & today's progress to Compact Tasks + Daily Overview Android Widgets
  useEffect(() => {
    const logicalToday = getLogicalNow(resetHour);
    const today = getTodayDateString();
    let doneToday = 0;
    let totalToday = 0;
    const openTodayTasks = [];

    if (!vacationMode) {
      tasks.forEach((t) => {
        const isDone = t.type === 'general' ? t.completedDates.length > 0 : isTaskDoneOnDate(t, today);
        const isDue = isTaskDueOnDay(t, logicalToday);
        if (isDailyRoutine(t) && isDue && !isPeriodPending(t, today, today)) {
          totalToday += 1;
          if (isDone) doneToday += 1;
        }
        if (isDone || !isDue) return;
        const cat = categories.find((c) => c.id === t.categoryId);
        openTodayTasks.push({
          id: t.id,
          title: t.title || '',
          dueTime: t.dueTime || '',
          categoryColor: cat?.color || '#D9825B',
        });
      });
    }

    syncNativeTasks(openTodayTasks, { doneToday, totalToday });
  }, [personalTasks, sharedTasks, categories, resetHour, vacationMode, dayKey, widgetResyncCount]);

  // Sync upcoming pre-deadline reminder alarms to native Android AlarmManager (offline-ready)
  const lastRemindersJsonRef = useRef(null);
  const lastReminderSyncTsRef = useRef(0);
  useEffect(() => {
    let resumeTimeoutId = null;
    let lastResumeSyncAt = 0;

    const pushNativeReminders = (sourceTasks) => {
      const upcoming = buildUpcomingReminders(sourceTasks, {
        vacationMode,
        resetHour,
      });
      const serialized = JSON.stringify(upcoming);
      const now = Date.now();
      if (serialized === lastRemindersJsonRef.current && now - lastReminderSyncTsRef.current < 300000) {
        return;
      }
      lastRemindersJsonRef.current = serialized;
      lastReminderSyncTsRef.current = now;
      syncNativeReminders(upcoming);
    };

    const currentList = !user
      ? personalTasks
      : Array.from(new Map([...personalTasks, ...sharedTasks].map((t) => [t.id, t])).values());
    pushNativeReminders(currentList);

    const handleResumeSync = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const now = Date.now();
      if (now - lastResumeSyncAt < 1500) return;
      lastResumeSyncAt = now;
      if (resumeTimeoutId) clearTimeout(resumeTimeoutId);
      resumeTimeoutId = setTimeout(() => {
        pushNativeReminders(tasksRef.current);
      }, 180);
    };

    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('focus', handleResumeSync);
    return () => {
      if (resumeTimeoutId) clearTimeout(resumeTimeoutId);
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('focus', handleResumeSync);
    };
  }, [personalTasks, sharedTasks, vacationMode, resetHour, user, dayKey]);

  // Sync latest active book + cover URL to Reading Timer Android Widget
  useEffect(() => {
    syncNativeBooks(books, widgetSelectedBookId, readingSessions);
  }, [books, readingSessions, widgetSelectedBookId]);

  // Sync daily reading goal, streak & active book stats to Lese-Fortschritt & Tages-Überblick Widgets
  useEffect(() => {
    const todayStr = getTodayDateString();
    const todaySec = readingSessions
      .filter((s) => s.date && String(s.date).slice(0, 10) === todayStr)
      .reduce((acc, s) => acc + (s.timeSpent || 0), 0);
    const todayMinutes = Math.round(todaySec / 60);

    const daySet = new Set(
      readingSessions
        .map((s) => (s.date ? String(s.date).slice(0, 10) : ''))
        .filter(Boolean)
    );
    let streakDays = 0;
    let checkDate = parseISO(todayStr);
    if (!daySet.has(todayStr)) checkDate = subDays(checkDate, 1);
    while (daySet.has(format(checkDate, 'yyyy-MM-dd')) && streakDays < 3650) {
      streakDays += 1;
      checkDate = subDays(checkDate, 1);
    }

    const activeBooks = books.filter((b) => !isBookFullyCompleted(b) && !isBookPlanned(b));
    const lentCount = books.filter((b) => typeof b.lentTo === 'string' && b.lentTo.trim()).length;

    let focusBook = widgetSelectedBookId
      ? activeBooks.find((b) => b.id === widgetSelectedBookId)
      : null;
    if (!focusBook && activeBooks.length > 0) {
      const sortedSessions = [...readingSessions].sort(
        (a, b) => new Date(b?.createdAt || b?.date || 0) - new Date(a?.createdAt || a?.date || 0)
      );
      for (const s of sortedSessions) {
        if (!s?.bookId) continue;
        const found = activeBooks.find((b) => b.id === s.bookId);
        if (found) {
          focusBook = found;
          break;
        }
      }
      if (!focusBook) focusBook = activeBooks[0];
    }

    const focusLang = focusBook ? getPrimaryActiveLanguage(focusBook) : null;
    const focusStats = focusBook ? computeBookEditionStats(focusBook, readingSessions, focusLang) : null;
    const focusCoverUrl = focusBook ? (getBookCoverForLanguage(focusBook, focusLang) || '') : '';

    syncNativeReadingStats({
      todayMinutes,
      goalMinutes: readingGoalMinutesPerDay || 0,
      streakDays,
      activeCount: activeBooks.length,
      lentCount,
      bookId: focusBook?.id || '',
      bookName: focusBook?.name || '',
      bookAuthor: focusBook?.author || '',
      coverUrl: focusCoverUrl,
      pagesRead: focusStats?.pagesRead || 0,
      totalPages: focusStats?.totalPages || 0,
      pct: focusStats?.pct ?? null,
    });
  }, [books, readingSessions, readingGoalMinutesPerDay, widgetSelectedBookId, dayKey]);

  // Pre-cache all book & edition cover images onto Android internal storage for 100% offline display
  useEffect(() => {
    if (books.length === 0) return;
    const urls = [];
    books.forEach((b) => {
      if (b.coverUrl) urls.push(b.coverUrl);
      if (b.languageEditions && typeof b.languageEditions === 'object') {
        Object.values(b.languageEditions).forEach((ed) => {
          if (ed?.coverUrl) urls.push(ed.coverUrl);
        });
      }
    });
    if (urls.length > 0) {
      cacheNativeCovers(urls);
    }
  }, [books]);

  // Silent automatic background genre enrichment for books without categories
  const genreEnrichRunningRef = useRef(false);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (isLoading || !enableReadingFeature || books.length === 0) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (genreEnrichRunningRef.current) return;

    const storageKey = 'autoGenreTagsDescEnrichV3';
    let attemptedSet;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      attemptedSet = new Set(Array.isArray(saved) ? saved : []);
    } catch {
      attemptedSet = new Set();
    }

    const pending = books.filter((b) => {
      if (!b.name || attemptedSet.has(b.id)) return false;
      const needsCats = normalizeCategories(b).length === 0 && !b.categoriesAutoFetched;
      const needsTags = normalizeTags(b).length === 0 && !b.tagsAutoFetched;
      const needsDescription = !(b.description && b.description.trim()) && !b.descriptionAutoFetched;
      return needsCats || needsTags || needsDescription;
    });
    if (pending.length === 0) return;

    const uid = user?.uid || null;
    const timerId = setTimeout(async () => {
      if (!isMountedRef.current || genreEnrichRunningRef.current) return;
      genreEnrichRunningRef.current = true;
      try {
        for (const book of pending) {
          if (!isMountedRef.current) break;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) break;

          attemptedSet.add(book.id);
          try {
            localStorage.setItem(storageKey, JSON.stringify(Array.from(attemptedSet)));
          } catch {
            // ignore storage quota / private mode errors
          }

          try {
            const primaryLang = normalizeLanguages(book)[0] || null;
            const { categories: inferredCats, tags: inferredTags, description: inferredDesc } = await fetchBookGenresAndTags(
              book.name,
              book.author || '',
              primaryLang
            );
            if (!isMountedRef.current) break;

            const needsCats = normalizeCategories(book).length === 0 && !book.categoriesAutoFetched;
            const needsTags = normalizeTags(book).length === 0 && !book.tagsAutoFetched;
            const needsDescription = !(book.description && book.description.trim()) && !book.descriptionAutoFetched;
            const patch = {};
            if (needsCats && inferredCats.length > 0) {
              patch.categories = inferredCats;
              patch.categoriesAutoFetched = true;
            }
            if (needsTags && inferredTags.length > 0) {
              patch.tags = inferredTags;
              patch.tagsAutoFetched = true;
            }
            if (needsDescription && inferredDesc) {
              patch.description = inferredDesc;
              patch.descriptionAutoFetched = true;
            }

            if (Object.keys(patch).length > 0) {
              if (!uid) {
                setBooks((prev) =>
                  prev.map((b) => {
                    if (b.id !== book.id) return b;
                    const safePatch = {};
                    if (patch.categories && normalizeCategories(b).length === 0) {
                      safePatch.categories = patch.categories;
                      safePatch.categoriesAutoFetched = true;
                    }
                    if (patch.tags && normalizeTags(b).length === 0) {
                      safePatch.tags = patch.tags;
                      safePatch.tagsAutoFetched = true;
                    }
                    if (patch.description && !(b.description && b.description.trim())) {
                      safePatch.description = patch.description;
                      safePatch.descriptionAutoFetched = true;
                    }
                    return Object.keys(safePatch).length > 0 ? { ...b, ...safePatch } : b;
                  })
                );
              } else {
                commitFirestoreWrite(setDoc(doc(db, 'users', uid, 'books', book.id), patch, { merge: true }));
              }
            }
          } catch {
            // Silently ignore individual API failures so background enrichment never interrupts the user
          }

          // Polite spacing between sequential API requests
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      } finally {
        genreEnrichRunningRef.current = false;
      }
    }, 1200);

    return () => clearTimeout(timerId);
  }, [books, isLoading, enableReadingFeature, user?.uid]);

  // Pull state from Android Widget / Lockscreen Notification when app becomes active
  useEffect(() => {
    let lastPullAt = 0;

    const pullNativeState = async () => {
      const now = Date.now();
      if (now - lastPullAt < 500) return;
      lastPullAt = now;

      const state = await getNativePendingState();
      if (!state) return;
      if (state.selectedBookId) {
        setWidgetSelectedBookId((prev) => (prev === state.selectedBookId ? prev : state.selectedBookId));
      }
      if (state.pendingOpenTab) {
        setPendingOpenTab(state.pendingOpenTab);
      }
      if (state.pendingCompletedTaskIdsJson) {
        try {
          const parsed = JSON.parse(state.pendingCompletedTaskIdsJson);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setPendingWidgetTaskIds((prev) => Array.from(new Set([...prev, ...parsed.filter(Boolean)])));
          }
        } catch {
          // ignore
        }
      }
      if (state.pendingCheckedShoppingJson) {
        try {
          const parsed = JSON.parse(state.pendingCheckedShoppingJson);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setPendingWidgetShoppingChecks((prev) => {
              const seen = new Set(prev.map((x) => `${x.listId}:${x.itemId}`));
              const next = [...prev];
              parsed.forEach((entry) => {
                if (entry?.listId && entry?.itemId) {
                  const key = `${entry.listId}:${entry.itemId}`;
                  if (!seen.has(key)) {
                    seen.add(key);
                    next.push({ listId: entry.listId, itemId: entry.itemId });
                  }
                }
              });
              return next;
            });
          }
        } catch {
          // ignore
        }
      }
      if (state.pendingFinish) {
        setTimerRunning(false);
        setTimerSeconds(state.pendingFinishSeconds || 0);
        setPendingWidgetFinish({
          seconds: state.pendingFinishSeconds || 0,
          bookId: state.pendingFinishBookId || state.selectedBookId || '',
        });
      } else if (state.timerRunning || state.elapsedSeconds > 0) {
        const nextRunning = !!state.timerRunning;
        const nextSeconds = state.elapsedSeconds || 0;
        if (nextRunning !== timerRunningRef.current) {
          setTimerRunning(nextRunning);
        }
        if (nextSeconds !== timerSecondsRef.current) {
          setTimerSeconds(nextSeconds);
        }
      }
    };

    pullNativeState();
    const handleVisibility = () => {
      if (!document.hidden) pullNativeState();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', pullNativeState);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', pullNativeState);
    };
  }, [setTimerRunning, setTimerSeconds]);

  // Apply optimistic task completions queued from Android Tasks Widget
  useEffect(() => {
    if (isLoading || pendingWidgetTaskIds.length === 0 || tasksRef.current.length === 0) return;
    const idsToProcess = [...pendingWidgetTaskIds];
    setPendingWidgetTaskIds([]);
    clearNativePendingTaskCompletions();
    const today = getTodayDateString();

    idsToProcess.forEach((taskId) => {
      const task = tasksRef.current.find((t) => t.id === taskId);
      if (!task) return;
      const alreadyDone = task.type === 'general'
        ? task.completedDates.length > 0
        : isTaskDoneOnDate(task, today);
      if (alreadyDone) return;
      if (hasOpenSubTasks(task)) setWidgetResyncCount((count) => count + 1);
      toggleTaskCompletion(taskId, null, { silent: true });
    });
  }, [isLoading, pendingWidgetTaskIds, personalTasks, sharedTasks]);

  // Apply optimistic shopping checks queued from Android Shopping Widget
  useEffect(() => {
    if (!user || pendingWidgetShoppingChecks.length === 0) return;
    const checksToProcess = [...pendingWidgetShoppingChecks];
    setPendingWidgetShoppingChecks([]);
    clearNativePendingShoppingChecks();
    const myName = userDisplayName || user.displayName || user.email || 'Widget';

    checksToProcess.forEach(({ listId, itemId }) => {
      if (!listId || !itemId) return;
      commitFirestoreWrite(
        updateDoc(doc(db, 'shared_lists', listId, 'items', itemId), {
          completed: true,
          completedAt: new Date().toISOString(),
          completedBy: myName,
        })
      );
    });
  }, [user, pendingWidgetShoppingChecks, userDisplayName]);

  const saveReadingGoals = async (booksPerYear, minutesPerDay) => {
    const parsedBooks = parseInt(booksPerYear, 10);
    const parsedMins = parseInt(minutesPerDay, 10);
    const cleanBooks = parsedBooks > 0 ? parsedBooks : null;
    const cleanMins = parsedMins > 0 ? parsedMins : null;
    setReadingGoalBooksPerYear(cleanBooks);
    setReadingGoalMinutesPerDay(cleanMins);
    localStorage.setItem('readingGoalBooksPerYear', cleanBooks ? String(cleanBooks) : '');
    localStorage.setItem('readingGoalMinutesPerDay', cleanMins ? String(cleanMins) : '');
    if (user) {
      commitFirestoreWrite(
        setDoc(
          doc(db, 'users', user.uid, 'settings', 'general'),
          { readingGoalBooksPerYear: cleanBooks, readingGoalMinutesPerDay: cleanMins },
          { merge: true }
        )
      );
    }
  };

  const saveNihongoSyncCode = useCallback(async (rawCode) => {
    const trimmed = String(rawCode || '').trim();
    const clean = trimmed ? normalizeSyncCode(trimmed) : '';
    if (trimmed && !clean) {
      return { ok: false, error: 'Der Sync-Code muss 16–64 Zeichen (Buchstaben, Zahlen, _ oder -) haben.' };
    }
    setNihongoSyncCode(clean);
    try {
      if (clean) {
        localStorage.setItem(NIHONGO_SYNC_CODE_KEY, clean);
      } else {
        localStorage.removeItem(NIHONGO_SYNC_CODE_KEY);
      }
    } catch {
      // ignore storage errors
    }
    if (!clean) {
      setNihongoDailyStatus(null);
      saveCachedNihongoStatus(null);
      setNihongoSyncState('idle');
    }
    if (user) {
      commitFirestoreWrite(
        setDoc(doc(db, 'users', user.uid, 'settings', 'general'), { nihongoSyncCode: clean || null }, { merge: true })
      );
    }
    return { ok: true, code: clean };
  }, [user]);

  const refreshNihongoDailySync = useCallback(async (overrideCode) => {
    const code = normalizeSyncCode(overrideCode !== undefined ? overrideCode : nihongoSyncCode);
    if (!code) {
      setNihongoSyncState('idle');
      return { ok: false, status: 'idle' };
    }
    setNihongoSyncState('connecting');
    try {
      const { exists, data } = await fetchNihongoDailySyncOnce(code);
      if (exists && data) {
        setNihongoDailyStatus(data);
        saveCachedNihongoStatus(data);
        setNihongoSyncState('connected');
        return { ok: true, status: 'connected', data };
      }
      setNihongoSyncState('not_found');
      return { ok: false, status: 'not_found' };
    } catch (err) {
      console.warn('Nihongo sync fetch failed:', err);
      setNihongoSyncState('error');
      return { ok: false, status: 'error' };
    }
  }, [nihongoSyncCode]);

  useEffect(() => {
    if (!nihongoSyncCode) {
      setNihongoSyncState('idle');
      return undefined;
    }
    setNihongoSyncState('connecting');
    const unsub = subscribeNihongoDailySync(
      nihongoSyncCode,
      (data) => {
        if (data) {
          setNihongoDailyStatus(data);
          saveCachedNihongoStatus(data);
          setNihongoSyncState('connected');
          const remote = readResetHour(data);
          if (remote && remote.updatedAt > resetHourRef.current.updatedAt) applyResetHour(remote);
        } else {
          setNihongoSyncState('not_found');
        }
      },
      (err) => {
        console.warn('Nihongo sync listener error:', err);
        setNihongoSyncState('error');
      }
    );
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [nihongoSyncCode, applyResetHour]);

  const openAppTab = useCallback((tab) => {
    setPendingOpenTab(tab);
  }, []);

  useEffect(() => {
    if (!tasks.length) return;
    for (const task of tasks) {
      const source = normalizeSyncSource(task.autoSyncSource);
      if (!source || task.type === 'general') continue;
      const today = getTodayDateString(task);
      const key = `${task.id}:${today}`;
      if (isTaskDoneOnDate(task, today)) {
        autoCompletedTodayRef.current.add(key);
        continue;
      }
      if (autoCompletedTodayRef.current.has(key)) continue;

      let status;
      if (source === 'reading') {
        status = evaluateReadingSyncForDate(readingSessions, today, {
          targetMinutes: task.autoSyncTargetMinutes,
          globalGoalMinutes: readingGoalMinutesPerDay,
        });
      } else {
        if (!nihongoDailyStatus) continue;
        status = evaluateSyncStatusForDate(nihongoDailyStatus, source, today);
      }
      if (status.completed) {
        autoCompletedTodayRef.current.add(key);
        toggleTaskCompletion(task.id, today, { silent: true, ignoreSubTasks: true });
      }
    }
  }, [nihongoDailyStatus, readingSessions, readingGoalMinutesPerDay, tasks, getTodayDateString, toggleTaskCompletion]);

  return (
    <TaskContext.Provider value={{
      tasks,
      categories,
      readingSessions,
      calorieLogs,
      books,
      addBook,
      updateBook,
      updateBookCover,
      updateBookReview,
      updateBookLanguages,
      updateBookEdition,
      updateBookPlanned,
      updateBookCategories,
      updateBookTags,
      updateBookFrontLanguage,
      updateBookPhysical,
      updateBookDescription,
      lendBook,
      returnLentBook,
      savedShelfShareId,
      saveShelfShareId,
      deleteBook,
      renameAuthor,
      deleteAuthor,
      renameSeries,
      deleteSeries,
      calorieGoal,
      addTask,
      updateTask,
      resetTaskStatistics,
      deleteTask,
      toggleSubTask,
      toggleTaskCompletion,
      reorderTasks,
      addCategory,
      updateCategory,
      reorderCategories,
      deleteCategory,
      getFallbackCategory,
      saveReadingSession,
      deleteReadingSession,
      updateReadingSession,
      getTodayDateString,
      saveCalorieLog,
      deleteCalorieLog,
      updateCalorieGoal,
      theme,
      accentColor,
      pinnedNavItems,
      dashboardOrder,
      pastReviewOrder,
      setPastReviewOrder,
      saveSettings,
      shoppingListId,
      forceSync,
      exportShoppingLists,
      importBackup,
      isLoading,
      showSnackbar,
      snackbarInfo,
      closeSnackbar,
      timerRunning,
      setTimerRunning,
      timerSeconds,
      setTimerSeconds,
      pendingWidgetFinish,
      clearPendingWidgetFinish,
      pendingOpenTab,
      clearPendingOpenTab,
      widgetSelectedBookId,
      setWidgetSelectedBookId,
      knownUsers,
      userDisplayName,
      resetHour,
      vacationMode,
      vacationPeriods,
      saveVacationMode,
      pendingTasks,
      pendingLists,
      acceptTaskInvitation,
      rejectTaskInvitation,
      acceptListInvitation,
      rejectListInvitation,
      assignBookToUnassignedSessions,
      enableReadingFeature,
      taskColumns,
      saveTaskColumns,
      designStyle,
      saveDesignStyle,
      readingGoalBooksPerYear,
      readingGoalMinutesPerDay,
      saveReadingGoals,
      pendingCompletionModal,
      triggerBookCompletionModal,
      dismissBookCompletionModal,
      nihongoSyncCode,
      saveNihongoSyncCode,
      nihongoDailyStatus,
      nihongoSyncState,
      refreshNihongoDailySync,
      openAppTab,
    }}>
      {children}
    </TaskContext.Provider>
  );
};
