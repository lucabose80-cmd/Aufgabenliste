import { runTransaction } from 'firebase/firestore';
import { normalizeResetHour } from './logicalDay.js';

// Timestamp for an hour nobody has chosen yet, so it never replaces one chosen in another app.
export const UNCHOSEN_RESET_HOUR_AT = '1970-01-01T00:00:00.000Z';

const RESET_HOUR_KEY = 'resetHour';
const RESET_HOUR_AT_KEY = 'resetHourUpdatedAt';
const RESET_HOUR_OWNER_KEY = 'resetHourOwner';

/** The hour stored on this device: { hour, updatedAt, owner (uid, or '' for guest mode) }. */
export const loadLocalResetHour = () => ({
  hour: normalizeResetHour(localStorage.getItem(RESET_HOUR_KEY)),
  updatedAt: localStorage.getItem(RESET_HOUR_AT_KEY) || UNCHOSEN_RESET_HOUR_AT,
  owner: localStorage.getItem(RESET_HOUR_OWNER_KEY) || '',
});

export const saveLocalResetHour = ({ hour, updatedAt, owner }) => {
  try {
    localStorage.setItem(RESET_HOUR_KEY, String(hour));
    localStorage.setItem(RESET_HOUR_AT_KEY, updatedAt);
    localStorage.setItem(RESET_HOUR_OWNER_KEY, owner);
  } catch {
    // ignore storage errors
  }
};

/** Reads { hour, updatedAt } from a cloud document, or null when it holds no valid hour. */
export const readResetHour = (data) => {
  const hour = normalizeResetHour(data?.resetHour, null);
  if (hour === null) return null;
  return { hour, updatedAt: String(data.resetHourUpdatedAt || UNCHOSEN_RESET_HOUR_AT) };
};

/** Writes the hour unless the document already holds the same or a newer choice. Needs a connection. */
export const pushResetHourIfNewer = (db, ref, { hour, updatedAt }, extraFields = {}) =>
  runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    const remote = snap.exists() ? readResetHour(snap.data()) : null;
    if (remote && remote.updatedAt >= updatedAt) return;
    transaction.set(ref, { ...extraFields, resetHour: hour, resetHourUpdatedAt: updatedAt }, { merge: true });
  });
