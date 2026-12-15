import { App } from '@capacitor/app';
import { isNativeAndroid } from './nativeBridge';

const APP_HUB_BASE = 'https://app-hub-nu-lemon.vercel.app';
const APP_ID = 'aufgabenliste';

// Optional: Nur bei nativen Änderungen (z. B. neues Widget/Plugin) auf eine bestimmte
// Mindest-Buildnummer prüfen. Auf null setzen, um immer auf die neueste APK auf App-Hub zu prüfen.
const REQUIRED_MIN_APK_CODE = null;

const LAST_CHECK_KEY = 'aufgabenliste_apk_last_check_ts';
const DISMISSED_VERSION_KEY = 'aufgabenliste_apk_dismissed_ver';
const CHECK_COOLDOWN_MS = 0; // bei jedem App-Start prüfen
const FETCH_TIMEOUT_MS = 6000;

export const getInstalledApkInfo = async () => {
  if (!isNativeAndroid()) return null;
  try {
    const info = await App.getInfo();
    return {
      version: info?.version || '',
      build: info?.build || '',
      buildCode: Number.parseInt(info?.build, 10) || 0,
    };
  } catch (e) {
    console.warn('App.getInfo failed:', e);
    return null;
  }
};

export const dismissApkUpdate = (versionKey) => {
  if (!versionKey) return;
  try {
    localStorage.setItem(DISMISSED_VERSION_KEY, String(versionKey));
  } catch {
    // ignore storage errors
  }
};

export const checkForApkUpdate = async ({ force = false } = {}) => {
  if (!isNativeAndroid()) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  if (!force) {
    try {
      const lastCheck = Number(localStorage.getItem(LAST_CHECK_KEY) || '0');
      if (CHECK_COOLDOWN_MS > 0 && lastCheck > 0 && Date.now() - lastCheck < CHECK_COOLDOWN_MS) {
        return null;
      }
    } catch {
      // ignore storage read errors
    }
  }

  const info = await getInstalledApkInfo();
  if (!info || !info.version) return null;

  if (REQUIRED_MIN_APK_CODE !== null && info.buildCode >= REQUIRED_MIN_APK_CODE) {
    return null;
  }

  const params = new URLSearchParams({
    current: info.version,
    ...(info.buildCode > 0 ? { currentCode: String(info.buildCode) } : {}),
  });

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;

  try {
    const res = await fetch(`${APP_HUB_BASE}/api/apps/${APP_ID}?${params}`, {
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return null;

    const data = await res.json();

    try {
      localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }

    const needsUpdate =
      REQUIRED_MIN_APK_CODE !== null
        ? info.buildCode < REQUIRED_MIN_APK_CODE
        : data?.updateCheck?.updateAvailable === true;

    if (!needsUpdate) return null;

    const versionKey = data.versionCode ? String(data.versionCode) : (data.latestVersion || '');
    if (!force && versionKey) {
      try {
        const dismissed = localStorage.getItem(DISMISSED_VERSION_KEY);
        if (dismissed === versionKey) return null;
      } catch {
        // ignore storage errors
      }
    }

    return {
      currentVersion: info.version,
      currentCode: info.buildCode,
      latestVersion: data.latestVersion ?? null,
      latestCode: data.versionCode ?? null,
      versionKey,
      sizeLabel: data.sizeLabel ?? null,
      updateUrl: `${APP_HUB_BASE}/update/${APP_ID}?${params}`,
      releaseNotes: data.releaseNotes ?? null,
    };
  } catch {
    return null;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};
