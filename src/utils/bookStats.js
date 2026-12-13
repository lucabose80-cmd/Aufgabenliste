import { format } from 'date-fns';
import { getBookEditions, normalizeLanguages } from './bookLanguages';

/**
 * Builds visual edition descriptors for a single book or a grouped stack of separate books.
 * Respects user-selected `frontLanguage` if set; otherwise orders active (uncompleted, non-planned)
 * editions in FRONT, then planned, then completed, and DE first.
 */
export const buildVisualEditionsForGroup = (groupBooks) => {
  const entries = [];
  (groupBooks || []).forEach((book) => {
    const bookEds = getBookEditions(book);
    if (bookEds.length > 0) {
      bookEds.forEach((ed) => {
        entries.push({
          key: `${book.id}:${ed.code}`,
          bookId: book.id,
          book,
          langCode: ed.code,
          coverUrl: ed.coverUrl || book.coverUrl || null,
          completed: !!ed.completed,
          planned: !ed.completed && !!ed.planned,
          rating: ed.rating ?? null,
          notes: ed.notes || '',
          totalPages: ed.totalPages || book.totalPages || null,
          meta: ed.meta,
        });
      });
    } else {
      entries.push({
        key: `${book.id}:default`,
        bookId: book.id,
        book,
        langCode: null,
        coverUrl: book.coverUrl || null,
        completed: !!book.completed,
        planned: !book.completed && !!book.planned,
        rating: book.rating ?? null,
        notes: book.notes || '',
        totalPages: book.totalPages || null,
        meta: null,
      });
    }
  });

  const preferredFront = (groupBooks || []).find((b) => b.frontLanguage)?.frontLanguage || null;

  return entries.sort((a, b) => {
    if (preferredFront) {
      const aFront = a.langCode === preferredFront;
      const bFront = b.langCode === preferredFront;
      if (aFront !== bFront) return aFront ? -1 : 1;
    }
    const rank = (e) => (e.completed ? 2 : (e.planned ? 1 : 0));
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.langCode === 'de' && b.langCode !== 'de') return -1;
    if (b.langCode === 'de' && a.langCode !== 'de') return 1;
    return 0;
  });
};

export const getSessionsForBookEdition = (book, readingSessions = [], langCode = null) => {
  if (!book) return [];
  const allBookSessions = (readingSessions || []).filter((s) => s.bookId === book.id);
  const bookLangs = normalizeLanguages(book);
  if (bookLangs.length >= 2 && langCode) {
    const target = String(langCode).trim().toLowerCase();
    return allBookSessions.filter((s) =>
      s.language ? s.language.toLowerCase() === target : bookLangs[0] === target
    );
  }
  return allBookSessions;
};

export const computeBookEditionStats = (
  book,
  readingSessions = [],
  langCode = null,
  overrideTotalPages = null,
  extraSessions = []
) => {
  if (!book) return null;

  const baseList = Array.isArray(readingSessions) ? readingSessions : [];
  const mergedMap = new Map();
  baseList.forEach((s) => {
    if (s?.id) mergedMap.set(s.id, s);
  });
  (extraSessions || []).forEach((s) => {
    if (s?.id && !mergedMap.has(s.id)) mergedMap.set(s.id, s);
  });
  const allSessions = Array.from(mergedMap.values());

  const sessions = getSessionsForBookEdition(book, allSessions, langCode);
  const totalSeconds = sessions.reduce((acc, s) => acc + (s.timeSpent || 0), 0);
  const totalAmount = sessions.reduce((acc, s) => acc + (s.amount || 0), 0);
  const maxEnded = Math.max(0, ...sessions.map((s) => s.endedOnPage || 0));
  const pagesRead = maxEnded > 0 ? maxEnded : Math.round(totalAmount);

  const matchedEd = langCode
    ? getBookEditions(book).find((e) => e.code === langCode)
    : null;
  const totalPages = Number(overrideTotalPages || matchedEd?.totalPages || book.totalPages) || 0;
  const pct = totalPages > 0 ? Math.min(100, Math.round((pagesRead / totalPages) * 100)) : null;
  const remainingPages = totalPages > 0 ? Math.max(0, totalPages - pagesRead) : null;

  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const timeStr = totalSeconds > 0
    ? (h > 0 ? `${h}h ${m}m` : (m > 0 ? `${m}m` : '< 1m'))
    : null;

  const bookSpeedExact = totalSeconds > 0 && totalAmount > 0
    ? totalAmount / (totalSeconds / 3600)
    : 0;
  const bookSpeed = bookSpeedExact > 0 ? Math.round(bookSpeedExact) : null;

  const globalSeconds = allSessions.reduce((acc, s) => acc + (s.timeSpent || 0), 0);
  const globalAmount = allSessions.reduce((acc, s) => acc + (s.amount || 0), 0);
  const globalSpeed = globalSeconds > 0 && globalAmount > 0
    ? globalAmount / (globalSeconds / 3600)
    : 0;

  let speedDiffPct = null;
  let precisionStr = '';
  if (globalSpeed > 0 && bookSpeedExact > 0) {
    const diff = bookSpeedExact - globalSpeed;
    speedDiffPct = Math.round((diff / globalSpeed) * 100);
    const absPct = Math.abs(speedDiffPct);
    if (speedDiffPct > 0) {
      precisionStr = `Du warst bei diesem Buch ${absPct}% schneller als dein Durchschnitt!`;
    } else if (speedDiffPct < 0) {
      precisionStr = `Du warst bei diesem Buch ${absPct}% langsamer als dein Durchschnitt.`;
    } else {
      precisionStr = 'Deine Geschwindigkeit lag exakt im Durchschnitt!';
    }
  }

  let forecast = null;
  if (totalPages > 0 && sessions.length > 0) {
    if (pagesRead >= totalPages) {
      forecast = 'Fertig gelesen';
    } else if (globalSpeed > 0) {
      const remHours = (totalPages - pagesRead) / globalSpeed;
      const fh = Math.floor(remHours);
      const fm = Math.round((remHours - fh) * 60);
      forecast = fh > 0
        ? `Noch ca. ${fh}h ${fm}m (${totalPages - pagesRead} S.)`
        : `Noch ca. ${fm}m (${totalPages - pagesRead} S.)`;
    }
  }

  const daySet = new Set();
  const dateKeys = [];
  sessions.forEach((s) => {
    if (s.date) {
      const dayKey = String(s.date).slice(0, 10);
      daySet.add(dayKey);
      dateKeys.push(dayKey);
    }
  });
  dateKeys.sort();

  const formatShortDate = (iso) => {
    try {
      return format(new Date(`${iso}T12:00:00`), 'dd.MM.yyyy');
    } catch {
      return iso;
    }
  };

  const avgMinutesPerSession = sessions.length > 0 && totalSeconds > 0
    ? Math.max(1, Math.round((totalSeconds / sessions.length) / 60))
    : null;
  const avgPagesPerSession = sessions.length > 0 && totalAmount > 0
    ? Math.round(totalAmount / sessions.length)
    : null;

  return {
    sessions,
    sessionsCount: sessions.length,
    uniqueDaysCount: daySet.size,
    totalSeconds,
    timeStr,
    pagesRead,
    totalPages,
    remainingPages,
    pct,
    totalAmount: Math.round(totalAmount),
    bookSpeed,
    speedDiffPct,
    precisionStr,
    forecast,
    avgMinutesPerSession,
    avgPagesPerSession,
    firstDateStr: dateKeys.length > 0 ? formatShortDate(dateKeys[0]) : null,
    lastDateStr: dateKeys.length > 0 ? formatShortDate(dateKeys[dateKeys.length - 1]) : null,
  };
};
