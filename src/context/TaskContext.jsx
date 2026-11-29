import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { format, subHours } from 'date-fns';
import { useAuth } from './AuthContext';
import { db } from '../firebase';
import { collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch, getDocs, query, where, arrayUnion, arrayRemove } from 'firebase/firestore';
import {
  syncNativeBooks,
  syncNativeTasks,
  getNativePendingState,
  clearNativePendingFinish
} from '../utils/nativeBridge';
import {
  normalizeLanguages,
  normalizeLanguageEditions,
  computeBookCompletedFromEditions,
} from '../utils/bookLanguages';
import { normalizeCategories, normalizeTags } from '../utils/bookCategories';
import { fetchBookGenresAndTags } from '../utils/bookCoverApi';

const TaskContext = createContext();

export const useTaskContext = () => useContext(TaskContext);

export const TaskProvider = ({ children }) => {
  const { user } = useAuth();
  
  // States
  const [personalTasks, setPersonalTasks] = useState([]);
  const [sharedTasks, setSharedTasks] = useState([]);
  
  const tasks = !user ? personalTasks : Array.from(new Map([...personalTasks, ...sharedTasks].map(t => [t.id, t])).values());

  const [categories, setCategories] = useState([]);
  const [readingSessions, setReadingSessions] = useState([]);
  const [books, setBooks] = useState([]);
  const [calorieLogs, setCalorieLogs] = useState([]);
  const [calorieGoal, setCalorieGoal] = useState(2000);
  const [allUsersDB, setAllUsersDB] = useState([]);

  // Invitations
  const [pendingTasks, setPendingTasks] = useState([]);
  const [pendingLists, setPendingLists] = useState([]);
  
  // Settings
  const [theme, setTheme] = useState('dark');
  const [accentColor, setAccentColor] = useState('#6366f1');
  const [shoppingListId, setShoppingListId] = useState(null);
  const [pinnedNavItems, setPinnedNavItems] = useState(['home', 'reading-speed', 'shopping']);
  const [dashboardOrder, setDashboardOrder] = useState(['tracker', 'highlights', 'chart', 'quickStats']);
  const [pastReviewOrder, setPastReviewOrder] = useState(['tasks', 'perfectDays', 'reading', 'speed', 'calories']);
  const [resetHour, setResetHour] = useState(3);
  const [vacationMode, setVacationMode] = useState(false);
  const [enableReadingFeature, setEnableReadingFeature] = useState(false);
  const [taskColumns, setTaskColumns] = useState(() => {
    const saved = localStorage.getItem('taskColumns');
    return saved === '2' ? 2 : 1;
  });
  const [readingGoalBooksPerYear, setReadingGoalBooksPerYear] = useState(() => {
    const saved = parseInt(localStorage.getItem('readingGoalBooksPerYear') || '', 10);
    return saved > 0 ? saved : null;
  });
  const [readingGoalMinutesPerDay, setReadingGoalMinutesPerDay] = useState(() => {
    const saved = parseInt(localStorage.getItem('readingGoalMinutesPerDay') || '', 10);
    return saved > 0 ? saved : null;
  });
  const [isLoading, setIsLoading] = useState(true);

  // Global Reading Timer
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const timerStartRef = useRef(null);
  const timerInitialSecondsRef = useRef(0);

  useEffect(() => {
    let interval;
    if (timerRunning) {
      timerStartRef.current = Date.now();
      timerInitialSecondsRef.current = timerSeconds;
      interval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - timerStartRef.current) / 1000);
        setTimerSeconds(timerInitialSecondsRef.current + elapsed);
      }, 1000);
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [timerRunning]);

  // Load from LocalStorage if NOT logged in
  useEffect(() => {
    if (!user) {
      const savedTasks = localStorage.getItem('tasks');
      let loadedTasks = savedTasks ? JSON.parse(savedTasks) : [];
      loadedTasks = loadedTasks.map(t => {
        if (t.type === undefined) {
          return {
            ...t,
            type: t.isDaily ? 'daily' : 'general',
            targetCount: 1,
            specificDays: [],
            timerLogs: t.timerLogs || []
          };
        }
        if (!t.timerLogs) t.timerLogs = [];
        return t;
      });
      setPersonalTasks(loadedTasks);

      const savedCategories = localStorage.getItem('categories');
      const loadedCategories = savedCategories ? JSON.parse(savedCategories) : [
        { id: '1', name: 'Allgemein', color: '#6366f1' },
        { id: '2', name: 'Gesundheit', color: '#10b981' },
        { id: '3', name: 'Lernen', color: '#ec4899' },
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
      if (savedColor) setAccentColor(savedColor);

      const savedList = localStorage.getItem('shoppingListId');
      if (savedList) setShoppingListId(savedList);

      const savedPinned = localStorage.getItem('pinnedNavItems');
      if (savedPinned) setPinnedNavItems(JSON.parse(savedPinned));

      const savedDash = localStorage.getItem('dashboardOrder');
      if (savedDash) setDashboardOrder(JSON.parse(savedDash));

      const savedPastDash = localStorage.getItem('pastReviewOrder');
      if (savedPastDash) setPastReviewOrder(JSON.parse(savedPastDash));

      const savedResetHour = localStorage.getItem('resetHour');
      if (savedResetHour) setResetHour(parseInt(savedResetHour, 10));

      const savedVacationMode = localStorage.getItem('vacationMode');
      if (savedVacationMode) setVacationMode(savedVacationMode === 'true');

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
    }
  }, [personalTasks, categories, readingSessions, books, calorieLogs, calorieGoal, theme, accentColor, shoppingListId, pinnedNavItems, dashboardOrder, pastReviewOrder, resetHour, vacationMode, user, isLoading]);

  const [userDisplayName, setUserDisplayName] = useState('');

  // Firestore Realtime Listeners
  useEffect(() => {
    if (!user) {
      setUserDisplayName('');
      return;
    }

    setIsLoading(true);

    const userProfileRef = doc(db, 'users', user.uid);
    const unsubscribeUserProfile = onSnapshot(userProfileRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.displayName) setUserDisplayName(data.displayName);
        if (data.resetHour !== undefined) setResetHour(data.resetHour);
        if (data.vacationMode !== undefined) setVacationMode(data.vacationMode);
      } else {
        setUserDisplayName('');
      }
    });

    const usersRef = collection(db, 'users');
    const unsubscribeUsers = onSnapshot(usersRef, (snapshot) => {
      setAllUsersDB(snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() })));
    });

    const tasksRef = collection(db, 'users', user.uid, 'tasks');
    const unsubscribeTasks = onSnapshot(tasksRef, (snapshot) => {
      const fbTasks = snapshot.docs.map(doc => doc.data());
      setPersonalTasks(fbTasks);
    });

    const sharedTasksRef = collection(db, 'shared_tasks');
    const qShared = query(sharedTasksRef, where('members', 'array-contains', user.uid));
    const unsubscribeSharedTasks = onSnapshot(qShared, (snapshot) => {
      const fbSharedTasks = snapshot.docs.map(doc => doc.data());
      setSharedTasks(fbSharedTasks);
    });

    const qPendingTasks = query(sharedTasksRef, where('pendingMembers', 'array-contains', user.uid));
    const unsubscribePendingTasks = onSnapshot(qPendingTasks, (snapshot) => {
      setPendingTasks(snapshot.docs.map(doc => doc.data()));
    });

    const sharedListsRef = collection(db, 'shared_lists');
    const qPendingLists = query(sharedListsRef, where('pendingMembers', 'array-contains', user.uid));
    const unsubscribePendingLists = onSnapshot(qPendingLists, (snapshot) => {
      setPendingLists(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const categoriesRef = collection(db, 'users', user.uid, 'categories');
    const unsubscribeCategories = onSnapshot(categoriesRef, (snapshot) => {
      const fbCategories = snapshot.docs.map(doc => doc.data());
      setCategories(fbCategories);
    });

    const readingRef = collection(db, 'users', user.uid, 'readingSessions');
    const unsubscribeReading = onSnapshot(readingRef, { includeMetadataChanges: true }, (snapshot) => {
      setReadingSessions(snapshot.docs.map(doc => ({
        ...doc.data(),
        _hasPendingWrites: doc.metadata.hasPendingWrites
      })));
    });

    const booksRef = collection(db, 'users', user.uid, 'books');
    const unsubscribeBooks = onSnapshot(booksRef, (snapshot) => {
      setBooks(snapshot.docs.map(doc => doc.data()));
    });

    const caloriesRef = collection(db, 'users', user.uid, 'calorieLogs');
    const unsubscribeCalories = onSnapshot(caloriesRef, (snapshot) => {
      setCalorieLogs(snapshot.docs.map(doc => doc.data()));
    });

    const settingsRef = doc(db, 'users', user.uid, 'settings', 'general');
    const unsubscribeSettings = onSnapshot(settingsRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.calorieGoal !== undefined) setCalorieGoal(data.calorieGoal);
        if (data.theme) setTheme(data.theme);
        if (data.accentColor) setAccentColor(data.accentColor);
        if (data.shoppingListId !== undefined) setShoppingListId(data.shoppingListId);
        if (data.pinnedNavItems) setPinnedNavItems(data.pinnedNavItems);
        if (data.dashboardOrder) setDashboardOrder(data.dashboardOrder);
        if (data.pastReviewOrder) setPastReviewOrder(data.pastReviewOrder);
        if (data.vacationMode !== undefined) setVacationMode(data.vacationMode);
        if (data.enableReadingFeature !== undefined) setEnableReadingFeature(data.enableReadingFeature);
        if (data.taskColumns !== undefined) {
          setTaskColumns(data.taskColumns);
          localStorage.setItem('taskColumns', String(data.taskColumns));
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
      }
      setIsLoading(false);
    });

    const migrateLocalData = async () => {
      const hasMigrated = localStorage.getItem('migrated_' + user.uid);
      if (hasMigrated) return;

      try {
        const snap = await getDocs(categoriesRef);
        if (!snap.empty) {
          localStorage.setItem('migrated_' + user.uid, 'true');
          return;
        }

        const localTasksStr = localStorage.getItem('tasks');
        const localTasks = localTasksStr ? JSON.parse(localTasksStr) : [];
        const localCatsStr = localStorage.getItem('categories');
        let localCats = localCatsStr ? JSON.parse(localCatsStr) : [
            { id: '1', name: 'Allgemein', color: '#6366f1' },
            { id: '2', name: 'Gesundheit', color: '#10b981' },
            { id: '3', name: 'Lernen', color: '#ec4899' }
        ];

        const batch = writeBatch(db);
        localTasks.forEach(t => batch.set(doc(db, 'users', user.uid, 'tasks', t.id), t));
        localCats.forEach(c => batch.set(doc(db, 'users', user.uid, 'categories', c.id), c));
        await batch.commit();
        localStorage.setItem('migrated_' + user.uid, 'true');
      } catch (err) {
        console.error("Migration failed:", err);
      }
    };
    
    migrateLocalData();

    return () => {
      unsubscribeUserProfile();
      unsubscribeUsers();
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
  }, [user]);

  const getTodayDateString = (task = null) => {
    let effectiveResetHour = resetHour;
    if (task && task.isShared && task.members && allUsersDB.length > 0) {
      let maxHour = resetHour;
      task.members.forEach(memberId => {
        const memberUser = allUsersDB.find(u => u.uid === memberId);
        if (memberUser && memberUser.resetHour !== undefined) {
          if (memberUser.resetHour > maxHour) {
            maxHour = memberUser.resetHour;
          }
        }
      });
      effectiveResetHour = maxHour;
    }
    return format(subHours(new Date(), effectiveResetHour), 'yyyy-MM-dd');
  };

  // Auto-reset subtasks for a new day
  useEffect(() => {
    if (tasks.length === 0 || isLoading || vacationMode) return;
    let hasChanges = false;
    const updatedTasks = tasks.map(task => {
      const today = getTodayDateString(task);
      if (task.type !== 'general' && task.subTasks && task.subTasks.length > 0) {
        if (!(task.completedDates || []).includes(today) && task.lastResetDate !== today) {
          const needsReset = task.subTasks.some(st => st.completed);
          if (needsReset) {
            hasChanges = true;
            return {
              ...task,
              subTasks: task.subTasks.map(st => ({ ...st, completed: false })),
              lastResetDate: today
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
          if (original && (original.lastResetDate !== t.lastResetDate || JSON.stringify(original.subTasks) !== JSON.stringify(t.subTasks))) {
            const ref = t.isShared 
              ? doc(db, 'shared_tasks', t.id) 
              : doc(db, 'users', user.uid, 'tasks', t.id);
            batch.update(ref, { subTasks: t.subTasks, lastResetDate: t.lastResetDate });
          }
        });
        batch.commit().catch(err => console.error("Auto-reset error:", err));
      }
    }
  }, [tasks, isLoading, user]);

  const saveTaskToFirestore = async (taskData) => {
    if (!user) return;
    if (taskData.isShared) {
      await setDoc(doc(db, 'shared_tasks', taskData.id), taskData);
    } else {
      await setDoc(doc(db, 'users', user.uid, 'tasks', taskData.id), taskData);
    }
  };

  const deleteTaskFromFirestore = async (taskId, isShared = false) => {
    if (!user) return;
    if (isShared) {
      await deleteDoc(doc(db, 'shared_tasks', taskId));
    } else {
      await deleteDoc(doc(db, 'users', user.uid, 'tasks', taskId));
    }
  };

  const addTask = async (taskData) => {
    const newTask = {
      id: uuidv4(),
      title: taskData.title,
      categoryId: taskData.categoryId || '1',
      type: taskData.type || 'general',
      targetCount: taskData.targetCount || 1,
      specificDays: taskData.specificDays || [],
      hasTimer: false,
      subTasks: taskData.subTasks || [],
      completedDates: [],
      timerLogs: [],
      averageSpeed: null,
      isPaused: taskData.isPaused || false,
      createdAt: new Date().toISOString(),
      order: Date.now(),
      isShared: taskData.isShared || false,
      members: taskData.members || []
    };
    
    if (!user) {
      if (!newTask.isShared) {
        setPersonalTasks([...personalTasks, newTask]);
      }
    }
    await saveTaskToFirestore(newTask);
  };

  const updateTask = async (id, updates) => {
    const currentTasks = tasksRef.current;
    const task = currentTasks.find(t => t.id === id);
    if (!task) return;
    const updatedTask = { ...task, ...updates };
    if (!user && !updatedTask.isShared) {
      setPersonalTasks(prev => prev.map(t => t.id === id ? updatedTask : t));
    }
    
    if (task.isShared !== updatedTask.isShared) {
      await deleteTaskFromFirestore(task.id, task.isShared);
    }
    
    await saveTaskToFirestore(updatedTask);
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
      await batch.commit();
    }
  };

  const resetTaskStatistics = async () => {
    try {
      if (!user) {
        const updatedTasks = personalTasks.map(t => ({ 
          ...t, 
          completedDates: [], 
          completedByMap: {}, 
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
            timerLogs: [], 
            createdAt: new Date().toISOString(),
            subTasks: (t.subTasks || []).map(st => ({ ...st, completed: false, completedBy: null })) 
          }, { merge: true });
        });
        await batch.commit();
        alert('Statistiken erfolgreich zurückgesetzt!');
      }
    } catch (error) {
      console.error("Fehler beim Zurücksetzen der Statistiken:", error);
      alert('Fehler beim Zurücksetzen: ' + error.message);
    }
  };

  const deleteTask = async (taskId) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;
    
    if (!user && !task.isShared) {
      setPersonalTasks(personalTasks.filter(t => t.id !== taskId));
    }
    await deleteTaskFromFirestore(taskId, task.isShared);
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
    
    if (task.type === 'general') {
      if (allCompleted) { await deleteTask(taskId); return; }
    } else {
      const isMainCompletedToday = (task.completedDates || []).includes(today);
      if (allCompleted && !isMainCompletedToday) {
        updatedCompletedDates.push(today);
        newCompletedByMap[today] = myName;
      }
      else if (!allCompleted && isMainCompletedToday) {
        updatedCompletedDates = updatedCompletedDates.filter(d => d !== today);
        delete newCompletedByMap[today];
      }
    }
    const updatedTask = { ...task, subTasks: updatedSubTasks, completedDates: updatedCompletedDates, completedByMap: newCompletedByMap };
    if (!user && !task.isShared) {
      setPersonalTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
    }
    await saveTaskToFirestore(updatedTask);
  };

  // Keep a ref of tasks to prevent stale closures in async functions like onUndo
  const tasksRef = useRef(tasks);
  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  const [snackbarInfo, setSnackbarInfo] = useState({ open: false, message: '', onUndo: null });

  const showSnackbar = (message, onUndo) => setSnackbarInfo({ open: true, message, onUndo });
  const closeSnackbar = () => setSnackbarInfo(prev => ({ ...prev, open: false }));

  const playDing = () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        // Fallback vibration here just in case
        navigator.vibrate([60, 40, 60]);
      }
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      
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
        osc.start(startTime);
        osc.stop(startTime + duration);
      };

      const now = ctx.currentTime;
      // Duolingo-style warm satisfying chime (G4 -> C5 with some triangle texture for a "marimba" feel)
      playTone(392.00, now, 0.12, 1.5, 'sine');
      playTone(392.00, now, 0.12, 0.6, 'triangle');
      
      playTone(523.25, now + 0.1, 0.5, 1.5, 'sine');
      playTone(523.25, now + 0.1, 0.5, 0.6, 'triangle');
    } catch(e) {
      console.warn('Audio/Vibration feedback failed', e);
    }
  };

  const toggleTaskCompletion = async (taskId, date = null) => {
    // Use tasksRef to always get the latest state
    const currentTasks = tasksRef.current;
    const task = currentTasks.find(t => t.id === taskId);
    if (!task) return;
    const effectiveDate = date || getTodayDateString(task);
    
    if (task.type === 'general') { 
      playDing();
      await deleteTask(taskId); 
      showSnackbar('Aufgabe erledigt!', async () => {
        if (!user && !task.isShared) setPersonalTasks(prev => [...prev, task]);
        await saveTaskToFirestore(task);
      });
      import('canvas-confetti').then(confetti => {
        confetti.default({ particleCount: 80, spread: 60, origin: { y: 0.8 }, zIndex: 9999 });
      });
      if (task.isShared && task.members && user) {
        const otherMembers = task.members.filter(m => m !== user.uid);
        if (otherMembers.length > 0) {
          fetch('/api/notify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userIds: otherMembers,
              title: "Aufgabe erledigt",
              body: `${userDisplayName || user.email || 'Jemand'} hat die Aufgabe "${task.name}" abgeschlossen.`
            })
          }).catch(err => console.error(err));
        }
      }
      return; 
    }
    
    const myName = userDisplayName || user?.email || 'Unbekannt';
    const isCompletedOnDate = (task.completedDates || []).includes(effectiveDate);
    const newCompletedDates = isCompletedOnDate ? (task.completedDates || []).filter(d => d !== effectiveDate) : [...(task.completedDates || []), effectiveDate];
    
    const newCompletedByMap = { ...(task.completedByMap || {}) };
    if (!isCompletedOnDate) {
      playDing();
      newCompletedByMap[effectiveDate] = myName;
    } else {
      delete newCompletedByMap[effectiveDate];
    }
    
    const updatedTask = { ...task, completedDates: newCompletedDates, completedByMap: newCompletedByMap };
    
    if (!user && !task.isShared) {
      setPersonalTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
    }
    await saveTaskToFirestore(updatedTask);

    if (!isCompletedOnDate) {
      // Create a fresh reference for the undo action
      const undoAction = async () => {
        const latestTasks = tasksRef.current;
        const currentTaskState = latestTasks.find(t => t.id === taskId);
        if (currentTaskState) {
          const undoDates = (currentTaskState.completedDates || []).filter(d => d !== effectiveDate);
          const undoMap = { ...(currentTaskState.completedByMap || {}) };
          delete undoMap[effectiveDate];
          const revertedTask = { ...currentTaskState, completedDates: undoDates, completedByMap: undoMap };
          if (!user && !currentTaskState.isShared) {
            setPersonalTasks(prev => prev.map(t => t.id === taskId ? revertedTask : t));
          }
          await saveTaskToFirestore(revertedTask);
        }
      };
      showSnackbar('Aufgabe erledigt!', undoAction);
      import('canvas-confetti').then(confetti => {
        confetti.default({ particleCount: 80, spread: 60, origin: { y: 0.8 }, zIndex: 9999 });
      });

      if (task.isShared && task.members && user) {
        const otherMembers = task.members.filter(m => m !== user.uid);
        if (otherMembers.length > 0) {
          fetch('/api/notify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userIds: otherMembers,
              title: "Aufgabe erledigt",
              body: `${myName} hat die Aufgabe "${task.name}" abgeschlossen.`
            })
          }).catch(err => console.error("Error sending notification:", err));
        }
      }
    }
  };

  const addCategory = async (name, color) => {
    const newCat = { id: uuidv4(), name, color, order: categories.length * 1000 };
    if (!user) setCategories([...categories, newCat]);
    if (user) await setDoc(doc(db, 'users', user.uid, 'categories', newCat.id), newCat);
  };

  const updateCategory = async (id, name, color) => {
    const cat = categories.find(c => c.id === id);
    if (!cat) return;
    const updated = { ...cat, name, color };
    if (!user) setCategories(categories.map(c => c.id === id ? updated : c));
    if (user) await setDoc(doc(db, 'users', user.uid, 'categories', id), updated);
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
      await batch.commit();
    }
  };

  const deleteCategory = async (id) => {
    const fallbackCategory = categories.find(c => c.id !== id);
    if (!fallbackCategory) return;
    const tasksToUpdate = tasks.filter(t => t.categoryId === id);
    for (const t of tasksToUpdate) await updateTask(t.id, { categoryId: fallbackCategory.id });
    if (!user) setCategories(categories.filter(c => c.id !== id));
    if (user) await deleteDoc(doc(db, 'users', user.uid, 'categories', id));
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
    if (!user) setReadingSessions([...readingSessions, newSession]);
    if (user) await setDoc(doc(db, 'users', user.uid, 'readingSessions', newSession.id), newSession);

    // Buch automatisch auf „Gelesen“ setzen, wenn die letzte Seite erreicht wurde
    const endPage = newSession.endedOnPage || 0;
    const sessionBook = bookId ? books.find(b => b.id === bookId) : null;
    if (sessionBook && endPage > 0) {
      const langs = normalizeLanguages(sessionBook);
      const code = normalizedLang && langs.includes(normalizedLang) ? normalizedLang : langs[0];
      if (code) {
        const ed = (sessionBook.languageEditions || {})[code] || {};
        const total = Number(ed.totalPages || sessionBook.totalPages) || 0;
        const alreadyDone = ed.completed !== undefined ? !!ed.completed : (langs[0] === code && !!sessionBook.completed);
        if (total > 0 && endPage >= total && !alreadyDone) {
          await updateBookEdition(bookId, code, { completed: true, planned: false });
        }
      }
    }
  };

  const deleteReadingSession = async (id) => {
    if (!user) setReadingSessions(readingSessions.filter(s => s.id !== id));
    if (user) await deleteDoc(doc(db, 'users', user.uid, 'readingSessions', id));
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

    if (!user) setReadingSessions(readingSessions.map(s => s.id === id ? updatedSession : s));
    if (user) await setDoc(doc(db, 'users', user.uid, 'readingSessions', id), updatedSession);
  };

  const assignBookToUnassignedSessions = async (bookId) => {
    const sessionsToUpdate = readingSessions.filter(s => !s.bookId || !books.some(b => b.id === s.bookId));
    if (sessionsToUpdate.length === 0) return;

    if (!user) {
      setReadingSessions(readingSessions.map(s => {
        if (!s.bookId || !books.some(b => b.id === s.bookId)) return { ...s, bookId };
        return s;
      }));
    } else {
      const batch = writeBatch(db);
      sessionsToUpdate.forEach(s => {
        const ref = doc(db, 'users', user.uid, 'readingSessions', s.id);
        batch.update(ref, { bookId });
      });
      await batch.commit();
      // local state will update via listener
    }
  };

  const addBook = async (name, author, series, wordsPerPage, seriesNumber, universe, totalPages, coverUrl = null, rating = null, notes = '', languages = [], languageEditions = undefined, categories = [], tags = [], planned = false) => {
    const parsedRating = rating !== null && rating !== '' && rating !== undefined ? parseInt(rating, 10) : null;
    const cleanRating = parsedRating && parsedRating >= 1 && parsedRating <= 10 ? parsedRating : null;
    const cleanNotes = (notes || '').trim();
    const cleanPages = totalPages ? parseInt(totalPages, 10) : null;
    const isPlanned = !!planned;
    const normalizedLangs = normalizeLanguages(languages);
    const normalizedEditions = normalizeLanguageEditions(
      normalizedLangs,
      languageEditions || {},
      coverUrl || null,
      false,
      cleanRating,
      cleanNotes,
      cleanPages,
      isPlanned
    );
    const primaryCover = coverUrl || (normalizedLangs.length > 0 ? normalizedEditions[normalizedLangs[0]]?.coverUrl || null : null);
    const normalizedCats = normalizeCategories(categories);
    const normalizedTags = normalizeTags(tags);
    const newBook = {
      id: uuidv4(),
      name,
      author: author || '',
      series: series || '',
      completed: false,
      planned: isPlanned,
      wordsPerPage: wordsPerPage ? parseInt(wordsPerPage, 10) : null,
      seriesNumber: seriesNumber ? parseInt(seriesNumber, 10) : null,
      universe: universe || '',
      totalPages: cleanPages,
      coverUrl: primaryCover,
      rating: cleanRating,
      notes: cleanNotes,
      languages: normalizedLangs,
      languageEditions: normalizedEditions,
      categories: normalizedCats,
      categoriesAutoFetched: normalizedCats.length > 0,
      tags: normalizedTags,
      tagsAutoFetched: normalizedTags.length > 0,
      frontLanguage: null,
      createdAt: new Date().toISOString()
    };
    if (!user) setBooks(prev => [...prev, newBook]);
    if (user) await setDoc(doc(db, 'users', user.uid, 'books', newBook.id), newBook);
  };

  const updateBook = async (id, name, author, series, completed, wordsPerPage, seriesNumber, universe, totalPages, coverUrl = undefined, rating = undefined, notes = undefined, languages = undefined, languageEditions = undefined, categories = undefined, tags = undefined, planned = undefined) => {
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
      languages: resolvedLangs,
      languageEditions: normalizedEditions,
      categories: resolvedCategories,
      categoriesAutoFetched: manualCategoriesTouched ? true : !!book.categoriesAutoFetched,
      tags: resolvedTags,
      tagsAutoFetched: manualTagsTouched ? true : !!book.tagsAutoFetched,
      frontLanguage: syncedFrontLang,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook);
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
    if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true });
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
      if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true });
      return;
    }

    const updatedBook = {
      ...book,
      rating: cleanRating,
      notes: cleanNotes,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true });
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
    if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true });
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
    if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true });
  };

  const updateBookPlanned = async (id, planned, langCode = null) => {
    const book = books.find(b => b.id === id);
    if (!book) return;
    const isPlanned = !!planned;
    if (langCode) {
      await updateBookEdition(id, langCode, { planned: isPlanned, completed: false });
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
      if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true });
      return;
    }
    const updatedBook = {
      ...book,
      planned: isPlanned,
      completed: isPlanned ? false : !!book.completed,
    };
    if (!user) setBooks(prev => prev.map(b => b.id === id ? updatedBook : b));
    if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true });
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
    if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true });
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
    if (user) await setDoc(doc(db, 'users', user.uid, 'books', id), updatedBook, { merge: true });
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
    await batch.commit();
  };

  const renameAuthor = async (oldName, newName) => {
    const booksToUpdate = books.filter(b => b.author === oldName);
    if (!user) {
      setBooks(books.map(b => b.author === oldName ? { ...b, author: newName } : b));
    } else {
      const batch = writeBatch(db);
      booksToUpdate.forEach(b => {
        const ref = doc(db, 'users', user.uid, 'books', b.id);
        batch.update(ref, { author: newName });
      });
      await batch.commit();
    }
  };

  const deleteAuthor = async (oldName) => {
    await renameAuthor(oldName, '');
  };

  const renameSeries = async (oldName, newName) => {
    const booksToUpdate = books.filter(b => b.series === oldName);
    if (!user) {
      setBooks(books.map(b => b.series === oldName ? { ...b, series: newName } : b));
    } else {
      const batch = writeBatch(db);
      booksToUpdate.forEach(b => {
        const ref = doc(db, 'users', user.uid, 'books', b.id);
        batch.update(ref, { series: newName });
      });
      await batch.commit();
    }
  };

  const deleteSeries = async (oldName) => {
    await renameSeries(oldName, '');
  };

  const deleteBook = async (id) => {
    if (!user) setBooks(books.filter(b => b.id !== id));
    if (user) await deleteDoc(doc(db, 'users', user.uid, 'books', id));
  };

  const saveCalorieLog = async (difference, date = getTodayDateString()) => {
    const newLog = { id: date, date, difference: parseInt(difference, 10) || 0 };
    if (!user) {
      const exists = calorieLogs.find(l => l.date === date);
      if (exists) setCalorieLogs(calorieLogs.map(l => l.date === date ? { ...l, difference: newLog.difference } : l));
      else setCalorieLogs([...calorieLogs, newLog]);
    }
    if (user) await setDoc(doc(db, 'users', user.uid, 'calorieLogs', date), newLog);
  };

  const deleteCalorieLog = async (date) => {
    if (!user) setCalorieLogs(calorieLogs.filter(l => l.date !== date));
    if (user) await deleteDoc(doc(db, 'users', user.uid, 'calorieLogs', date));
  };

  const updateCalorieGoal = async (goal) => {
    setCalorieGoal(goal);
    if (user) await setDoc(doc(db, 'users', user.uid, 'settings', 'general'), { calorieGoal: goal }, { merge: true });
  };

  const saveSettings = async (newTheme, newAccentColor, newShoppingListId, newPinned, newDashboardOrder, newPastReviewOrder, newResetHour, newEnableReadingFeature) => {
    if (newTheme) setTheme(newTheme);
    if (newAccentColor) setAccentColor(newAccentColor);
    if (newShoppingListId !== undefined) setShoppingListId(newShoppingListId);
    if (newPinned) setPinnedNavItems(newPinned);
    if (newDashboardOrder) setDashboardOrder(newDashboardOrder);
    if (newPastReviewOrder) setPastReviewOrder(newPastReviewOrder);
    if (newResetHour !== undefined) {
      setResetHour(newResetHour);
      if (user) {
        await setDoc(doc(db, 'users', user.uid), { resetHour: newResetHour }, { merge: true });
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

    if (user) await setDoc(doc(db, 'users', user.uid, 'settings', 'general'), payload, { merge: true });
  };

  const saveVacationMode = async (mode) => {
    setVacationMode(mode);
    if (user) {
      await setDoc(doc(db, 'users', user.uid, 'settings', 'general'), { vacationMode: mode }, { merge: true });
    }
  };

  const saveTaskColumns = async (cols) => {
    const validCols = cols === 2 ? 2 : 1;
    setTaskColumns(validCols);
    localStorage.setItem('taskColumns', String(validCols));
    if (user) {
      await setDoc(doc(db, 'users', user.uid, 'settings', 'general'), { taskColumns: validCols }, { merge: true });
    }
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.setProperty('--accent-primary', accentColor);
  }, [theme, accentColor]);

  const forceSync = async () => {
    if (!user) return;
    try {
      const batch = writeBatch(db);
      tasks.forEach(t => batch.set(doc(db, 'users', user.uid, 'tasks', t.id), t));
      categories.forEach(c => batch.set(doc(db, 'users', user.uid, 'categories', c.id), c));
      await batch.commit();
      alert("Erfolgreich synchronisiert!");
    } catch (err) {
      alert("Fehler beim Sync: " + err.message);
    }
  };

  const acceptTaskInvitation = async (taskId) => {
    try {
      const taskRef = doc(db, 'shared_tasks', taskId);
      await setDoc(taskRef, {
        members: arrayUnion(user.uid),
        pendingMembers: arrayRemove(user.uid)
      }, { merge: true });
    } catch (err) {
      console.error(err);
    }
  };

  const rejectTaskInvitation = async (taskId) => {
    try {
      const taskRef = doc(db, 'shared_tasks', taskId);
      await setDoc(taskRef, {
        pendingMembers: arrayRemove(user.uid)
      }, { merge: true });
    } catch (err) {
      console.error(err);
    }
  };

  const acceptListInvitation = async (listId) => {
    try {
      const listRef = doc(db, 'shared_lists', listId);
      await setDoc(listRef, {
        members: arrayUnion(user.uid),
        pendingMembers: arrayRemove(user.uid)
      }, { merge: true });
    } catch (err) {
      console.error(err);
    }
  };

  const rejectListInvitation = async (listId) => {
    try {
      const listRef = doc(db, 'shared_lists', listId);
      await setDoc(listRef, {
        pendingMembers: arrayRemove(user.uid)
      }, { merge: true });
    } catch (err) {
      console.error(err);
    }
  };

  const [pendingWidgetFinish, setPendingWidgetFinish] = useState(null);
  const [widgetSelectedBookId, setWidgetSelectedBookId] = useState('');

  const clearPendingWidgetFinish = async () => {
    setPendingWidgetFinish(null);
    await clearNativePendingFinish();
  };

  // Sync open tasks for today to Compact Tasks Android Widget
  useEffect(() => {
    const today = getTodayDateString();
    const todayDayOfWeek = subHours(new Date(), resetHour || 3).getDay();
    const openTodayTasks = tasks
      .filter((t) => {
        const isDone = t.type === 'general'
          ? (t.completedDates || []).length > 0
          : (t.completedDates || []).includes(today);
        if (isDone) return false;
        if (t.type === 'specific-days' && Array.isArray(t.specificDays) && !t.specificDays.includes(todayDayOfWeek)) {
          return false;
        }
        return true;
      })
      .map((t) => {
        const cat = categories.find((c) => c.id === t.categoryId);
        return {
          id: t.id,
          title: t.title,
          categoryColor: cat?.color || '#A8C7FA',
        };
      });
    syncNativeTasks(openTodayTasks);
  }, [personalTasks, sharedTasks, categories, resetHour]);

  // Sync active books to Reading Timer Android Widget
  useEffect(() => {
    syncNativeBooks(books, widgetSelectedBookId);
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

    const storageKey = 'autoGenreTagsEnrichV2';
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
      return needsCats || needsTags;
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
            const { categories: inferredCats, tags: inferredTags } = await fetchBookGenresAndTags(
              book.name,
              book.author || '',
              primaryLang
            );
            if (!isMountedRef.current) break;

            const needsCats = normalizeCategories(book).length === 0 && !book.categoriesAutoFetched;
            const needsTags = normalizeTags(book).length === 0 && !book.tagsAutoFetched;
            const patch = {};
            if (needsCats && inferredCats.length > 0) {
              patch.categories = inferredCats;
              patch.categoriesAutoFetched = true;
            }
            if (needsTags && inferredTags.length > 0) {
              patch.tags = inferredTags;
              patch.tagsAutoFetched = true;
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
                    return Object.keys(safePatch).length > 0 ? { ...b, ...safePatch } : b;
                  })
                );
              } else {
                await setDoc(doc(db, 'users', uid, 'books', book.id), patch, { merge: true });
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
    const pullNativeState = async () => {
      const state = await getNativePendingState();
      if (!state) return;
      if (state.selectedBookId) {
        setWidgetSelectedBookId(state.selectedBookId);
      }
      if (state.pendingFinish) {
        setTimerRunning(false);
        setTimerSeconds(state.pendingFinishSeconds || 0);
        setPendingWidgetFinish({
          seconds: state.pendingFinishSeconds || 0,
          bookId: state.pendingFinishBookId || state.selectedBookId || '',
        });
      } else if (state.timerRunning || state.elapsedSeconds > 0) {
        setTimerRunning(!!state.timerRunning);
        setTimerSeconds(state.elapsedSeconds || 0);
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
  }, []);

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
      await setDoc(
        doc(db, 'users', user.uid, 'settings', 'general'),
        { readingGoalBooksPerYear: cleanBooks, readingGoalMinutesPerDay: cleanMins },
        { merge: true }
      );
    }
  };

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
      isLoading,
      snackbarInfo,
      closeSnackbar,
      timerRunning,
      setTimerRunning,
      timerSeconds,
      setTimerSeconds,
      pendingWidgetFinish,
      clearPendingWidgetFinish,
      widgetSelectedBookId,
      setWidgetSelectedBookId,
      allUsersDB,
      resetHour,
      vacationMode,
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
      readingGoalBooksPerYear,
      readingGoalMinutesPerDay,
      saveReadingGoals
    }}>
      {children}
    </TaskContext.Provider>
  );
};
