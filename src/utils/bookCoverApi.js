import { inferCategoriesFromApi, inferTagsFromApi } from './bookCategories';

// Fetches book cover images via Apple Books (iTunes Search API, country=de),
// Open Library Search API, and Google Books API in parallel.
// All three APIs are free, CORS-friendly, and require no API key.

const normalizeCoverUrl = (url) => {
  if (!url) return null;
  let clean = url.replace(/^http:\/\//i, 'https://');
  clean = clean.replace(/&edge=curl/gi, '');
  return clean;
};

const cleanSearchTitle = (raw) => {
  return (raw || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const fetchWithTimeout = async (url, timeoutMs = 4500) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const ENTITY_MAP = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bdquo: '„',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
};

export function cleanBookDescription(raw, maxLen = 1200) {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]*>/g, '');

  text = text
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-z]+);/gi, (match, name) => ENTITY_MAP[name.toLowerCase()] ?? match);

  text = text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (maxLen > 0 && text.length > maxLen) {
    const sliced = text.slice(0, maxLen);
    const lastSpace = sliced.lastIndexOf(' ');
    const cut = lastSpace > Math.floor(maxLen * 0.65) ? sliced.slice(0, lastSpace) : sliced;
    text = `${cut.trimEnd()}…`;
  }
  return text;
}

async function searchAppleBooks(query, country = 'de') {
  const res = await fetchWithTimeout(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=ebook&country=${country}&limit=8`
  );
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data.results)) return [];
  return data.results
    .filter((item) => item.artworkUrl100 || item.artworkUrl60)
    .map((item) => {
      const rawUrl = item.artworkUrl100 || item.artworkUrl60;
      const highRes = rawUrl.replace(/100x100bb|60x60bb/gi, '400x600bb');
      const rawGenres = Array.isArray(item.genres) ? item.genres : [];
      const description = cleanBookDescription(item.description || '');
      return {
        url: normalizeCoverUrl(highRes),
        title: item.trackName || query,
        author: item.artistName || '',
        pageCount: null,
        rawGenres,
        description,
        categories: inferCategoriesFromApi(rawGenres, description),
        tags: inferTagsFromApi(rawGenres, description),
        source: 'Apple Books',
      };
    });
}

async function searchOpenLibrary(query, requireCover = true) {
  const res = await fetchWithTimeout(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&fields=title,author_name,cover_i,number_of_pages_median,subject&limit=8`
  );
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data.docs)) return [];
  return data.docs
    .filter((doc) => !requireCover || doc.cover_i)
    .map((doc) => {
      const rawSubjects = Array.isArray(doc.subject) ? doc.subject.slice(0, 25) : [];
      return {
        url: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : null,
        title: doc.title || query,
        author: Array.isArray(doc.author_name) ? doc.author_name.join(', ') : '',
        pageCount: Number(doc.number_of_pages_median) > 0 ? Number(doc.number_of_pages_median) : null,
        rawGenres: rawSubjects,
        description: '',
        categories: inferCategoriesFromApi(rawSubjects),
        tags: inferTagsFromApi(rawSubjects),
        source: 'Open Library',
      };
    });
}

let googleBooksRateLimitedUntil = 0;
const GOOGLE_BOOKS_RATE_LIMIT_COOLDOWN_MS = 5 * 60 * 1000;

async function searchGoogleBooks(query, langCode = null, requireCover = true) {
  if (Date.now() < googleBooksRateLimitedUntil) return [];
  const langParam = langCode ? `&langRestrict=${encodeURIComponent(langCode)}` : '';
  const res = await fetchWithTimeout(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=6&printType=books${langParam}`
  );
  if (res.status === 429) {
    googleBooksRateLimitedUntil = Date.now() + GOOGLE_BOOKS_RATE_LIMIT_COOLDOWN_MS;
    return [];
  }
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data.items)) return [];
  return data.items
    .map((item) => {
      const info = item.volumeInfo || {};
      const links = info.imageLinks || {};
      const thumb = links.thumbnail || links.smallThumbnail;
      if (requireCover && !thumb) return null;
      const rawGenres = Array.isArray(info.categories) ? info.categories : [];
      const description = cleanBookDescription(info.description || '');
      return {
        url: thumb ? normalizeCoverUrl(thumb) : null,
        title: info.title || query,
        author: Array.isArray(info.authors) ? info.authors.join(', ') : '',
        pageCount: Number(info.pageCount) > 0 ? Number(info.pageCount) : null,
        rawGenres,
        description,
        categories: inferCategoriesFromApi(rawGenres, description),
        tags: inferTagsFromApi(rawGenres, description),
        source: 'Google Books',
      };
    })
    .filter(Boolean);
}

const LANG_TO_APPLE_COUNTRY = {
  de: 'de',
  en: 'us',
  fr: 'fr',
  es: 'es',
  it: 'it',
  ja: 'jp',
};

export async function searchBookCovers(titleOrQuery, author = '', langCode = null) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];
  const cleanedTitle = cleanSearchTitle(titleOrQuery);
  const cleanedAuthor = (author || '').trim();
  const fullQuery = [cleanedTitle, cleanedAuthor].filter(Boolean).join(' ').trim();
  if (!fullQuery) return [];

  const normalizedLang = langCode ? String(langCode).trim().toLowerCase() : null;
  const appleCountry = (normalizedLang && LANG_TO_APPLE_COUNTRY[normalizedLang]) || 'de';

  const queries = [
    searchAppleBooks(fullQuery, appleCountry),
    searchOpenLibrary(fullQuery, true),
    searchGoogleBooks(fullQuery, normalizedLang, true),
  ];

  if (normalizedLang === 'en') {
    queries.push(searchAppleBooks(fullQuery, 'gb'));
  }

  const settled = await Promise.allSettled(queries);

  let combined = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));

  // If title + author yielded nothing, retry with title only
  if (combined.length === 0 && cleanedTitle) {
    const retry = await Promise.allSettled([
      searchAppleBooks(cleanedTitle, appleCountry),
      searchAppleBooks(cleanedTitle, appleCountry === 'us' ? 'de' : 'us'),
      searchOpenLibrary(cleanedTitle, true),
      searchGoogleBooks(cleanedTitle, null, true),
    ]);
    combined = retry.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  }

  const results = [];
  const seen = new Set();
  for (const item of combined) {
    if (!item?.url || seen.has(item.url)) continue;
    seen.add(item.url);
    results.push(item);
  }

  return results.slice(0, 12);
}

export async function fetchBestBookCover(title, author = '', langCode = null) {
  const candidates = await searchBookCovers(title, author, langCode);
  return candidates.length > 0 ? candidates[0].url : null;
}

const tokenizeWords = (str) =>
  String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9äöüß\s]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);

const isRelevantMatch = (item, titleWords, authorWords) => {
  const itemTitle = String(item?.title || '').toLowerCase();
  const itemAuthor = String(item?.author || '').toLowerCase();
  const titleHits = titleWords.filter((w) => itemTitle.includes(w)).length;
  const authorHit = authorWords.length > 0 && authorWords.some((w) => itemAuthor.includes(w));
  if (titleWords.length === 0) return authorHit;
  const needed = titleWords.length === 1 ? 1 : Math.max(1, Math.ceil(titleWords.length * 0.45));
  return titleHits >= needed || (titleHits >= 1 && authorHit);
};

const pickBestDescription = (items = [], minPreferredLen = 40) => {
  const candidates = items
    .map((it) => cleanBookDescription(it?.description || '', 1200))
    .filter(Boolean);
  if (candidates.length === 0) return '';
  const substantive = candidates.filter((d) => d.length >= minPreferredLen);
  const target = substantive.length > 0 ? substantive : candidates;
  return target.sort((a, b) => b.length - a.length)[0] || '';
};

async function fetchOpenLibraryWorkDescription(query, titleWords, authorWords) {
  try {
    const res = await fetchWithTimeout(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&fields=key,title,author_name&limit=4`
    );
    if (!res.ok) return '';
    const data = await res.json();
    const docs = Array.isArray(data?.docs) ? data.docs : [];
    const mapped = docs
      .filter((d) => typeof d?.key === 'string' && d.key.startsWith('/works/'))
      .map((d) => ({
        key: d.key,
        title: d.title || '',
        author: Array.isArray(d.author_name) ? d.author_name.join(', ') : '',
      }));
    if (mapped.length === 0) return '';

    const relevant = mapped.filter((it) => isRelevantMatch(it, titleWords, authorWords));
    const targetDoc = (relevant.length > 0 ? relevant : mapped)[0];
    if (!targetDoc?.key) return '';

    const workRes = await fetchWithTimeout(`https://openlibrary.org${targetDoc.key}.json`);
    if (!workRes.ok) return '';
    const workData = await workRes.json();
    const rawDesc = typeof workData?.description === 'string'
      ? workData.description
      : workData?.description?.value;
    return cleanBookDescription(rawDesc || '', 1200);
  } catch {
    return '';
  }
}

/**
 * Fetches and combines genre + thematic tag + description signals across Open Library,
 * Apple Books (genres + blurb), and Google Books (categories + description).
 */
export async function fetchBookGenresAndTags(title, author = '', langCode = null) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { categories: [], tags: [], description: '' };
  }
  const cleanedTitle = cleanSearchTitle(title);
  const cleanedAuthor = (author || '').trim();
  const fullQuery = [cleanedTitle, cleanedAuthor].filter(Boolean).join(' ').trim();
  if (!fullQuery) return { categories: [], tags: [], description: '' };

  const normalizedLang = langCode ? String(langCode).trim().toLowerCase() : null;
  const appleCountry = (normalizedLang && LANG_TO_APPLE_COUNTRY[normalizedLang]) || 'de';

  const settled = await Promise.allSettled([
    searchOpenLibrary(fullQuery, false),
    searchAppleBooks(fullQuery, appleCountry),
    searchGoogleBooks(fullQuery, normalizedLang, false),
  ]);

  let items = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));

  // If title + author returned nothing useful, retry with title only
  if (items.length === 0 && cleanedTitle && cleanedAuthor) {
    const retry = await Promise.allSettled([
      searchOpenLibrary(cleanedTitle, false),
      searchAppleBooks(cleanedTitle, appleCountry === 'de' ? 'us' : 'de'),
      searchGoogleBooks(cleanedTitle, null, false),
    ]);
    items = retry.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  }

  if (items.length === 0) return { categories: [], tags: [], description: '' };

  const titleWords = tokenizeWords(cleanedTitle);
  const authorWords = tokenizeWords(cleanedAuthor);
  const relevant = items.filter((it) => isRelevantMatch(it, titleWords, authorWords));
  const pool = (relevant.length > 0 ? relevant : items).slice(0, 6);

  const mergedTags = [];
  const mergedDescriptions = [];
  pool.forEach((it) => {
    if (Array.isArray(it.rawGenres)) mergedTags.push(...it.rawGenres);
    if (it.description) mergedDescriptions.push(it.description);
  });

  const desc = mergedDescriptions.join(' ');
  const bestDescription = pickBestDescription(pool, 40);

  return {
    categories: inferCategoriesFromApi(mergedTags, desc),
    tags: inferTagsFromApi(mergedTags, desc),
    description: bestDescription,
  };
}

export async function fetchBookDescription(title, author = '', langCode = null) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return '';
  const cleanedTitle = cleanSearchTitle(title);
  const cleanedAuthor = (author || '').trim();
  const fullQuery = [cleanedTitle, cleanedAuthor].filter(Boolean).join(' ').trim();
  if (!cleanedTitle || !fullQuery) return '';

  const normalizedLang = langCode ? String(langCode).trim().toLowerCase() : null;
  const appleCountry = (normalizedLang && LANG_TO_APPLE_COUNTRY[normalizedLang]) || 'de';
  const titleWords = tokenizeWords(cleanedTitle);
  const authorWords = tokenizeWords(cleanedAuthor);

  const pickRelevantDescription = (items) => {
    const withDesc = items.filter((it) => it && it.description);
    if (withDesc.length === 0) return '';
    const relevant = withDesc.filter((it) => isRelevantMatch(it, titleWords, authorWords));
    const pool = relevant.length > 0 ? relevant : withDesc;
    return pickBestDescription(pool, 30);
  };

  const settled = await Promise.allSettled([
    searchAppleBooks(fullQuery, appleCountry),
    searchGoogleBooks(fullQuery, normalizedLang, false),
  ]);
  const primaryItems = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  let best = pickRelevantDescription(primaryItems);
  if (best) return best;

  if (normalizedLang !== 'en') {
    const fallbackSettled = await Promise.allSettled([
      searchAppleBooks(fullQuery, 'us'),
      searchGoogleBooks(fullQuery, null, false),
      ...(cleanedAuthor ? [searchAppleBooks(cleanedTitle, appleCountry)] : []),
    ]);
    const fallbackItems = fallbackSettled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    best = pickRelevantDescription(fallbackItems);
    if (best) return best;
  }

  return fetchOpenLibraryWorkDescription(fullQuery, titleWords, authorWords);
}

export async function fetchBookCategories(title, author = '', langCode = null) {
  const { categories } = await fetchBookGenresAndTags(title, author, langCode);
  return categories;
}
