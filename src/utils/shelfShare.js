import { db } from '../firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { isNativeAndroid } from './nativeBridge';
import { normalizeLanguages, normalizeLanguageEditions } from './bookLanguages';
import { normalizeCategories, normalizeTags } from './bookCategories';

export const PRODUCTION_APP_ORIGIN = 'https://aufgabenliste-beta.vercel.app';

export const getPublicAppOrigin = () => {
  try {
    if (isNativeAndroid()) return PRODUCTION_APP_ORIGIN;
    if (typeof window !== 'undefined' && window.location?.origin) {
      const { hostname, origin } = window.location;
      if (hostname === '127.0.0.1' || hostname === 'localhost') {
        return origin;
      }
      return PRODUCTION_APP_ORIGIN;
    }
  } catch {
    // ignore
  }
  return PRODUCTION_APP_ORIGIN;
};

export const getApiOrigin = () => {
  try {
    if (isNativeAndroid()) return PRODUCTION_APP_ORIGIN;
    if (typeof window !== 'undefined' && window.location?.hostname) {
      const { hostname, origin } = window.location;
      if (hostname !== '127.0.0.1' && hostname !== 'localhost') {
        return origin;
      }
    }
  } catch {
    // ignore
  }
  return PRODUCTION_APP_ORIGIN;
};

const safeHttpUrl = (val) => {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed.slice(0, 500) : null;
};

export const sanitizeBookForShare = (book, options = {}) => {
  if (!book || typeof book !== 'object') return null;
  const {
    showRatings = true,
    showNotes = false,
    showAvailability = true,
    showDescriptions = true,
  } = options;

  const langs = normalizeLanguages(book);
  const editions = book.languageEditions && typeof book.languageEditions === 'object'
    ? normalizeLanguageEditions(
        langs,
        book.languageEditions,
        book.coverUrl || null,
        Boolean(book.completed),
        book.rating ?? null,
        book.notes || '',
        book.totalPages ?? null,
        Boolean(book.planned)
      )
    : {};

  const primaryEd = langs.length > 0 ? editions[langs[0]] : null;
  const coverUrl = safeHttpUrl(primaryEd?.coverUrl || book.coverUrl);
  const ratingVal = showRatings ? (primaryEd?.rating ?? book.rating ?? null) : null;
  const notesVal = showNotes ? String(primaryEd?.notes ?? book.notes ?? '').trim().slice(0, 600) : '';
  const descriptionVal = showDescriptions ? String(book.description || '').trim().slice(0, 1200) : '';
  const totalPages = Number(primaryEd?.totalPages || book.totalPages) || null;
  const isLent = showAvailability ? Boolean(typeof book.lentTo === 'string' && book.lentTo.trim()) : false;

  // Notice: lentTo (borrower name), lentNote, loanHistory, and ownerUid are strictly omitted.
  return {
    id: String(book.id || '').slice(0, 80),
    name: String(book.name || 'Unbekanntes Buch').trim().slice(0, 140),
    author: String(book.author || '').trim().slice(0, 100),
    series: String(book.series || '').trim().slice(0, 100),
    seriesNumber: book.seriesNumber ? Number(book.seriesNumber) : null,
    universe: String(book.universe || '').trim().slice(0, 100),
    coverUrl,
    languages: langs,
    categories: normalizeCategories(book).slice(0, 5),
    tags: normalizeTags(book).slice(0, 8),
    totalPages: totalPages && totalPages > 0 ? totalPages : null,
    ownedPhysical: Boolean(book.ownedPhysical),
    physicalFormat: book.ownedPhysical ? String(book.physicalFormat || '').slice(0, 40) : '',
    rating: ratingVal && ratingVal >= 1 && ratingVal <= 10 ? Number(ratingVal) : null,
    notes: notesVal,
    description: descriptionVal,
    isLent,
  };
};

const toBase64Url = (str) => {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (b64) => {
  let normalized = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/');
  while (normalized.length % 4 !== 0) normalized += '=';
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
};

export const encodeStatelessShare = (payload) => {
  const rawBooks = Array.isArray(payload?.books) ? payload.books.slice(0, 30) : [];
  const compactListLen = rawBooks.length;
  const descLimit = compactListLen <= 10 ? 360 : 180;
  const showDescriptions = payload?.showDescriptions !== false;

  const compactBooks = rawBooks.map((b) => {
    const rawDesc = showDescriptions && b.description ? String(b.description).trim() : '';
    const shortDesc = rawDesc
      ? (rawDesc.length > descLimit ? `${rawDesc.slice(0, descLimit).trimEnd()}…` : rawDesc)
      : undefined;
    return {
      i: b.id,
      n: b.name,
      a: b.author || undefined,
      s: b.series || undefined,
      sn: b.seriesNumber || undefined,
      u: b.universe || undefined,
      c: b.coverUrl || undefined,
      p: b.totalPages || undefined,
      l: b.languages?.length ? b.languages : undefined,
      ca: b.categories?.length ? b.categories : undefined,
      tg: b.tags?.length ? b.tags : undefined,
      op: b.ownedPhysical ? 1 : undefined,
      pf: b.physicalFormat || undefined,
      r: b.rating || undefined,
      no: b.notes || undefined,
      d: shortDesc,
      il: b.isLent ? 1 : undefined,
    };
  });

  const compactPayload = {
    v: 1,
    t: String(payload?.title || 'Bücherregal').slice(0, 120),
    o: String(payload?.ownerName || '').slice(0, 60),
    m: String(payload?.message || '').slice(0, 400),
    sr: payload?.showRatings !== false ? 1 : 0,
    sn: payload?.showNotes ? 1 : 0,
    sa: payload?.showAvailability !== false ? 1 : 0,
    sd: showDescriptions ? 1 : 0,
    b: compactBooks,
  };
  return toBase64Url(JSON.stringify(compactPayload));
};

export const decodeStatelessShare = (encoded) => {
  try {
    if (!encoded || typeof encoded !== 'string' || encoded.length > 24000) return null;
    const raw = JSON.parse(fromBase64Url(encoded));
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.b)) return null;
    const showDescriptions = raw.sd !== 0;
    return {
      title: String(raw.t || 'Geteiltes Bücherregal').slice(0, 120),
      ownerName: String(raw.o || '').slice(0, 60),
      message: String(raw.m || '').slice(0, 500),
      showRatings: raw.sr !== 0,
      showNotes: raw.sn === 1,
      showAvailability: raw.sa !== 0,
      showDescriptions,
      isLive: false,
      books: raw.b
        .map((item) => ({
          id: String(item.i || Math.random().toString(36).slice(2, 10)),
          name: String(item.n || 'Unbekanntes Buch').slice(0, 140),
          author: String(item.a || '').slice(0, 100),
          series: String(item.s || '').slice(0, 100),
          seriesNumber: item.sn ? Number(item.sn) : null,
          universe: String(item.u || '').slice(0, 100),
          coverUrl: safeHttpUrl(item.c),
          totalPages: item.p ? Number(item.p) : null,
          languages: Array.isArray(item.l) ? item.l.slice(0, 5) : [],
          categories: Array.isArray(item.ca) ? item.ca.slice(0, 5) : [],
          tags: Array.isArray(item.tg) ? item.tg.slice(0, 8) : [],
          ownedPhysical: item.op === 1,
          physicalFormat: String(item.pf || '').slice(0, 40),
          rating: item.r ? Number(item.r) : null,
          notes: String(item.no || '').slice(0, 600),
          description: showDescriptions ? String(item.d || '').slice(0, 1200) : '',
          isLent: raw.sa !== 0 && item.il === 1,
        }))
        .filter((b) => Boolean(b.name)),
    };
  } catch {
    return null;
  }
};

export const generateShareId = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
};

export const selectBooksForShareMode = (books = [], mode = 'selected', selectedBookIds = []) => {
  const list = Array.isArray(books) ? books : [];
  if (mode === 'physical-available') {
    return list.filter((b) => Boolean(b.ownedPhysical) && !(typeof b.lentTo === 'string' && b.lentTo.trim()));
  }
  if (mode === 'physical-all') {
    return list.filter((b) => Boolean(b.ownedPhysical));
  }
  const idSet = new Set(Array.isArray(selectedBookIds) ? selectedBookIds : []);
  return list.filter((b) => idSet.has(b.id));
};

export const createShelfShareLink = async ({
  user = null,
  ownerName = '',
  title = 'Mein Bücherregal',
  message = '',
  mode = 'selected',
  selectedBookIds = [],
  books = [],
  showRatings = true,
  showNotes = false,
  showAvailability = true,
  showDescriptions = true,
  existingShareId = null,
}) => {
  const matchedBooks = selectBooksForShareMode(books, mode, selectedBookIds);
  const sanitizedBooks = matchedBooks
    .map((b) => sanitizeBookForShare(b, { showRatings, showNotes, showAvailability, showDescriptions }))
    .filter(Boolean);

  const previewPayload = {
    title: String(title || 'Mein Bücherregal').trim().slice(0, 120),
    ownerName: String(ownerName || '').trim().slice(0, 60),
    message: String(message || '').trim().slice(0, 500),
    mode,
    showRatings: Boolean(showRatings),
    showNotes: Boolean(showNotes),
    showAvailability: Boolean(showAvailability),
    showDescriptions: Boolean(showDescriptions),
    books: sanitizedBooks,
    updatedAt: new Date().toISOString(),
  };

  const publicOrigin = getPublicAppOrigin();
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

  if (user && isOnline) {
    const shareId = (existingShareId && /^[a-zA-Z0-9_-]{6,32}$/.test(existingShareId))
      ? existingShareId
      : generateShareId();

    const bodyPayload = {
      shareId,
      ...previewPayload,
      bookIds: sanitizedBooks.map((b) => b.id).slice(0, 300),
    };

    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`${getApiOrigin()}/api/share-shelf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(bodyPayload),
      });
      if (res.ok) {
        const data = await res.json();
        const finalId = data?.shareId || shareId;
        return {
          url: `${publicOrigin}/?shelf=${encodeURIComponent(finalId)}`,
          shareId: finalId,
          isLive: true,
          isStateless: false,
          previewPayload,
        };
      }
    } catch {
      // Fall back to direct client Firestore doc or stateless link
    }

    try {
      const firestoreDoc = {
        shareId,
        ownerUid: user.uid,
        ...previewPayload,
        bookIds: sanitizedBooks.map((b) => b.id).slice(0, 300),
      };
      await setDoc(doc(db, 'shared_shelves', shareId), firestoreDoc);
      return {
        url: `${publicOrigin}/?shelf=${encodeURIComponent(shareId)}`,
        shareId,
        isLive: true,
        isStateless: false,
        previewPayload,
      };
    } catch {
      // Fall back cleanly to stateless share link below
    }
  }

  const encoded = encodeStatelessShare(previewPayload);
  return {
    url: `${publicOrigin}/?s=${encoded}`,
    shareId: null,
    isLive: false,
    isStateless: true,
    previewPayload,
  };
};

export const loadSharedShelf = async (searchString) => {
  try {
    const params = new URLSearchParams(searchString || '');
    const statelessParam = params.get('s');
    if (statelessParam) {
      const decoded = decodeStatelessShare(statelessParam);
      if (decoded) return decoded;
    }

    const shelfId = params.get('shelf');
    if (!shelfId || !/^[a-zA-Z0-9_-]{6,32}$/.test(shelfId)) {
      return null;
    }

    try {
      const res = await fetch(`${getApiOrigin()}/api/share-shelf?id=${encodeURIComponent(shelfId)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.books)) {
          const showDescriptions = data.showDescriptions !== false;
          return {
            title: String(data.title || 'Geteiltes Bücherregal'),
            ownerName: String(data.ownerName || ''),
            message: String(data.message || ''),
            showRatings: data.showRatings !== false,
            showNotes: Boolean(data.showNotes),
            showAvailability: data.showAvailability !== false,
            showDescriptions,
            isLive: true,
            books: data.books.map((b) => sanitizeBookForShare({ ...b, lentTo: b.isLent ? 'Verliehen' : '' }, {
              showRatings: data.showRatings !== false,
              showNotes: Boolean(data.showNotes),
              showAvailability: data.showAvailability !== false,
              showDescriptions,
            })).filter(Boolean),
          };
        }
      }
    } catch {
      // Fallback to Firestore direct read (for local Vite preview)
    }

    try {
      const snap = await getDoc(doc(db, 'shared_shelves', shelfId));
      if (snap.exists()) {
        const data = snap.data();
        const showRatings = data.showRatings !== false;
        const showNotes = Boolean(data.showNotes);
        const showAvailability = data.showAvailability !== false;
        const showDescriptions = data.showDescriptions !== false;
        return {
          title: String(data.title || 'Geteiltes Bücherregal'),
          ownerName: String(data.ownerName || ''),
          message: String(data.message || ''),
          showRatings,
          showNotes,
          showAvailability,
          showDescriptions,
          isLive: true,
          books: (Array.isArray(data.books) ? data.books : [])
            .map((b) =>
              sanitizeBookForShare(
                { ...b, lentTo: b.isLent ? 'Verliehen' : '' },
                { showRatings, showNotes, showAvailability, showDescriptions }
              )
            )
            .filter(Boolean),
        };
      }
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
  return null;
};
