import { Capacitor, registerPlugin } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import {
  isBookFullyCompleted,
  isBookPlanned,
  getPrimaryActiveLanguage,
  getBookCoverForLanguage,
} from './bookLanguages';
import { computeBookEditionStats } from './bookStats';
import { isOtaUpToDate } from './otaState';

const NativeWidgets = registerPlugin('NativeWidgets');
const OTA_MANIFEST_URL = 'https://aufgabenliste-beta.vercel.app/ota-manifest.json';
const OTA_VERSION_STORAGE_KEY = 'aufgabenliste_ota_version';
const OTA_NATIVE_STORAGE_KEY = 'aufgabenliste_ota_native_version';
const cachedCoverUriMap = new Map();
let pendingOtaCheck = null;

export const isNativeAndroid = () => {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
};

const pickLatestWidgetBook = (books = [], selectedBookId = '', readingSessions = []) => {
  const list = Array.isArray(books) ? books : [];
  if (list.length === 0) return null;

  const activeBooks = list.filter((b) => !isBookFullyCompleted(b) && !isBookPlanned(b));

  if (selectedBookId) {
    const matchedActive = activeBooks.find((b) => b.id === selectedBookId);
    if (matchedActive) return matchedActive;
  }

  const sortedSessions = [...(Array.isArray(readingSessions) ? readingSessions : [])].sort((a, b) => {
    const d = new Date(b?.date || 0) - new Date(a?.date || 0);
    if (d !== 0) return d;
    return new Date(b?.createdAt || 0) - new Date(a?.createdAt || 0);
  });

  for (const session of sortedSessions) {
    if (!session?.bookId) continue;
    const match = activeBooks.find((b) => b.id === session.bookId);
    if (match) return match;
  }

  if (activeBooks.length > 0) {
    const sortedActive = [...activeBooks].sort(
      (a, b) => new Date(b?.createdAt || 0) - new Date(a?.createdAt || 0)
    );
    return sortedActive[0];
  }

  for (const session of sortedSessions) {
    if (!session?.bookId) continue;
    const match = list.find((b) => b.id === session.bookId);
    if (match) return match;
  }

  return list[0];
};

const serializeWidgetBook = (b, readingSessions = []) => {
  const activeLang = getPrimaryActiveLanguage(b);
  const coverUrl = getBookCoverForLanguage(b, activeLang) || '';
  const stats = computeBookEditionStats(b, readingSessions, activeLang);
  return {
    id: b.id,
    name: b.name || 'Buch',
    author: b.author || '',
    coverUrl,
    pagesRead: stats?.pagesRead || 0,
    totalPages: stats?.totalPages || 0,
    pct: stats?.pct ?? null,
  };
};

export const syncNativeBooks = async (books, selectedBookId = '', readingSessions = []) => {
  if (!isNativeAndroid()) return;
  try {
    const list = Array.isArray(books) ? books : [];
    const targetBook = pickLatestWidgetBook(list, selectedBookId, readingSessions);
    const activeBooks = list.filter((b) => !isBookFullyCompleted(b) && !isBookPlanned(b));

    const orderedBooks = [];
    if (targetBook) orderedBooks.push(targetBook);
    activeBooks.forEach((b) => {
      if (!targetBook || b.id !== targetBook.id) {
        orderedBooks.push(b);
      }
    });

    const widgetPayload = orderedBooks.slice(0, 12).map((b) => serializeWidgetBook(b, readingSessions));
    const targetCoverUrl = widgetPayload[0]?.coverUrl || '';

    await NativeWidgets.syncBooks({
      booksJson: JSON.stringify(widgetPayload),
      selectedBookId: targetBook?.id || '',
      selectedCoverUrl: targetCoverUrl,
    });
  } catch (e) {
    console.warn('syncNativeBooks failed:', e);
  }
};

export const cacheNativeCovers = async (urls = []) => {
  if (!isNativeAndroid()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    const unique = Array.from(
      new Set(
        (urls || [])
          .filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u.trim()))
          .map((u) => u.trim())
      )
    );
    if (unique.length === 0) return;
    await NativeWidgets.cacheCovers({ urlsJson: JSON.stringify(unique) });
  } catch (e) {
    console.warn('cacheNativeCovers failed:', e);
  }
};

export const resolveCachedCoverSrc = async (coverUrl) => {
  if (!isNativeAndroid() || typeof coverUrl !== 'string') return null;
  const clean = coverUrl.trim();
  if (!/^https?:\/\//i.test(clean)) return null;
  if (cachedCoverUriMap.has(clean)) {
    return cachedCoverUriMap.get(clean);
  }
  try {
    const res = await NativeWidgets.getCachedCover({ url: clean });
    if (res?.localPath) {
      const uri = Capacitor.convertFileSrc(res.localPath);
      cachedCoverUriMap.set(clean, uri);
      return uri;
    }
  } catch {
    // ignore
  }
  return null;
};

export const syncNativeTasks = async (tasks, stats = {}) => {
  if (!isNativeAndroid()) return;
  try {
    const compact = (tasks || []).slice(0, 12).map((t) => ({
      id: t.id,
      title: t.title || '',
      dueTime: t.dueTime || '',
      color: t.categoryColor || '#D9825B',
    }));
    await NativeWidgets.syncTasks({
      tasksJson: JSON.stringify(compact),
      doneToday: Number.isFinite(stats?.doneToday) ? stats.doneToday : 0,
      totalToday: Number.isFinite(stats?.totalToday) ? stats.totalToday : compact.length,
    });
  } catch (e) {
    console.warn('syncNativeTasks failed:', e);
  }
};

export const syncNativeShopping = async (listName = 'Einkaufsliste', listId = '', items = []) => {
  if (!isNativeAndroid()) return;
  try {
    const compact = (Array.isArray(items) ? items : []).slice(0, 15).map((item) => ({
      id: item.id,
      text: item.text || '',
      qtyLabel: item.qtyLabel || '',
      category: item.category || 'daily',
      color: item.color || (item.category === 'general' ? '#7FA98B' : '#D9825B'),
    }));
    await NativeWidgets.syncShopping({
      listName: listName || 'Einkaufsliste',
      listId: listId || '',
      itemsJson: JSON.stringify(compact),
    });
  } catch (e) {
    console.warn('syncNativeShopping failed:', e);
  }
};

export const syncNativeReadingStats = async (stats = {}) => {
  if (!isNativeAndroid()) return;
  try {
    await NativeWidgets.syncReadingStats({
      statsJson: JSON.stringify(stats || {}),
    });
  } catch (e) {
    console.warn('syncNativeReadingStats failed:', e);
  }
};

export const syncNativeReminders = async (reminders = []) => {
  if (!isNativeAndroid()) return;
  try {
    await NativeWidgets.syncReminders({
      remindersJson: JSON.stringify(Array.isArray(reminders) ? reminders : []),
    });
  } catch (e) {
    console.warn('syncNativeReminders failed:', e);
  }
};

export const syncNativeTimer = async (running, elapsedSeconds, bookId = null) => {
  if (!isNativeAndroid()) return;
  try {
    await NativeWidgets.syncTimer({
      running: !!running,
      elapsedSeconds: Math.max(0, Math.round(elapsedSeconds || 0)),
      bookId: bookId !== undefined ? bookId : null,
    });
  } catch (e) {
    console.warn('syncNativeTimer failed:', e);
  }
};

export const getNativePendingState = async () => {
  if (!isNativeAndroid()) return null;
  try {
    return await NativeWidgets.getPendingState();
  } catch (e) {
    console.warn('getNativePendingState failed:', e);
    return null;
  }
};

export const clearNativePendingFinish = async () => {
  if (!isNativeAndroid()) return;
  try {
    await NativeWidgets.clearPendingFinish();
  } catch (e) {
    console.warn('clearNativePendingFinish failed:', e);
  }
};

export const clearNativePendingTaskCompletions = async () => {
  if (!isNativeAndroid()) return;
  try {
    await NativeWidgets.clearPendingTaskCompletions();
  } catch (e) {
    console.warn('clearNativePendingTaskCompletions failed:', e);
  }
};

export const clearNativePendingShoppingChecks = async () => {
  if (!isNativeAndroid()) return;
  try {
    await NativeWidgets.clearPendingShoppingChecks();
  } catch (e) {
    console.warn('clearNativePendingShoppingChecks failed:', e);
  }
};

export const clearNativePendingOpenTab = async () => {
  if (!isNativeAndroid()) return;
  try {
    await NativeWidgets.clearPendingOpenTab();
  } catch (e) {
    console.warn('clearNativePendingOpenTab failed:', e);
  }
};

export const requestNativeNotificationPermission = async () => {
  if (!isNativeAndroid()) return;
  try {
    await NativeWidgets.requestNotificationPermission();
  } catch (e) {
    console.warn('requestNativeNotificationPermission failed:', e);
  }
};

/** null: not Android, or an APK that is too old to know. */
export const getAlarmScreenAccess = async () => {
  if (!isNativeAndroid()) return null;
  try {
    return await NativeWidgets.getAlarmScreenAccess();
  } catch {
    return null;
  }
};

export const openAlarmScreenSettings = async (access) => {
  if (!isNativeAndroid()) return;
  try {
    await NativeWidgets.openAlarmScreenSettings({ access });
  } catch (e) {
    console.warn('openAlarmScreenSettings failed:', e);
  }
};

/** False: this APK is too old for the test alarm. */
export const startTestAlarm = async () => {
  if (!isNativeAndroid()) return false;
  try {
    await NativeWidgets.testAlarm();
    return true;
  } catch {
    return false;
  }
};

export const openExternalUrl = async (url) => {
  if (typeof url !== 'string') return false;
  const cleanUrl = url.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) return false;

  if (isNativeAndroid()) {
    try {
      await NativeWidgets.openExternalUrl({ url: cleanUrl });
      return true;
    } catch (e) {
      console.warn('Native openExternalUrl failed, falling back to window.open:', e);
    }
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(cleanUrl, '_blank', 'noopener,noreferrer');
    return true;
  }
  return false;
};

export const checkOtaUpdate = async () => {
  if (pendingOtaCheck) return pendingOtaCheck;
  pendingOtaCheck = (async () => {
    if (!isNativeAndroid()) {
      return { status: 'web', message: 'Nur in der Android-App verfügbar' };
    }
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { status: 'offline', message: 'Keine Internetverbindung' };
      }

      const res = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) {
        return { status: 'error', message: `Manifest nicht erreichbar (HTTP ${res.status})` };
      }
      const manifest = await res.json();
      if (!manifest?.version || !manifest?.url) {
        return { status: 'error', message: 'Ungültiges Update-Manifest' };
      }

      const { bundle: running, native: nativeVersion } = await CapacitorUpdater.current();
      const upToDate = isOtaUpToDate({
        manifestVersion: manifest.version,
        runningVersion: running?.version,
        nativeVersion,
        storedVersion: localStorage.getItem(OTA_VERSION_STORAGE_KEY),
        storedNativeVersion: localStorage.getItem(OTA_NATIVE_STORAGE_KEY),
      });
      if (upToDate) {
        return { status: 'up-to-date', version: manifest.version, message: 'App ist auf dem neuesten Stand' };
      }

      const bundle = await CapacitorUpdater.download({
        url: manifest.url,
        version: manifest.version,
        checksum: manifest.checksum || '',
      });

      if (bundle?.id) {
        // Queue for next cold start ONLY ('kill' delay) so Android never reloads the WebView
        // while paused/frozen in the background (which can leave touch input unresponsive on resume).
        await CapacitorUpdater.next({ id: bundle.id });
        try {
          await CapacitorUpdater.setMultiDelay({
            delayConditions: [{ kind: 'kill' }],
          });
        } catch (delayErr) {
          console.warn('setMultiDelay failed:', delayErr);
        }
        localStorage.setItem(OTA_VERSION_STORAGE_KEY, manifest.version);
        localStorage.setItem(OTA_NATIVE_STORAGE_KEY, nativeVersion);
        return {
          status: 'ready',
          version: manifest.version,
          appVersion: manifest.appVersion || null,
          size: typeof manifest.size === 'number' ? manifest.size : null,
          message: 'Update heruntergeladen und bereit',
          applyNow: async () => {
            await CapacitorUpdater.set({ id: bundle.id });
          },
        };
      }

      return { status: 'error', message: 'Bundle konnte nicht gespeichert werden' };
    } catch (e) {
      console.warn('OTA update check failed:', e);
      return { status: 'error', message: e?.message || 'Update-Prüfung fehlgeschlagen' };
    }
  })();

  try {
    return await pendingOtaCheck;
  } finally {
    pendingOtaCheck = null;
  }
};

export const notifyNativeAppResumed = async () => {
  if (!isNativeAndroid()) return;
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // ignore if already marked ready
  }
};

export const initOfflineFirstOtaUpdater = async (onUpdateDownloaded) => {
  if (!isNativeAndroid()) return;
  try {
    // Inside Capacitor native Android, assets are served locally from the APK/OTA bundle;
    // unregister any stray Workbox SW so it never caches stale chunks on https://localhost.
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((reg) => reg.unregister());
      }).catch(() => {});
    }
    await CapacitorUpdater.notifyAppReady();
    const result = await checkOtaUpdate();
    if (result.status === 'ready' && typeof onUpdateDownloaded === 'function') {
      onUpdateDownloaded(result.applyNow, result);
    }
  } catch (e) {
    console.warn('OTA init skipped:', e);
  }
};
