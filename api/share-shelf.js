import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const ensureFirebaseAdmin = async () => {
  if (getApps().length > 0) return;

  if (process.env.FIREBASE_PRIVATE_KEY && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PROJECT_ID) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      }),
    });
    return;
  }

  // Reuse existing Firebase Admin initialization from ./shopping.js without duplicating keys
  await import('./shopping.js');
};

const VALID_SHARE_ID = /^[a-zA-Z0-9_-]{6,32}$/;

const safeHttpUrl = (val) => {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed.slice(0, 500) : null;
};

const generateShareId = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
};

const sanitizeBook = (
  raw,
  { showRatings = true, showNotes = false, showAvailability = true, showDescriptions = true } = {}
) => {
  if (!raw || typeof raw !== 'object') return null;
  const langs = Array.isArray(raw.languages)
    ? raw.languages.map((c) => String(c || '').toLowerCase().slice(0, 8)).filter(Boolean).slice(0, 5)
    : [];
  const primaryEd = langs.length > 0 && raw.languageEditions && typeof raw.languageEditions === 'object'
    ? raw.languageEditions[langs[0]]
    : null;

  const coverUrl = safeHttpUrl(primaryEd?.coverUrl || raw.coverUrl);
  const ratingRaw = showRatings ? (primaryEd?.rating ?? raw.rating ?? null) : null;
  const ratingNum = ratingRaw != null ? Number(ratingRaw) : null;
  const notesStr = showNotes ? String(primaryEd?.notes ?? raw.notes ?? '').trim().slice(0, 600) : '';
  const descriptionStr = showDescriptions ? String(raw.description || '').trim().slice(0, 1200) : '';
  const totalPagesNum = Number(primaryEd?.totalPages || raw.totalPages) || null;
  const isLent = showAvailability
    ? Boolean(raw.isLent || (typeof raw.lentTo === 'string' && raw.lentTo.trim()))
    : false;

  // Strictly whitelist public fields; never expose lentTo, lentNote, loanHistory, or ownerUid
  return {
    id: String(raw.id || '').slice(0, 80),
    name: String(raw.name || 'Unbekanntes Buch').trim().slice(0, 140),
    author: String(raw.author || '').trim().slice(0, 100),
    series: String(raw.series || '').trim().slice(0, 100),
    seriesNumber: raw.seriesNumber ? Number(raw.seriesNumber) : null,
    universe: String(raw.universe || '').trim().slice(0, 100),
    coverUrl,
    languages: langs,
    categories: Array.isArray(raw.categories)
      ? raw.categories.map((c) => String(c || '').trim().slice(0, 48)).filter(Boolean).slice(0, 5)
      : [],
    tags: Array.isArray(raw.tags)
      ? raw.tags.map((t) => String(t || '').trim().slice(0, 48)).filter(Boolean).slice(0, 8)
      : [],
    totalPages: totalPagesNum && totalPagesNum > 0 ? totalPagesNum : null,
    ownedPhysical: Boolean(raw.ownedPhysical),
    physicalFormat: raw.ownedPhysical ? String(raw.physicalFormat || '').trim().slice(0, 40) : '',
    rating: ratingNum && ratingNum >= 1 && ratingNum <= 10 ? ratingNum : null,
    notes: notesStr,
    description: descriptionStr,
    isLent,
  };
};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    await ensureFirebaseAdmin();
    const db = getFirestore();

    if (req.method === 'POST') {
      const authHeader = String(req.headers.authorization || '');
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const idToken = authHeader.slice(7).trim();
      if (!idToken) {
        return res.status(401).json({ error: 'Missing token' });
      }

      const decoded = await getAuth().verifyIdToken(idToken);
      const uid = decoded.uid;

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const requestedId = typeof body.shareId === 'string' && VALID_SHARE_ID.test(body.shareId)
        ? body.shareId
        : generateShareId();

      const shareRef = db.collection('shared_shelves').doc(requestedId);
      const existingSnap = await shareRef.get();
      if (existingSnap.exists && existingSnap.data()?.ownerUid && existingSnap.data().ownerUid !== uid) {
        return res.status(403).json({ error: 'Not owner of this share link' });
      }

      const mode = ['selected', 'physical-available', 'physical-all'].includes(body.mode)
        ? body.mode
        : 'selected';
      const showRatings = body.showRatings !== false;
      const showNotes = Boolean(body.showNotes);
      const showAvailability = body.showAvailability !== false;
      const showDescriptions = body.showDescriptions !== false;

      const sanitizedBooks = (Array.isArray(body.books) ? body.books : [])
        .slice(0, 300)
        .map((b) => sanitizeBook(b, { showRatings, showNotes, showAvailability, showDescriptions }))
        .filter(Boolean);

      const cleanDoc = {
        shareId: requestedId,
        ownerUid: uid,
        ownerName: String(body.ownerName || decoded.name || '').trim().slice(0, 60),
        title: String(body.title || 'Mein Bücherregal').trim().slice(0, 120),
        message: String(body.message || '').trim().slice(0, 500),
        mode,
        showRatings,
        showNotes,
        showAvailability,
        showDescriptions,
        bookIds: (Array.isArray(body.bookIds) ? body.bookIds : sanitizedBooks.map((b) => b.id))
          .map((id) => String(id || '').slice(0, 80))
          .filter(Boolean)
          .slice(0, 300),
        books: sanitizedBooks,
        updatedAt: new Date().toISOString(),
      };

      await shareRef.set(cleanDoc);
      return res.status(200).json({
        shareId: requestedId,
        url: `https://aufgabenliste-beta.vercel.app/?shelf=${encodeURIComponent(requestedId)}`,
      });
    }

    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      const shareId = String(req.query?.id || '').trim();
      if (!VALID_SHARE_ID.test(shareId)) {
        return res.status(400).json({ error: 'Invalid share id' });
      }

      const shareSnap = await db.collection('shared_shelves').doc(shareId).get();
      if (!shareSnap.exists) {
        return res.status(404).json({ error: 'Shared shelf not found' });
      }

      const docData = shareSnap.data() || {};
      const showRatings = docData.showRatings !== false;
      const showNotes = Boolean(docData.showNotes);
      const showAvailability = docData.showAvailability !== false;
      const showDescriptions = docData.showDescriptions !== false;
      const mode = docData.mode || 'selected';
      const storedById = new Map(
        (Array.isArray(docData.books) ? docData.books : []).map((sb) => [sb?.id, sb])
      );

      let outputBooks = [];
      if (docData.ownerUid) {
        try {
          const liveBooksSnap = await db.collection('users').doc(docData.ownerUid).collection('books').get();
          const liveBooks = liveBooksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
          let filteredLive = [];
          if (mode === 'physical-all') {
            filteredLive = liveBooks.filter((b) => Boolean(b.ownedPhysical));
          } else if (mode === 'physical-available') {
            filteredLive = liveBooks.filter((b) => Boolean(b.ownedPhysical) && !(typeof b.lentTo === 'string' && b.lentTo.trim()));
          } else {
            const idSet = new Set(Array.isArray(docData.bookIds) ? docData.bookIds : []);
            filteredLive = liveBooks.filter((b) => idSet.has(b.id));
          }
          if (filteredLive.length > 0 || mode === 'physical-available') {
            outputBooks = filteredLive
              .map((b) => {
                const merged = (!b.description && storedById.get(b.id)?.description)
                  ? { ...b, description: storedById.get(b.id).description }
                  : b;
                return sanitizeBook(merged, { showRatings, showNotes, showAvailability, showDescriptions });
              })
              .filter(Boolean);
          }
        } catch {
          // Fall back to stored snapshot if live read fails
        }
      }

      if (outputBooks.length === 0 && Array.isArray(docData.books)) {
        outputBooks = docData.books
          .map((b) => sanitizeBook(b, { showRatings, showNotes, showAvailability, showDescriptions }))
          .filter(Boolean);
      }

      return res.status(200).json({
        shareId: docData.shareId || shareId,
        title: String(docData.title || 'Geteiltes Bücherregal'),
        ownerName: String(docData.ownerName || ''),
        message: String(docData.message || ''),
        mode,
        showRatings,
        showNotes,
        showAvailability,
        showDescriptions,
        updatedAt: docData.updatedAt || null,
        books: outputBooks,
      });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Share shelf API error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
