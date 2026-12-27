import { createHash, timingSafeEqual } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const getBearer = (req) => {
  const header = String(req.headers?.authorization || '');
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
};

// Signed-in Firebase user behind the request, or null.
export const getCaller = async (req) => {
  const idToken = getBearer(req);
  if (!idToken) return null;
  try {
    return await getAuth().verifyIdToken(idToken);
  } catch (err) {
    console.warn('Rejected ID token:', err?.code || 'unknown');
    return null;
  }
};

const sha256 = (value) => createHash('sha256').update(value).digest();

// Without a configured CRON_SECRET every request is refused.
export const hasCronSecret = (req) => {
  const secret = process.env.CRON_SECRET;
  const given = getBearer(req);
  if (!secret || !given) return false;
  return timingSafeEqual(sha256(given), sha256(secret));
};

export const isValidDocId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);

export const shorten = (value, max = 120) => {
  const text = String(value || '').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

export const getDisplayName = async (caller) => {
  const snap = await getFirestore().collection('users').doc(caller.uid).get();
  return shorten(snap.data()?.displayName || caller.name || caller.email || 'Jemand', 80);
};
