import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTaskContext } from '../context/TaskContext';
import { messaging, db, commitFirestoreWrite } from '../firebase';
import { getToken } from 'firebase/messaging';
import { doc, setDoc } from 'firebase/firestore';
import { isNativeAndroid } from '../utils/nativeBridge';
import { buildUpcomingReminders } from '../utils/taskReminders';

const FIRED_REMINDERS_KEY = 'aufgabenliste_fired_reminders';
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

const readFiredReminders = () => {
  try {
    const raw = localStorage.getItem(FIRED_REMINDERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const cutoff = Date.now() - FORTY_EIGHT_HOURS_MS;
    const pruned = {};
    Object.entries(parsed).forEach(([id, ts]) => {
      if (typeof ts === 'number' && ts >= cutoff) {
        pruned[id] = ts;
      }
    });
    return pruned;
  } catch {
    return {};
  }
};

const markReminderFired = (id) => {
  try {
    const current = readFiredReminders();
    current[id] = Date.now();
    localStorage.setItem(FIRED_REMINDERS_KEY, JSON.stringify(current));
  } catch {
    // ignore storage errors
  }
};

const displayBrowserNotification = async (title, body, tag) => {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-64x64.png',
          tag,
          renotify: true,
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
    });
  } catch {
    // ignore browser notification restrictions
  }
};

const NotificationManager = () => {
  const { user } = useAuth();
  const { tasks, vacationMode, resetHour, showSnackbar } = useTaskContext();

  useEffect(() => {
    const requestPermissionAndGetToken = async () => {
      if (!user || !messaging || isNativeAndroid()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          const currentToken = await getToken(messaging, {
            vapidKey: 'BO7em0OjRyHX89V3Dsu023QZOA_DUoC_FoAt6bzY7mR1oVaHWo3_jnDLzOVA-wG3op4tagAdCi_zw_4pHTMtqic',
          });

          if (currentToken) {
            commitFirestoreWrite(
              setDoc(doc(db, 'users', user.uid), {
                fcmToken: currentToken,
              }, { merge: true })
            );
          }
        }
      } catch (err) {
        console.warn('FCM Token übersprungen:', err);
      }
    };

    requestPermissionAndGetToken();
  }, [user]);

  useEffect(() => {
    if (isNativeAndroid()) return undefined;

    let timerIds = [];

    const clearScheduled = () => {
      timerIds.forEach((tid) => clearTimeout(tid));
      timerIds = [];
    };

    const scheduleWebReminders = () => {
      clearScheduled();
      const nowMs = Date.now();
      const fired = readFiredReminders();
      const upcoming = buildUpcomingReminders(tasks, {
        vacationMode,
        resetHour,
        now: new Date(nowMs),
        horizonDays: 2,
        maxReminders: 25,
      });

      upcoming.forEach((rem) => {
        if (fired[rem.id]) return;
        const delayMs = rem.triggerAtMs - nowMs;
        if (delayMs < 0 || delayMs > TWELVE_HOURS_MS) return;

        const tid = setTimeout(() => {
          const latestFired = readFiredReminders();
          if (latestFired[rem.id]) return;
          markReminderFired(rem.id);
          displayBrowserNotification(rem.title, rem.body, rem.id);
          if (typeof showSnackbar === 'function') {
            showSnackbar(`${rem.title} — ${rem.body}`);
          }
        }, delayMs);

        timerIds.push(tid);
      });
    };

    scheduleWebReminders();

    const intervalId = setInterval(scheduleWebReminders, 30 * 60 * 1000);
    const handleVisibility = () => {
      if (typeof document === 'undefined' || !document.hidden) {
        scheduleWebReminders();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', scheduleWebReminders);

    return () => {
      clearScheduled();
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', scheduleWebReminders);
    };
  }, [tasks, vacationMode, resetHour, showSnackbar]);

  return null;
};

export default NotificationManager;
