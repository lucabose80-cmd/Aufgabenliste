import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, commitFirestoreWrite } from '../firebase';

// Other users' private data (users/{uid}) is not readable. What others may see:
// - profiles/{uid}: display name + reset hour, for people who already know the uid
// - emailIndex/{email}: exact e-mail address -> uid, to invite someone new
// People invited once are remembered in the own users/{uid}/contacts.

export const normalizeEmail = (value) => String(value || '').trim().toLowerCase();

export const publishEmailEntry = (user) => {
  const email = normalizeEmail(user?.email);
  if (!email || email.includes('/')) return;
  commitFirestoreWrite(setDoc(doc(db, 'emailIndex', email), { uid: user.uid }));
};

export const buildProfile = (user, userData) => {
  const name = String(userData?.displayName || user.displayName || normalizeEmail(user.email).split('@')[0] || '').trim();
  const hour = Math.round(Number(userData?.resetHour));
  return {
    displayName: name.slice(0, 80),
    ...(userData?.resetHour != null && hour >= 0 && hour <= 23 ? { resetHour: hour } : {}),
  };
};

export const publishProfile = (uid, profile) => {
  commitFirestoreWrite(setDoc(doc(db, 'profiles', uid), { ...profile, updatedAt: new Date().toISOString() }));
};

export const subscribeProfile = (uid, onData) =>
  onSnapshot(
    doc(db, 'profiles', uid),
    (snap) => onData(snap.exists() ? snap.data() : null),
    (err) => console.warn('Firestore snapshot warning (profile):', err)
  );

export const addContactByEmail = async (user, rawEmail) => {
  const email = normalizeEmail(rawEmail);
  if (!/^[^\s@/]+@[^\s@/]+$/.test(email)) {
    return { ok: false, error: 'Bitte eine gültige E-Mail-Adresse eingeben.' };
  }
  if (email === normalizeEmail(user.email)) {
    return { ok: false, error: 'Das ist deine eigene E-Mail-Adresse.' };
  }
  try {
    const snap = await getDoc(doc(db, 'emailIndex', email));
    const uid = snap.data()?.uid;
    if (!uid) {
      return { ok: false, error: 'Kein Konto gefunden. Die Person muss die aktuelle App-Version einmal geöffnet haben.' };
    }
    commitFirestoreWrite(setDoc(doc(db, 'users', user.uid, 'contacts', uid), { uid, email }));
    return { ok: true, uid };
  } catch (err) {
    console.warn('E-Mail-Suche fehlgeschlagen:', err);
    return { ok: false, error: 'Suche nicht möglich. Bitte prüfe deine Internetverbindung.' };
  }
};
