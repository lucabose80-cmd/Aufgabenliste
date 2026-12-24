import { useState, useMemo } from 'react';
import { useTaskContext } from '../context/TaskContext';
import {
  Box, Card, Typography, TextField, Button, IconButton,
  Autocomplete, Checkbox, Tooltip, Dialog, DialogTitle, DialogContent,
  DialogActions, Collapse, LinearProgress, CircularProgress, Menu, MenuItem, Divider, InputAdornment,
  useMediaQuery
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import AddIcon from '@mui/icons-material/Add';
import SettingsIcon from '@mui/icons-material/Settings';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LibraryAddCheckIcon from '@mui/icons-material/LibraryAddCheck';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import CloseIcon from '@mui/icons-material/Close';
import ScheduleIcon from '@mui/icons-material/Schedule';
import ImageSearchIcon from '@mui/icons-material/ImageSearch';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import StarIcon from '@mui/icons-material/Star';
import TuneIcon from '@mui/icons-material/Tune';
import SearchIcon from '@mui/icons-material/Search';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder';
import HandshakeIcon from '@mui/icons-material/Handshake';
import LinkIcon from '@mui/icons-material/Link';
import BookCover from './BookCover';
import BookInfoDialog from './BookInfoDialog';
import BookEditDialog from './BookEditDialog';
import BookLendingShareDialog from './BookLendingShareDialog';
import { LanguageCoverBadge, LanguagePill } from './LanguageBadge';
import { searchBookCovers, fetchBestBookCover } from '../utils/bookCoverApi';
import {
  normalizeLanguages,
  getBookEditions,
  getLanguageMeta,
  isBilingual,
} from '../utils/bookLanguages';
import { normalizeCategories, normalizeTags } from '../utils/bookCategories';
import { getSessionsForBookEdition } from '../utils/bookStats';
import { chunkItems, getWoodLedgeSx, getShelfRecessSx } from '../utils/shelfStyles';

const BookManager = ({ onStartReading }) => {
  const {
    books, updateBook, updateBookCover, updateBookLanguages, updateBookEdition, updateBookPlanned, deleteBook,
    assignBookToUnassignedSessions, readingSessions, renameAuthor, renameSeries, triggerBookCompletionModal,
    designStyle,
  } = useTaskContext();

  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const isMdUp = useMediaQuery(theme.breakpoints.up('md'));
  const isSmUp = useMediaQuery(theme.breakpoints.up('sm'));
  const shelfCols = isMdUp ? 5 : (isSmUp ? 4 : 3);
  const currentDesign = designStyle || 'katalog';

  const [expandedPlanned, setExpandedPlanned] = useState(false);
  const [expandedCompleted, setExpandedCompleted] = useState(false);
  const [katalogStatusTab, setKatalogStatusTab] = useState('all'); // 'all' | 'active' | 'planned' | 'completed' | 'lent'
  const [selectedKatalogKey, setSelectedKatalogKey] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState('all'); // 'all' | 'bilingual' | 'de' | 'en' | ...
  const [categoryFilter, setCategoryFilter] = useState('all'); // 'all' | '<category>'
  const [tagFilter, setTagFilter] = useState('all'); // 'all' | '<tag>'
  const [ownershipFilter, setOwnershipFilter] = useState('all'); // 'all' | 'physical' | 'available' | 'lent'
  const [sortBy, setSortBy] = useState('default'); // 'default' | 'category' | 'rating' | 'title'
  const [sortMenuAnchor, setSortMenuAnchor] = useState(null);
  const [deleteConfirmEntry, setDeleteConfirmEntry] = useState(null);

  // Unified Book Info, Edit, and Lending/Share Dialog states
  const [infoModalState, setInfoModalState] = useState({ bookIds: [], initialLangCode: null });
  const [editModalState, setEditModalState] = useState({ open: false, book: null, focusLangCode: null });
  const [lendingDialogState, setLendingDialogState] = useState({ open: false, initialTab: 0, preselectedBookIds: null });

  // Batch fetch missing covers state
  const [isFetchingAllCovers, setIsFetchingAllCovers] = useState(false);
  const [batchCoverFeedback, setBatchCoverFeedback] = useState(null);

  // Dedicated interactive Cover Search Modal state
  const [coverPickerBook, setCoverPickerBook] = useState(null);
  const [coverPickerLang, setCoverPickerLang] = useState(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerSearched, setPickerSearched] = useState(false);
  const [pickerCustomUrl, setPickerCustomUrl] = useState('');

  // Manage Authors / Series Modal
  const [isManageModalOpen, setIsManageModalOpen] = useState(false);
  const [manageType, setManageType] = useState('author'); // 'author' | 'series'
  const [manageOldName, setManageOldName] = useState('');
  const [manageNewName, setManageNewName] = useState('');

  const uniqueAuthors = useMemo(() => Array.from(new Set(books.map(b => b.author).filter(Boolean))), [books]);
  const uniqueSeries = useMemo(() => Array.from(new Set(books.map(b => b.series).filter(Boolean))), [books]);
  const availableLanguages = useMemo(() => {
    const set = new Set();
    books.forEach(b => normalizeLanguages(b).forEach(c => set.add(c)));
    return normalizeLanguages(Array.from(set));
  }, [books]);
  const availableCategories = useMemo(() => {
    const set = new Set();
    books.forEach(b => normalizeCategories(b).forEach(c => set.add(c)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [books]);
  const availableTags = useMemo(() => {
    const set = new Set();
    books.forEach(b => normalizeTags(b).forEach(t => set.add(t)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [books]);

  // Differentiated per-language tracking entries so each language edition can be tracked,
  // completed, planned (SUB), and rated independently.
  const trackingEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = [];
    books.forEach((book) => {
      const isLent = Boolean(typeof book.lentTo === 'string' && book.lentTo.trim());
      const isPhysical = Boolean(book.ownedPhysical || isLent);
      if (ownershipFilter === 'physical' && !isPhysical) return;
      if (ownershipFilter === 'available' && (!isPhysical || isLent)) return;
      if (ownershipFilter === 'lent' && !isLent) return;

      const bookCats = normalizeCategories(book);
      if (categoryFilter !== 'all' && !bookCats.includes(categoryFilter)) return;
      const bookTags = normalizeTags(book);
      if (tagFilter !== 'all' && !bookTags.includes(tagFilter)) return;

      if (q) {
        const haystack = [
          book.name,
          book.author,
          book.series,
          book.universe,
          book.lentTo,
          ...bookCats,
          ...bookTags,
        ].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(q)) return;
      }

      const langs = normalizeLanguages(book);
      if (languageFilter === 'bilingual' && !isBilingual(langs)) return;

      const eds = getBookEditions(book);
      if (eds.length >= 2) {
        eds.forEach((ed) => {
          if (languageFilter !== 'all' && languageFilter !== 'bilingual' && ed.code !== languageFilter) return;
          rows.push({
            key: `${book.id}:${ed.code}`,
            book,
            langCode: ed.code,
            langMeta: ed.meta,
            isMultiLang: true,
            coverUrl: ed.coverUrl || book.coverUrl || null,
            completed: !!ed.completed,
            planned: !ed.completed && !!ed.planned,
            rating: ed.rating ?? null,
            notes: ed.notes || '',
            totalPages: ed.totalPages || book.totalPages || null,
            categories: bookCats,
            tags: bookTags,
          });
        });
      } else {
        const singleEd = eds[0] || null;
        const singleCode = singleEd?.code || null;
        if (languageFilter !== 'all' && languageFilter !== 'bilingual' && singleCode !== languageFilter) return;
        const isComp = singleEd ? !!singleEd.completed : !!book.completed;
        rows.push({
          key: book.id,
          book,
          langCode: singleCode,
          langMeta: singleEd?.meta || null,
          isMultiLang: false,
          coverUrl: singleEd?.coverUrl || book.coverUrl || null,
          completed: isComp,
          planned: !isComp && (singleEd ? !!singleEd.planned : !!book.planned),
          rating: singleEd ? (singleEd.rating ?? null) : (book.rating ?? null),
          notes: singleEd ? (singleEd.notes || '') : (book.notes || ''),
          totalPages: singleEd?.totalPages || book.totalPages || null,
          categories: bookCats,
          tags: bookTags,
        });
      }
    });

    return rows.sort((a, b) => {
      if (sortBy === 'category') {
        const catA = a.categories[0] || 'zzz';
        const catB = b.categories[0] || 'zzz';
        if (catA !== catB) return catA.localeCompare(catB);
      } else if (sortBy === 'rating') {
        const rA = a.rating || 0;
        const rB = b.rating || 0;
        if (rA !== rB) return rB - rA;
      } else if (sortBy === 'title') {
        const nameCmp = (a.book.name || '').localeCompare(b.book.name || '');
        if (nameCmp !== 0) return nameCmp;
      } else {
        const seriesA = a.book.series || '';
        const seriesB = b.book.series || '';
        if (seriesA !== seriesB) return seriesA.localeCompare(seriesB);
        const authorA = a.book.author || '';
        const authorB = b.book.author || '';
        if (authorA !== authorB) return authorA.localeCompare(authorB);
      }
      const titleCmp = (a.book.name || '').localeCompare(b.book.name || '');
      if (titleCmp !== 0) return titleCmp;
      return (a.langCode || '').localeCompare(b.langCode || '');
    });
  }, [books, languageFilter, categoryFilter, tagFilter, ownershipFilter, sortBy, searchQuery]);

  const activeEntries = useMemo(() => trackingEntries.filter(e => !e.completed && !e.planned), [trackingEntries]);
  const plannedEntries = useMemo(() => trackingEntries.filter(e => !e.completed && e.planned), [trackingEntries]);
  const completedEntries = useMemo(() => trackingEntries.filter(e => e.completed), [trackingEntries]);
  const lentEntries = useMemo(() => trackingEntries.filter(e => Boolean(e.book.lentTo && e.book.lentTo.trim())), [trackingEntries]);
  const lentBooksCount = useMemo(() => books.filter(b => Boolean(typeof b.lentTo === 'string' && b.lentTo.trim())).length, [books]);
  const booksWithoutCover = useMemo(() => books.filter(b => !b.coverUrl), [books]);

  const { spotlightEntry, shelfActiveEntries } = useMemo(() => {
    if (activeEntries.length === 0) {
      return { spotlightEntry: null, shelfActiveEntries: [] };
    }
    let chosen = activeEntries[0];
    if (sortBy === 'default' && !searchQuery.trim() && activeEntries.length > 1) {
      let bestTs = -1;
      activeEntries.forEach((entry) => {
        const sessions = getSessionsForBookEdition(entry.book, readingSessions, entry.langCode);
        const latestTs = sessions.reduce((maxTs, s) => {
          const ts = new Date(s.createdAt || s.date || 0).getTime() || 0;
          return ts > maxTs ? ts : maxTs;
        }, 0);
        if (latestTs > bestTs) {
          bestTs = latestTs;
          chosen = entry;
        }
      });
    }
    return {
      spotlightEntry: chosen,
      shelfActiveEntries: activeEntries.filter((e) => e.key !== chosen.key),
    };
  }, [activeEntries, readingSessions, sortBy, searchQuery]);

  const unassignedSessionsCount = useMemo(
    () => readingSessions.filter(s => !s.bookId || !books.some(b => b.id === s.bookId)).length,
    [readingSessions, books]
  );

  const openAddModal = () => {
    setEditModalState({ open: true, book: null, focusLangCode: null });
  };

  const openEditModal = (book, focusLangCode = null) => {
    setEditModalState({ open: true, book, focusLangCode });
  };

  const openInfoModal = (book, langCode = null) => {
    if (!book) return;
    setInfoModalState({ bookIds: [book.id], initialLangCode: langCode || null });
  };

  const runPickerSearch = async (queryText, langCode = coverPickerLang) => {
    const q = (queryText || '').trim();
    if (!q) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setPickerResults([]);
      setPickerLoading(false);
      setPickerSearched(true);
      return;
    }
    setPickerLoading(true);
    setPickerSearched(false);
    const results = await searchBookCovers(q, '', langCode || null);
    setPickerResults(results);
    setPickerLoading(false);
    setPickerSearched(true);
  };

  const openCoverPicker = (book, langCode = null) => {
    const initialQuery = [book.name, book.author].filter(Boolean).join(' ');
    const eds = getBookEditions(book);
    const matchedEd = langCode ? eds.find((e) => e.code === langCode) : null;
    setCoverPickerBook(book);
    setCoverPickerLang(langCode || null);
    setPickerQuery(initialQuery);
    setPickerCustomUrl(matchedEd?.coverUrl || book.coverUrl || '');
    setPickerResults([]);
    setPickerSearched(false);
    runPickerSearch(initialQuery, langCode || null);
  };

  const handleSelectPickedCover = (url) => {
    if (!coverPickerBook) return;
    updateBookCover(coverPickerBook.id, url, coverPickerLang || null);
    setCoverPickerBook(null);
    setCoverPickerLang(null);
  };

  const handleFetchMissingCovers = async () => {
    if (isFetchingAllCovers || booksWithoutCover.length === 0) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setBatchCoverFeedback('Offline – Cover-Suche benötigt eine Internetverbindung.');
      return;
    }
    setIsFetchingAllCovers(true);
    setBatchCoverFeedback(null);
    let foundCount = 0;
    const total = booksWithoutCover.length;
    try {
      for (const book of booksWithoutCover) {
        const primaryLang = normalizeLanguages(book)[0] || null;
        const url = await fetchBestBookCover(book.name, book.author, primaryLang);
        if (url) {
          await updateBookCover(book.id, url);
          foundCount++;
        }
      }
      if (foundCount === total) {
        setBatchCoverFeedback(`Alle ${foundCount} Cover erfolgreich geladen!`);
      } else if (foundCount > 0) {
        setBatchCoverFeedback(`${foundCount} von ${total} Covern geladen. Tippe auf ein fehlendes Cover, um manuell zu suchen.`);
      } else {
        setBatchCoverFeedback(`Keine automatischen Treffer für ${total} ${total === 1 ? 'Buch' : 'Bücher'}. Tippe links auf ein Buchcover, um im Suchmenü manuell zu suchen.`);
      }
    } finally {
      setIsFetchingAllCovers(false);
    }
  };

  const handleToggleCompleted = (entry) => {
    const book = entry.book;
    const isNowCompleted = !entry.completed;

    if (entry.langCode) {
      updateBookEdition(book.id, entry.langCode, { completed: isNowCompleted, planned: false });
    } else {
      updateBook(
        book.id,
        book.name,
        book.author,
        book.series,
        isNowCompleted,
        book.wordsPerPage,
        book.seriesNumber,
        book.universe,
        book.totalPages,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        false
      );
    }

    if (isNowCompleted) {
      triggerBookCompletionModal(book.id, entry.langCode || null);
    }
  };

  const handleDeleteEntry = (entry) => {
    setDeleteConfirmEntry(entry);
  };

  const executeDeleteEntry = () => {
    if (!deleteConfirmEntry) return;
    const entry = deleteConfirmEntry;
    setDeleteConfirmEntry(null);
    if (entry.isMultiLang && entry.langCode) {
      const remainingLangs = normalizeLanguages(entry.book).filter((c) => c !== entry.langCode);
      updateBookLanguages(entry.book.id, remainingLangs);
      return;
    }
    deleteBook(entry.book.id);
  };

  const getBookProgressInfo = (book, langCode = null, overrideTotalPages = null) => {
    const sessions = getSessionsForBookEdition(book, readingSessions, langCode);
    const maxEndedOnPage = Math.max(0, ...sessions.map(s => s.endedOnPage || 0));
    const pagesRead = maxEndedOnPage > 0
      ? maxEndedOnPage
      : sessions.reduce((acc, s) => acc + (s.amount || 0), 0);

    const total = Number(overrideTotalPages || book.totalPages) || 0;
    const pct = total > 0 ? Math.min(100, Math.round((pagesRead / total) * 100)) : null;

    let forecast = null;
    if (total > 0 && sessions.length > 0) {
      if (pagesRead >= total) {
        forecast = 'Fertig gelesen';
      } else {
        const remainingPages = total - pagesRead;
        const globalReadingSeconds = readingSessions.reduce((acc, s) => acc + s.timeSpent, 0);
        const globalReadingAmount = readingSessions.reduce((acc, s) => acc + s.amount, 0);
        if (globalReadingSeconds > 0 && globalReadingAmount > 0) {
          const globalSpeed = globalReadingAmount / (globalReadingSeconds / 3600);
          const remainingHours = remainingPages / globalSpeed;
          const h = Math.floor(remainingHours);
          const m = Math.round((remainingHours - h) * 60);
          forecast = h > 0
            ? `Noch ca. ${h}h ${m}m (${remainingPages} S.)`
            : `Noch ca. ${m}m (${remainingPages} S.)`;
        }
      }
    }

    return { pagesRead, total, pct, forecast, sessionCount: sessions.length };
  };

  const handleManageRename = () => {
    if (!manageOldName) return;
    if (manageType === 'author') {
      renameAuthor(manageOldName, manageNewName);
    } else {
      renameSeries(manageOldName, manageNewName);
    }
    setIsManageModalOpen(false);
    setManageOldName('');
    setManageNewName('');
  };

  const renderWoodFrontShelfRows = (entriesList, {
    selectedKey = null,
    onCoverClick,
    emptyText = 'Keine Bücher vorhanden.',
    showQuickPlay = false,
    showPlannedReadBtn = false,
  } = {}) => {
    if (!entriesList || entriesList.length === 0) {
      return (
        <Box
          sx={{
            p: 3,
            textAlign: 'center',
            borderRadius: '14px',
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Typography variant="body2" color="text.secondary">
            {emptyText}
          </Typography>
        </Box>
      );
    }

    const rows = chunkItems(entriesList, shelfCols);

    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
        {rows.map((row, rowIdx) => (
          <Box key={`shelf-row-${rowIdx}-${row[0]?.key || rowIdx}`}>
            {/* Standing 2:3 Front Covers sitting flush on wooden ledge */}
            <Box
              sx={{
                ...getShelfRecessSx(isDark),
                display: 'grid',
                gridTemplateColumns: `repeat(${shelfCols}, minmax(0, 1fr))`,
                gap: { xs: 1.25, sm: 1.75 },
                px: { xs: 1.25, sm: 1.75 },
                pt: 1.75,
                pb: 0,
                alignItems: 'end',
              }}
            >
              {row.map((entry) => {
                const { book, langCode, coverUrl, totalPages } = entry;
                const info = getBookProgressInfo(book, langCode, totalPages);
                const isSelected = selectedKey === entry.key;

                return (
                  <Box
                    key={entry.key}
                    onClick={() => onCoverClick && onCoverClick(entry)}
                    sx={{
                      position: 'relative',
                      width: '100%',
                      aspectRatio: '2 / 3',
                      borderRadius: '6px 6px 2px 2px',
                      overflow: 'hidden',
                      cursor: 'pointer',
                      userSelect: 'none',
                      boxShadow: isSelected
                        ? `0 0 0 2.5px ${theme.palette.primary.main}, 0 6px 16px rgba(0, 0, 0, 0.42)`
                        : (isDark ? '0 4px 12px rgba(0, 0, 0, 0.46)' : '0 4px 10px rgba(42, 33, 26, 0.20)'),
                      opacity: entry.planned ? 0.88 : (entry.completed ? 0.92 : 1),
                      transition: 'box-shadow 0.16s ease, opacity 0.16s ease',
                      '&:hover': {
                        boxShadow: isSelected
                          ? `0 0 0 2.5px ${theme.palette.primary.main}, 0 6px 16px rgba(0, 0, 0, 0.42)`
                          : `0 0 0 1.5px ${alpha(theme.palette.primary.main, 0.55)}, 0 6px 14px rgba(0, 0, 0, 0.36)`,
                      },
                    }}
                  >
                    <BookCover
                      coverUrl={coverUrl}
                      title={book.name}
                      width="100%"
                      height="100%"
                      borderRadius="6px 6px 2px 2px"
                      showTitleFallback
                      sx={{ height: '100%', border: 'none', boxShadow: 'none' }}
                    />

                    {book.seriesNumber && (
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 5,
                          left: 5,
                          px: 0.6,
                          py: 0.1,
                          borderRadius: '5px',
                          bgcolor: 'rgba(20, 16, 13, 0.86)',
                          color: '#F3ECE4',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          lineHeight: 1.25,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        #{book.seriesNumber}
                      </Box>
                    )}

                    {entry.completed ? (
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 5,
                          right: 5,
                          width: 20,
                          height: 20,
                          borderRadius: '50%',
                          bgcolor: 'success.main',
                          color: '#FFFDF9',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
                        }}
                      >
                        <CheckCircleIcon sx={{ fontSize: 15 }} />
                      </Box>
                    ) : entry.planned ? (
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 5,
                          right: 5,
                          px: 0.6,
                          py: 0.1,
                          borderRadius: '5px',
                          bgcolor: 'rgba(20, 16, 13, 0.86)',
                          color: '#E2B164',
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          lineHeight: 1.25,
                        }}
                      >
                        SUB
                      </Box>
                    ) : null}

                    {langCode && <LanguageCoverBadge languages={[langCode]} size="sm" />}

                    {book.lentTo && book.lentTo.trim() && (
                      <Box
                        sx={{
                          position: 'absolute',
                          bottom: !entry.completed && !entry.planned && info.total > 0 && info.pct !== null ? 8 : 5,
                          left: 5,
                          px: 0.6,
                          py: 0.1,
                          borderRadius: '5px',
                          bgcolor: 'rgba(20, 16, 13, 0.90)',
                          border: '1px solid rgba(226, 177, 100, 0.55)',
                          color: '#E2B164',
                          fontSize: '0.6rem',
                          fontWeight: 700,
                          lineHeight: 1.25,
                        }}
                      >
                        Verliehen
                      </Box>
                    )}

                    {showQuickPlay && !entry.completed && !entry.planned && onStartReading && (
                      <Tooltip title="Im Timer weiterlesen">
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartReading(book.id, langCode);
                          }}
                          sx={{
                            position: 'absolute',
                            bottom: 6,
                            right: 5,
                            width: 26,
                            height: 26,
                            bgcolor: 'rgba(23, 20, 18, 0.88)',
                            color: '#D9825B',
                            border: '1px solid rgba(217, 130, 91, 0.45)',
                            '&:hover': { bgcolor: 'primary.main', color: 'primary.contrastText' },
                          }}
                        >
                          <PlayArrowIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>
                    )}

                    {!entry.completed && !entry.planned && info.total > 0 && info.pct !== null && (
                      <Box
                        sx={{
                          position: 'absolute',
                          bottom: 0,
                          left: 0,
                          right: 0,
                          height: 4,
                          bgcolor: 'rgba(0, 0, 0, 0.55)',
                        }}
                      >
                        <Box
                          sx={{
                            height: '100%',
                            width: `${info.pct}%`,
                            bgcolor: 'primary.main',
                          }}
                        />
                      </Box>
                    )}
                  </Box>
                );
              })}
            </Box>

            {/* Wooden Shelf Plank */}
            <Box sx={getWoodLedgeSx(isDark)} />

            {/* Clean Title & Quick Meta Row directly under shelf plank */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: `repeat(${shelfCols}, minmax(0, 1fr))`,
                gap: { xs: 1.25, sm: 1.75 },
                px: { xs: 1.25, sm: 1.75 },
                mt: 0.75,
              }}
            >
              {row.map((entry) => {
                const { book, langCode, rating, totalPages } = entry;
                const info = getBookProgressInfo(book, langCode, totalPages);
                const isSelected = selectedKey === entry.key;

                return (
                  <Box key={`cap-${entry.key}`} sx={{ minWidth: 0, textAlign: 'center' }}>
                    <Typography
                      onClick={() => onCoverClick && onCoverClick(entry)}
                      noWrap
                      sx={{
                        fontSize: '0.73rem',
                        fontWeight: isSelected ? 700 : 600,
                        color: isSelected ? 'primary.main' : 'text.primary',
                        lineHeight: 1.25,
                        cursor: 'pointer',
                      }}
                    >
                      {book.name}
                    </Typography>
                    <Typography
                      variant="caption"
                      noWrap
                      sx={{
                        display: 'block',
                        fontSize: '0.68rem',
                        fontVariantNumeric: 'tabular-nums',
                        color: entry.completed
                          ? 'success.main'
                          : (entry.planned ? (isDark ? '#E2B164' : '#B57B20') : 'text.secondary'),
                      }}
                    >
                      {entry.completed
                        ? (rating ? `★ ${rating}/10` : 'Fertig')
                        : entry.planned
                          ? (totalPages ? `${totalPages} S.` : 'Geplant')
                          : (info.total > 0 && info.pct !== null ? `${info.pct}% · ${info.pagesRead} S.` : 'Aktiv')}
                    </Typography>
                    {showPlannedReadBtn && entry.planned && (
                      <Button
                        size="small"
                        variant="text"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateBookPlanned(book.id, false, langCode);
                        }}
                        sx={{
                          mt: 0.2,
                          py: 0.15,
                          px: 0.75,
                          minWidth: 'auto',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                        }}
                      >
                        Lesen
                      </Button>
                    )}
                  </Box>
                );
              })}
            </Box>
          </Box>
        ))}
      </Box>
    );
  };

  const renderKatalogContent = () => {
    const allCount = trackingEntries.length;
    const katalogEntries = katalogStatusTab === 'active'
      ? activeEntries
      : katalogStatusTab === 'planned'
        ? plannedEntries
        : katalogStatusTab === 'completed'
          ? completedEntries
          : katalogStatusTab === 'lent'
            ? lentEntries
            : [...activeEntries, ...plannedEntries, ...completedEntries];

    const selectedEntry = katalogEntries.find((e) => e.key === selectedKatalogKey)
      || (katalogStatusTab === 'all' && spotlightEntry && katalogEntries.some((e) => e.key === spotlightEntry.key) ? spotlightEntry : null)
      || katalogEntries[0]
      || null;

    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {/* Compact Status Filter Pills */}
        <Box sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', pb: 0.25, scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
          {[
            { id: 'all', label: `Alle (${allCount})` },
            { id: 'active', label: `Aktiv (${activeEntries.length})` },
            { id: 'planned', label: `Geplant (${plannedEntries.length})` },
            { id: 'completed', label: `Fertig (${completedEntries.length})` },
            ...((lentEntries.length > 0 || katalogStatusTab === 'lent') ? [{ id: 'lent', label: `Verliehen (${lentEntries.length})` }] : []),
          ].map((tab) => {
            const active = katalogStatusTab === tab.id;
            return (
              <Box
                key={tab.id}
                onClick={() => setKatalogStatusTab(tab.id)}
                sx={{
                  px: 1.4,
                  py: 0.55,
                  borderRadius: '10px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  flexShrink: 0,
                  fontSize: '0.76rem',
                  fontWeight: active ? 700 : 500,
                  bgcolor: active ? alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12) : 'background.paper',
                  border: '1px solid',
                  borderColor: active ? 'primary.main' : 'divider',
                  color: active ? 'primary.main' : 'text.secondary',
                  transition: 'all 0.15s ease',
                }}
              >
                {tab.label}
              </Box>
            );
          })}
        </Box>

        {/* Inline Katalog Detail-Leiste for selected book */}
        {selectedEntry && (() => {
          const { book, langCode, langMeta, coverUrl, rating, totalPages, isMultiLang } = selectedEntry;
          const info = getBookProgressInfo(book, langCode, totalPages);
          const isLent = Boolean(book.lentTo && book.lentTo.trim());
          return (
            <Card
              key={`detail-${selectedEntry.key}`}
              sx={{
                p: { xs: 1.5, sm: 2 },
                borderRadius: '14px',
                borderColor: alpha(theme.palette.primary.main, 0.35),
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
                <Tooltip title={langMeta ? `Cover für ${langMeta.label} suchen / ändern` : 'Cover suchen / ändern'}>
                  <Box
                    onClick={() => openCoverPicker(book, langCode)}
                    sx={{ cursor: 'pointer', flexShrink: 0, position: 'relative' }}
                  >
                    <BookCover
                      coverUrl={coverUrl}
                      title={book.name}
                      width={52}
                      height={76}
                      borderRadius="7px"
                      showTitleFallback
                    />
                    {langCode && <LanguageCoverBadge languages={[langCode]} size="sm" />}
                  </Box>
                </Tooltip>

                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.65, flexWrap: 'wrap', mb: 0.35 }}>
                    {selectedEntry.completed ? (
                      <Box sx={{ px: 0.75, py: 0.1, borderRadius: '6px', bgcolor: alpha(theme.palette.success.main, 0.16), color: 'success.main', fontSize: '0.68rem', fontWeight: 700 }}>
                        Fertig
                      </Box>
                    ) : selectedEntry.planned ? (
                      <Box sx={{ px: 0.75, py: 0.1, borderRadius: '6px', bgcolor: alpha(theme.palette.warning.main, 0.16), color: isDark ? '#E2B164' : '#B57B20', fontSize: '0.68rem', fontWeight: 700 }}>
                        Geplant (SUB)
                      </Box>
                    ) : (
                      <Box sx={{ px: 0.75, py: 0.1, borderRadius: '6px', bgcolor: alpha(theme.palette.primary.main, 0.15), color: 'primary.main', fontSize: '0.68rem', fontWeight: 700 }}>
                        Aktiv
                      </Box>
                    )}
                    {isLent ? (
                      <Box
                        onClick={() => setLendingDialogState({ open: true, initialTab: 0, preselectedBookIds: [book.id] })}
                        sx={{
                          px: 0.75,
                          py: 0.1,
                          borderRadius: '6px',
                          bgcolor: alpha(theme.palette.warning.main, 0.18),
                          color: isDark ? '#E2B164' : '#B57B20',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Verliehen an {book.lentTo}
                      </Box>
                    ) : book.ownedPhysical ? (
                      <Box sx={{ px: 0.75, py: 0.1, borderRadius: '6px', bgcolor: alpha(theme.palette.success.main, 0.12), color: 'success.main', fontSize: '0.68rem', fontWeight: 700 }}>
                        Physisch{book.physicalFormat ? ` · ${book.physicalFormat}` : ''}
                      </Box>
                    ) : null}
                    {langCode && <LanguagePill languages={[langCode]} compact />}
                    {rating && (
                      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, px: 0.7, py: 0.1, borderRadius: '6px', bgcolor: alpha(theme.palette.warning.main, 0.15), color: isDark ? '#E2B164' : '#B57B20', fontSize: '0.68rem', fontWeight: 700 }}>
                        <StarIcon sx={{ fontSize: 11 }} />
                        {rating}/10
                      </Box>
                    )}
                    {book.series && (
                      <Box sx={{ px: 0.75, py: 0.1, borderRadius: '6px', bgcolor: 'background.surfaceVariant', border: '1px solid', borderColor: 'divider', fontSize: '0.68rem', color: 'text.secondary' }}>
                        {book.series}{book.seriesNumber ? ` · Bd. ${book.seriesNumber}` : ''}
                      </Box>
                    )}
                    {book.universe && (
                      <Box sx={{ px: 0.75, py: 0.1, borderRadius: '6px', bgcolor: alpha(theme.palette.secondary.main, 0.14), color: 'secondary.main', fontSize: '0.68rem', fontWeight: 600 }}>
                        {book.universe}
                      </Box>
                    )}
                  </Box>

                  <Typography
                    variant="subtitle1"
                    onClick={() => openInfoModal(book, langCode)}
                    sx={{
                      fontFamily: (t) => t.typography.h5.fontFamily,
                      fontWeight: 700,
                      fontSize: '1.05rem',
                      lineHeight: 1.2,
                      cursor: 'pointer',
                      '&:hover': { color: 'primary.main' },
                    }}
                  >
                    {book.name}
                  </Typography>
                  {book.author && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.15 }}>
                      {book.author}{info.forecast ? ` · ${info.forecast}` : ''}
                    </Typography>
                  )}

                  {info.total > 0 && info.pct !== null && (
                    <Box sx={{ mt: 1 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.35 }}>
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.72rem' }}>
                          {info.pagesRead} / {info.total} S.
                        </Typography>
                        <Typography variant="caption" fontWeight={700} sx={{ fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}>
                          {info.pct}%
                        </Typography>
                      </Box>
                      <LinearProgress variant="determinate" value={info.pct} sx={{ height: 5, borderRadius: 9999 }} />
                    </Box>
                  )}
                </Box>
              </Box>

              {/* Preserved full action row */}
              <Box
                sx={{
                  mt: 1.25,
                  pt: 1,
                  borderTop: '1px solid',
                  borderColor: 'divider',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                  flexWrap: 'wrap',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  {selectedEntry.planned ? (
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<PlayArrowIcon sx={{ fontSize: 15 }} />}
                      onClick={() => updateBookPlanned(book.id, false, langCode)}
                      sx={{ borderRadius: '8px', px: 1.25, py: 0.35, fontSize: '0.74rem' }}
                    >
                      Lesen
                    </Button>
                  ) : (!selectedEntry.completed && onStartReading) ? (
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<PlayArrowIcon sx={{ fontSize: 15 }} />}
                      onClick={() => onStartReading(book.id, langCode)}
                      sx={{ borderRadius: '8px', px: 1.25, py: 0.35, fontSize: '0.74rem' }}
                    >
                      Weiterlesen
                    </Button>
                  ) : null}
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => openInfoModal(book, langCode)}
                    sx={{ borderRadius: '8px', borderColor: 'divider', px: 1.2, py: 0.35, fontSize: '0.74rem' }}
                  >
                    Details
                  </Button>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                  <Tooltip title={isLent ? `Verliehen an ${book.lentTo} verwalten` : 'Verleihen'}>
                    <IconButton
                      onClick={() => setLendingDialogState({ open: true, initialTab: 0, preselectedBookIds: [book.id] })}
                      size="small"
                      sx={{ color: isLent ? (isDark ? '#E2B164' : '#B57B20') : 'text.secondary' }}
                    >
                      <HandshakeIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Buch per Link empfehlen">
                    <IconButton
                      onClick={() => setLendingDialogState({ open: true, initialTab: 1, preselectedBookIds: [book.id] })}
                      size="small"
                      sx={{ color: 'text.secondary' }}
                    >
                      <LinkIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={isMultiLang && langMeta ? `${langMeta.label}-Ausgabe abschließen` : 'Buch abschließen'}>
                    <Checkbox
                      icon={<CheckCircleOutlinedIcon sx={{ fontSize: 19, color: 'text.secondary', opacity: 0.7 }} />}
                      checkedIcon={<CheckCircleIcon sx={{ fontSize: 19, color: 'success.main' }} />}
                      checked={selectedEntry.completed}
                      onChange={() => handleToggleCompleted(selectedEntry)}
                      sx={{ p: 0.4 }}
                    />
                  </Tooltip>
                  {unassignedSessionsCount > 0 && (
                    <Tooltip title={`Allen ${unassignedSessionsCount} Einträgen ohne Buch dieses Buch zuweisen`}>
                      <IconButton
                        onClick={() => assignBookToUnassignedSessions(book.id)}
                        color="success"
                        size="small"
                      >
                        <LibraryAddCheckIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                  <IconButton onClick={() => openEditModal(book, langCode)} size="small" sx={{ color: 'text.secondary' }}>
                    <EditIcon fontSize="small" />
                  </IconButton>
                  <Tooltip title={isMultiLang && langMeta ? `${langMeta.label}-Ausgabe entfernen` : 'Buch löschen'}>
                    <IconButton onClick={() => handleDeleteEntry(selectedEntry)} size="small" sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Box>
              </Box>
            </Card>
          );
        })()}

        {/* Compact 3/4/5-Column Front-Cover Wooden Shelves */}
        {renderWoodFrontShelfRows(katalogEntries, {
          selectedKey: selectedEntry?.key || null,
          onCoverClick: (entry) => {
            if (selectedEntry?.key === entry.key) {
              openInfoModal(entry.book, entry.langCode);
            } else {
              setSelectedKatalogKey(entry.key);
            }
          },
          emptyText: (languageFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all' || ownershipFilter !== 'all' || searchQuery.trim())
            ? 'Keine Bücher für diesen Filter.'
            : 'Noch keine Bücher in dieser Kategorie vorhanden.',
        })}
      </Box>
    );
  };

  const renderBuchhandlungContent = () => (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {/* Active Books: Bookstore Spotlight + Standing Wood Shelves */}
      {activeEntries.length === 0 ? (
        <Box
          sx={{
            p: 4,
            textAlign: 'center',
            borderRadius: '16px',
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Typography variant="body2" color="text.secondary">
            {(languageFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all' || ownershipFilter !== 'all' || searchQuery.trim())
              ? 'Keine aktiven Bücher für diesen Filter.'
              : 'Noch keine aktiven Bücher vorhanden. Füge dein aktuelles Buch hinzu!'}
          </Typography>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
          {spotlightEntry && (() => {
            const { book, langCode, langMeta, coverUrl, rating, totalPages, isMultiLang } = spotlightEntry;
            const info = getBookProgressInfo(book, langCode, totalPages);
            return (
              <Card
                key={`bh-spot-${spotlightEntry.key}`}
                onClick={() => openInfoModal(book, langCode)}
                sx={{
                  borderRadius: '18px',
                  overflow: 'hidden',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s ease',
                  '&:hover': { borderColor: alpha(theme.palette.primary.main, 0.4) },
                }}
              >
                <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                      mb: 1.5,
                      pb: 1.1,
                      borderBottom: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        letterSpacing: '0.08em',
                        textTransform: 'uppercase',
                        color: 'primary.main',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Gerade am Lesen
                    </Typography>

                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}>
                      {onStartReading && (
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<PlayArrowIcon sx={{ fontSize: 15 }} />}
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartReading(book.id, langCode);
                          }}
                          sx={{ borderRadius: '8px', px: 1.1, py: 0.3, fontSize: '0.72rem', minWidth: 'auto', mr: 0.25 }}
                        >
                          Weiterlesen
                        </Button>
                      )}
                      <Checkbox
                        icon={<CheckCircleOutlinedIcon sx={{ fontSize: 19, color: 'text.secondary', opacity: 0.7 }} />}
                        checkedIcon={<CheckCircleIcon sx={{ fontSize: 19, color: 'success.main' }} />}
                        checked={spotlightEntry.completed}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => handleToggleCompleted(spotlightEntry)}
                        sx={{ p: 0.4 }}
                      />
                      <IconButton
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(book, langCode);
                        }}
                        size="small"
                        sx={{ color: 'text.secondary' }}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteEntry(spotlightEntry);
                        }}
                        size="small"
                        sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Box>
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: { xs: 1.75, sm: 2.25 } }}>
                    <Box
                      onClick={(e) => {
                        e.stopPropagation();
                        openCoverPicker(book, langCode);
                      }}
                      sx={{ cursor: 'pointer', flexShrink: 0, position: 'relative' }}
                    >
                      <BookCover coverUrl={coverUrl} title={book.name} width={68} height={100} borderRadius="8px" showTitleFallback />
                      {langCode && <LanguageCoverBadge languages={[langCode]} size="sm" />}
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="h5" sx={{ fontSize: { xs: '1.15rem', sm: '1.28rem' }, fontWeight: 600, lineHeight: 1.2 }}>
                        {book.name}
                      </Typography>
                      {book.author && (
                        <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.84rem', mt: 0.3 }}>
                          {book.author}
                        </Typography>
                      )}
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
                        {langCode && <LanguagePill languages={[langCode]} />}
                        {book.lentTo && book.lentTo.trim() ? (
                          <Box
                            onClick={(e) => {
                              e.stopPropagation();
                              setLendingDialogState({ open: true, initialTab: 0, preselectedBookIds: [book.id] });
                            }}
                            sx={{ px: 0.85, py: 0.2, borderRadius: '8px', bgcolor: alpha(theme.palette.warning.main, isDark ? 0.2 : 0.14), color: isDark ? '#E2B164' : '#B57B20', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            Verliehen an {book.lentTo}
                          </Box>
                        ) : book.ownedPhysical ? (
                          <Box sx={{ px: 0.85, py: 0.2, borderRadius: '8px', bgcolor: alpha(theme.palette.success.main, isDark ? 0.18 : 0.12), color: 'success.main', fontSize: '0.7rem', fontWeight: 700 }}>
                            Physisch{book.physicalFormat ? ` · ${book.physicalFormat}` : ''}
                          </Box>
                        ) : null}
                        {rating && (
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.3, px: 0.85, py: 0.2, borderRadius: '8px', bgcolor: alpha(theme.palette.warning.main, isDark ? 0.18 : 0.12), color: isDark ? '#E2B164' : '#B57B20', fontSize: '0.7rem', fontWeight: 700 }}>
                            <StarIcon sx={{ fontSize: 12 }} />
                            {rating}/10
                          </Box>
                        )}
                        {book.series && (
                          <Box sx={{ px: 0.9, py: 0.2, borderRadius: '8px', bgcolor: 'background.surfaceVariant', border: '1px solid', borderColor: 'divider', fontSize: '0.7rem', color: 'text.secondary' }}>
                            {book.series}{book.seriesNumber ? ` · Band ${book.seriesNumber}` : ''}
                          </Box>
                        )}
                        {info.forecast && (
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, px: 0.9, py: 0.2, borderRadius: '8px', bgcolor: alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1), color: 'primary.main', fontSize: '0.7rem', fontWeight: 600 }}>
                            <ScheduleIcon sx={{ fontSize: 12 }} />
                            {info.forecast}
                          </Box>
                        )}
                      </Box>
                      {info.total > 0 && info.pct !== null && (
                        <Box sx={{ mt: 1.5 }}>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.72rem' }}>
                              {isMultiLang && langMeta ? `Fortschritt (${langMeta.short})` : 'Fortschritt'}
                            </Typography>
                            <Typography variant="caption" fontWeight={700} sx={{ fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}>
                              {info.pagesRead} / {info.total} S. · {info.pct}%
                            </Typography>
                          </Box>
                          <LinearProgress variant="determinate" value={info.pct} sx={{ height: 6, borderRadius: 9999 }} />
                        </Box>
                      )}
                    </Box>
                  </Box>
                </Box>
                <Box sx={getWoodLedgeSx(isDark)} />
              </Card>
            );
          })()}

          {shelfActiveEntries.length > 0 && (
            <Box>
              <Typography
                variant="caption"
                sx={{
                  display: 'block',
                  mb: 1,
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  color: 'text.secondary',
                }}
              >
                Aktive Auslage · {shelfActiveEntries.length}
              </Typography>
              {renderWoodFrontShelfRows(shelfActiveEntries, {
                onCoverClick: (entry) => openInfoModal(entry.book, entry.langCode),
                showQuickPlay: true,
              })}
            </Box>
          )}
        </Box>
      )}

      {/* Geplant / SUB Display Shelf */}
      {plannedEntries.length > 0 && (
        <Box>
          <Box
            onClick={() => setExpandedPlanned(!expandedPlanned)}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              cursor: 'pointer',
              userSelect: 'none',
              px: 1.5,
              py: 0.7,
              mb: 1.5,
              borderRadius: '10px',
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              color: 'text.secondary',
              '&:hover': { color: 'text.primary', borderColor: alpha(theme.palette.primary.main, 0.35) },
            }}
          >
            <ExpandMoreIcon fontSize="small" sx={{ transform: (expandedPlanned || Boolean(searchQuery.trim())) ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }} />
            <BookmarkBorderIcon sx={{ fontSize: 16, color: 'secondary.main' }} />
            <Typography variant="body2" fontWeight={600}>
              Geplant / SUB ({plannedEntries.length})
            </Typography>
          </Box>
          <Collapse in={expandedPlanned || Boolean(searchQuery.trim())} timeout={220}>
            {renderWoodFrontShelfRows(plannedEntries, {
              onCoverClick: (entry) => openInfoModal(entry.book, entry.langCode),
              showPlannedReadBtn: true,
            })}
          </Collapse>
        </Box>
      )}

      {/* Abgeschlossene Bücher Display Shelf */}
      {completedEntries.length > 0 && (
        <Box>
          <Box
            onClick={() => setExpandedCompleted(!expandedCompleted)}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              cursor: 'pointer',
              userSelect: 'none',
              px: 1.5,
              py: 0.7,
              mb: 1.5,
              borderRadius: '10px',
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              color: 'text.secondary',
              '&:hover': { color: 'text.primary', borderColor: alpha(theme.palette.primary.main, 0.35) },
            }}
          >
            <ExpandMoreIcon fontSize="small" sx={{ transform: (expandedCompleted || Boolean(searchQuery.trim())) ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }} />
            <Typography variant="body2" fontWeight={600}>
              Abgeschlossene Bücher ({completedEntries.length})
            </Typography>
          </Box>
          <Collapse in={expandedCompleted || Boolean(searchQuery.trim())} timeout={220}>
            {renderWoodFrontShelfRows(completedEntries, {
              onCoverClick: (entry) => openInfoModal(entry.book, entry.langCode),
            })}
          </Collapse>
        </Box>
      )}
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {/* Open Editorial Header & Active Books Library */}
      <Box>
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1.5,
            pb: 2,
            mb: 2,
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <Box
              sx={{
                width: 38,
                height: 38,
                borderRadius: '10px',
                bgcolor: alpha(theme.palette.primary.main, isDark ? 0.14 : 0.08),
                border: '1px solid',
                borderColor: alpha(theme.palette.primary.main, 0.24),
                color: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <MenuBookIcon fontSize="small" />
            </Box>
            <Box>
              <Typography variant="h4" sx={{ fontSize: { xs: '1.35rem', sm: '1.5rem' }, fontWeight: 600, lineHeight: 1.15 }}>
                Lesejournal
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {activeEntries.length} aktiv{plannedEntries.length > 0 ? ` · ${plannedEntries.length} geplant` : ''} · {completedEntries.length} abgeschlossen
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
            {booksWithoutCover.length > 0 && (
              <Tooltip title={`Fehlende Cover (${booksWithoutCover.length}) automatisch über Google Books & Open Library laden`}>
                <Button
                  startIcon={isFetchingAllCovers ? <CircularProgress size={14} color="inherit" /> : <AutoFixHighIcon fontSize="small" />}
                  variant="outlined"
                  onClick={handleFetchMissingCovers}
                  disabled={isFetchingAllCovers}
                  size="small"
                  sx={{ borderRadius: '10px', borderColor: 'divider', color: 'primary.main', px: 1.5 }}
                >
                  {isFetchingAllCovers ? 'Lade Cover...' : `Cover laden (${booksWithoutCover.length})`}
                </Button>
              </Tooltip>
            )}
            <Tooltip title="Bücher durchsuchen">
              <IconButton
                size="small"
                onClick={() => {
                  if (searchOpen) {
                    setSearchOpen(false);
                    setSearchQuery('');
                  } else {
                    setSearchOpen(true);
                  }
                }}
                sx={{
                  borderRadius: '10px',
                  border: '1px solid',
                  borderColor: (searchOpen || searchQuery.trim()) ? 'primary.main' : 'divider',
                  bgcolor: (searchOpen || searchQuery.trim())
                    ? alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1)
                    : 'transparent',
                  color: (searchOpen || searchQuery.trim()) ? 'primary.main' : 'text.secondary',
                }}
              >
                <SearchIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Sortieren & nach Besitz / Kategorie / Tag filtern">
              <IconButton
                size="small"
                onClick={(e) => setSortMenuAnchor(e.currentTarget)}
                sx={{
                  borderRadius: '10px',
                  border: '1px solid',
                  borderColor: (sortBy !== 'default' || categoryFilter !== 'all' || tagFilter !== 'all' || ownershipFilter !== 'all') ? 'primary.main' : 'divider',
                  bgcolor: (sortBy !== 'default' || categoryFilter !== 'all' || tagFilter !== 'all' || ownershipFilter !== 'all')
                    ? alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1)
                    : 'transparent',
                  color: (sortBy !== 'default' || categoryFilter !== 'all' || tagFilter !== 'all' || ownershipFilter !== 'all') ? 'primary.main' : 'text.secondary',
                }}
              >
                <TuneIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
            <Menu
              anchorEl={sortMenuAnchor}
              open={Boolean(sortMenuAnchor)}
              onClose={() => setSortMenuAnchor(null)}
              slotProps={{ paper: { sx: { borderRadius: '16px', minWidth: 210, maxHeight: 440 } } }}
            >
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ px: 2, py: 0.65, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.66rem' }}>
                Sortierung
              </Typography>
              {[
                { id: 'default', label: 'Reihe (Standard)' },
                { id: 'category', label: 'Kategorie' },
                { id: 'rating', label: 'Bewertung' },
                { id: 'title', label: 'Titel (A–Z)' },
              ].map((opt) => (
                <MenuItem
                  key={opt.id}
                  selected={sortBy === opt.id}
                  onClick={() => {
                    setSortBy(opt.id);
                    setSortMenuAnchor(null);
                  }}
                  sx={{ fontSize: '0.84rem' }}
                >
                  {opt.label}
                </MenuItem>
              ))}
              <Divider sx={{ my: 0.75 }} />
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ px: 2, py: 0.5, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.66rem' }}>
                Besitz &amp; Verleih
              </Typography>
              {[
                { id: 'all', label: 'Alle Bücher' },
                { id: 'physical', label: 'Physisch im Regal' },
                { id: 'available', label: 'Physisch verfügbar' },
                { id: 'lent', label: 'Gerade verliehen' },
              ].map((opt) => (
                <MenuItem
                  key={`own-${opt.id}`}
                  selected={ownershipFilter === opt.id}
                  onClick={() => {
                    setOwnershipFilter(opt.id);
                    setSortMenuAnchor(null);
                  }}
                  sx={{ fontSize: '0.84rem' }}
                >
                  {opt.label}
                </MenuItem>
              ))}
              {availableCategories.length > 0 && [
                <Divider key="cat-div" sx={{ my: 0.75 }} />,
                <Typography
                  key="cat-head"
                  variant="caption"
                  color="text.secondary"
                  fontWeight={700}
                  sx={{ px: 2, py: 0.5, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.66rem' }}
                >
                  Kategorie filtern
                </Typography>,
                <MenuItem
                  key="cat-all"
                  selected={categoryFilter === 'all'}
                  onClick={() => {
                    setCategoryFilter('all');
                    setSortMenuAnchor(null);
                  }}
                  sx={{ fontSize: '0.84rem' }}
                >
                  Alle Kategorien
                </MenuItem>,
                ...availableCategories.map((cat) => (
                  <MenuItem
                    key={`cat-${cat}`}
                    selected={categoryFilter === cat}
                    onClick={() => {
                      setCategoryFilter(cat);
                      setSortMenuAnchor(null);
                    }}
                    sx={{ fontSize: '0.84rem' }}
                  >
                    {cat}
                  </MenuItem>
                )),
              ]}
              {availableTags.length > 0 && [
                <Divider key="tag-div" sx={{ my: 0.75 }} />,
                <Typography
                  key="tag-head"
                  variant="caption"
                  color="text.secondary"
                  fontWeight={700}
                  sx={{ px: 2, py: 0.5, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.66rem' }}
                >
                  Tag filtern
                </Typography>,
                <MenuItem
                  key="tag-all"
                  selected={tagFilter === 'all'}
                  onClick={() => {
                    setTagFilter('all');
                    setSortMenuAnchor(null);
                  }}
                  sx={{ fontSize: '0.84rem' }}
                >
                  Alle Tags
                </MenuItem>,
                ...availableTags.map((t) => (
                  <MenuItem
                    key={`tag-${t}`}
                    selected={tagFilter === t}
                    onClick={() => {
                      setTagFilter(t);
                      setSortMenuAnchor(null);
                    }}
                    sx={{ fontSize: '0.84rem' }}
                  >
                    #{t}
                  </MenuItem>
                )),
              ]}
            </Menu>
            <Button
              startIcon={<HandshakeIcon fontSize="small" />}
              variant="outlined"
              onClick={() => setLendingDialogState({ open: true, initialTab: 0, preselectedBookIds: null })}
              size="small"
              sx={{
                borderRadius: '10px',
                borderColor: lentBooksCount > 0 ? alpha(theme.palette.warning.main, 0.55) : 'divider',
                color: lentBooksCount > 0 ? (isDark ? '#E2B164' : '#B57B20') : 'text.secondary',
                px: 1.5,
              }}
            >
              Verleihen{lentBooksCount > 0 ? ` (${lentBooksCount})` : ''}
            </Button>
            <Button
              startIcon={<SettingsIcon fontSize="small" />}
              variant="outlined"
              onClick={() => setIsManageModalOpen(true)}
              size="small"
              sx={{ borderRadius: '10px', borderColor: 'divider', color: 'text.secondary', px: 1.5 }}
            >
              Autoren/Reihen
            </Button>
            <Button
              startIcon={<AddIcon fontSize="small" />}
              variant="contained"
              onClick={openAddModal}
              size="small"
              sx={{ borderRadius: '10px', px: 1.75 }}
            >
              Buch hinzufügen
            </Button>
          </Box>
        </Box>

        <Collapse in={searchOpen} timeout={180}>
          <Box sx={{ mb: 2 }}>
            <TextField
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Nach Titel, Autor, Reihe, Universum, Genre oder Tag suchen..."
              size="small"
              fullWidth
              autoFocus={searchOpen}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                    </InputAdornment>
                  ),
                  endAdornment: searchQuery ? (
                    <InputAdornment position="end">
                      <IconButton size="small" onClick={() => setSearchQuery('')} edge="end">
                        <CloseIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    </InputAdornment>
                  ) : null,
                  sx: { borderRadius: '12px', bgcolor: 'background.paper' },
                },
              }}
            />
          </Box>
        </Collapse>

        {(availableLanguages.length > 0 || categoryFilter !== 'all' || tagFilter !== 'all' || ownershipFilter !== 'all' || sortBy !== 'default') && (
          <Box
            sx={{
              display: 'flex',
              gap: 0.75,
              overflowX: 'auto',
              mb: 2,
              pb: 0.25,
              alignItems: 'center',
              scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' },
            }}
          >
            {availableLanguages.length > 0 && [
              { id: 'all', label: 'Alle Sprachen' },
              ...availableLanguages.map((code) => {
                const meta = getLanguageMeta(code);
                return { id: code, label: `${meta.flag} ${meta.label}` };
              }),
              ...(availableLanguages.length >= 2 ? [{ id: 'bilingual', label: '✨ Beide / Mehrsprachig' }] : []),
            ].map((opt) => {
              const active = languageFilter === opt.id;
              return (
                <Box
                  key={opt.id}
                  onClick={() => setLanguageFilter(opt.id)}
                  sx={{
                    px: 1.35,
                    py: 0.45,
                    borderRadius: '10px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    flexShrink: 0,
                    fontSize: '0.74rem',
                    fontWeight: active ? 700 : 500,
                    bgcolor: active
                      ? alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1)
                      : 'background.paper',
                    border: '1px solid',
                    borderColor: active ? 'primary.main' : 'divider',
                    color: active ? 'primary.main' : 'text.secondary',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {opt.label}
                </Box>
              );
            })}
            {ownershipFilter !== 'all' && (
              <Box
                onClick={() => setOwnershipFilter('all')}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.4,
                  px: 1.2,
                  py: 0.45,
                  borderRadius: '10px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  flexShrink: 0,
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  bgcolor: alpha(theme.palette.warning.main, isDark ? 0.18 : 0.12),
                  border: '1px solid',
                  borderColor: alpha(theme.palette.warning.main, 0.4),
                  color: isDark ? '#E2B164' : '#B57B20',
                }}
              >
                <span>
                  {ownershipFilter === 'physical'
                    ? 'Physisch im Regal'
                    : ownershipFilter === 'available'
                      ? 'Physisch verfügbar'
                      : 'Gerade verliehen'}
                </span>
                <CloseIcon sx={{ fontSize: 12 }} />
              </Box>
            )}
            {categoryFilter !== 'all' && (
              <Box
                onClick={() => setCategoryFilter('all')}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.4,
                  px: 1.2,
                  py: 0.45,
                  borderRadius: '10px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  flexShrink: 0,
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  bgcolor: alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1),
                  border: '1px solid',
                  borderColor: alpha(theme.palette.primary.main, 0.35),
                  color: 'primary.main',
                }}
              >
                <span>{categoryFilter}</span>
                <CloseIcon sx={{ fontSize: 12 }} />
              </Box>
            )}
            {tagFilter !== 'all' && (
              <Box
                onClick={() => setTagFilter('all')}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.4,
                  px: 1.2,
                  py: 0.45,
                  borderRadius: '10px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  flexShrink: 0,
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  bgcolor: alpha(theme.palette.secondary.main, isDark ? 0.18 : 0.12),
                  border: '1px solid',
                  borderColor: alpha(theme.palette.secondary.main, 0.35),
                  color: 'secondary.main',
                }}
              >
                <span>#{tagFilter}</span>
                <CloseIcon sx={{ fontSize: 12 }} />
              </Box>
            )}
            {sortBy !== 'default' && (
              <Box
                onClick={() => setSortBy('default')}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.4,
                  px: 1.15,
                  py: 0.45,
                  borderRadius: '10px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  flexShrink: 0,
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  color: 'text.secondary',
                }}
              >
                <span>
                  Sortiert: {sortBy === 'category' ? 'Kategorie' : sortBy === 'rating' ? 'Bewertung' : 'Titel'}
                </span>
                <CloseIcon sx={{ fontSize: 12 }} />
              </Box>
            )}
          </Box>
        )}

        {batchCoverFeedback && (
          <Box
            sx={{
              mb: 2,
              px: 2,
              py: 1.25,
              borderRadius: '12px',
              bgcolor: alpha(theme.palette.primary.main, isDark ? 0.14 : 0.08),
              border: '1px solid',
              borderColor: alpha(theme.palette.primary.main, 0.25),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
            }}
          >
            <Typography variant="caption" color="text.primary" fontWeight={500} sx={{ fontSize: '0.8rem' }}>
              {batchCoverFeedback}
            </Typography>
            <IconButton size="small" onClick={() => setBatchCoverFeedback(null)} sx={{ color: 'text.secondary' }}>
              <CloseIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Box>
        )}
      </Box>

      {currentDesign === 'katalog' ? (
        renderKatalogContent()
      ) : currentDesign === 'buchhandlung' ? (
        renderBuchhandlungContent()
      ) : (
        <>
          <Box>
            {/* Active Books: Editorial Spotlight + 2-Column Shelf */}
        {activeEntries.length === 0 ? (
          <Box
            sx={{
              p: 4,
              textAlign: 'center',
              borderRadius: '16px',
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Typography variant="body2" color="text.secondary">
              {(languageFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all' || searchQuery.trim())
                ? 'Keine aktiven Bücher für diesen Filter.'
                : 'Noch keine aktiven Bücher vorhanden. Füge dein aktuelles Buch hinzu!'}
            </Typography>
          </Box>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
            {/* Spotlight Book Card ("Gerade am Lesen") */}
            {spotlightEntry && (() => {
              const { book, langCode, langMeta, coverUrl, rating, totalPages, isMultiLang } = spotlightEntry;
              const info = getBookProgressInfo(book, langCode, totalPages);
              return (
                <Card
                  key={spotlightEntry.key}
                  onClick={() => openInfoModal(book, langCode)}
                  sx={{
                    p: { xs: 2, sm: 2.5 },
                    borderRadius: '18px',
                    cursor: 'pointer',
                    transition: 'border-color 0.15s ease',
                    '&:hover': {
                      borderColor: alpha(theme.palette.primary.main, 0.4),
                    },
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                      mb: 1.5,
                      pb: 1.1,
                      borderBottom: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        letterSpacing: '0.08em',
                        textTransform: 'uppercase',
                        color: 'primary.main',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Gerade am Lesen
                    </Typography>

                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}>
                      {onStartReading && (
                        <Tooltip title="Im Timer weiterlesen">
                          <Button
                            size="small"
                            variant="contained"
                            startIcon={<PlayArrowIcon sx={{ fontSize: 15 }} />}
                            onClick={(e) => {
                              e.stopPropagation();
                              onStartReading(book.id, langCode);
                            }}
                            sx={{
                              borderRadius: '8px',
                              px: 1.1,
                              py: 0.3,
                              fontSize: '0.72rem',
                              minWidth: 'auto',
                              mr: 0.25,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            Weiterlesen
                          </Button>
                        </Tooltip>
                      )}
                      <Tooltip title={isMultiLang && langMeta ? `${langMeta.label}-Ausgabe abschließen` : 'Buch abschließen'}>
                        <Checkbox
                          icon={<CheckCircleOutlinedIcon sx={{ fontSize: 19, color: 'text.secondary', opacity: 0.7 }} />}
                          checkedIcon={<CheckCircleIcon sx={{ fontSize: 19, color: 'success.main' }} />}
                          checked={spotlightEntry.completed}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => handleToggleCompleted(spotlightEntry)}
                          sx={{ p: 0.4 }}
                        />
                      </Tooltip>
                      {unassignedSessionsCount > 0 && (
                        <Tooltip title={`Allen ${unassignedSessionsCount} Einträgen ohne Buch dieses Buch zuweisen`}>
                          <IconButton
                            onClick={(e) => {
                              e.stopPropagation();
                              assignBookToUnassignedSessions(book.id);
                            }}
                            color="success"
                            size="small"
                          >
                            <LibraryAddCheckIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                      <IconButton
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(book, langCode);
                        }}
                        size="small"
                        sx={{ color: 'text.secondary' }}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <Tooltip title={isMultiLang && langMeta ? `${langMeta.label}-Ausgabe entfernen` : 'Buch löschen'}>
                        <IconButton
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteEntry(spotlightEntry);
                          }}
                          size="small"
                          sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: { xs: 1.75, sm: 2.25 } }}>
                    <Tooltip title={langMeta ? `Cover für ${langMeta.label} suchen / ändern` : 'Cover suchen / ändern'}>
                      <Box
                        onClick={(e) => {
                          e.stopPropagation();
                          openCoverPicker(book, langCode);
                        }}
                        sx={{
                          cursor: 'pointer',
                          flexShrink: 0,
                          position: 'relative',
                          width: 68,
                          height: 100,
                          borderRadius: '8px',
                          boxShadow: isDark ? '0 8px 20px rgba(0,0,0,0.4)' : '0 8px 20px rgba(42,33,26,0.16)',
                          '&:hover': { opacity: 0.9 },
                        }}
                      >
                        <BookCover
                          coverUrl={coverUrl}
                          title={book.name}
                          width={68}
                          height={100}
                          borderRadius="8px"
                        />
                        {langCode && <LanguageCoverBadge languages={[langCode]} size="sm" />}
                        {rating && (
                          <Box
                            sx={{
                              position: 'absolute',
                              bottom: 4,
                              right: 4,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 0.2,
                              px: 0.55,
                              py: 0.1,
                              borderRadius: '6px',
                              bgcolor: 'rgba(23, 20, 18, 0.88)',
                              color: '#E2B164',
                              fontSize: '0.6rem',
                              fontWeight: 700,
                              lineHeight: 1.25,
                              fontVariantNumeric: 'tabular-nums',
                              boxShadow: '0 1px 4px rgba(0,0,0,0.35)',
                            }}
                          >
                            <StarIcon sx={{ fontSize: 9.5 }} />
                            {rating}
                          </Box>
                        )}
                      </Box>
                    </Tooltip>

                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="h5" sx={{ fontSize: { xs: '1.15rem', sm: '1.28rem' }, fontWeight: 600, lineHeight: 1.2 }}>
                        {book.name}
                      </Typography>
                      {(book.author || (sortBy === 'category' && spotlightEntry.categories.length > 0)) && (
                        <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.84rem', mt: 0.3 }}>
                          {[
                            book.author,
                            sortBy === 'category' && spotlightEntry.categories.length > 0 ? spotlightEntry.categories.join(' · ') : null,
                          ].filter(Boolean).join(' · ')}
                        </Typography>
                      )}

                      {/* Metadata Pills */}
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
                        {langCode && <LanguagePill languages={[langCode]} />}
                        {rating && (
                          <Box
                            sx={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 0.3,
                              px: 0.85,
                              py: 0.2,
                              borderRadius: '8px',
                              bgcolor: alpha(theme.palette.warning.main, isDark ? 0.18 : 0.12),
                              color: isDark ? '#E2B164' : '#B57B20',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            <StarIcon sx={{ fontSize: 12 }} />
                            {rating}/10
                          </Box>
                        )}
                        {book.series && (
                          <Box
                            sx={{
                              px: 0.9,
                              py: 0.2,
                              borderRadius: '8px',
                              bgcolor: 'background.surfaceVariant',
                              border: '1px solid',
                              borderColor: 'divider',
                              fontSize: '0.7rem',
                              fontWeight: 500,
                              color: 'text.secondary',
                            }}
                          >
                            {book.series}{book.seriesNumber ? ` · Band ${book.seriesNumber}` : ''}
                          </Box>
                        )}
                        {book.universe && (
                          <Box
                            sx={{
                              px: 0.9,
                              py: 0.2,
                              borderRadius: '8px',
                              bgcolor: alpha(theme.palette.secondary.main, isDark ? 0.16 : 0.1),
                              color: 'secondary.main',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                            }}
                          >
                            {book.universe}
                          </Box>
                        )}
                        {info.forecast && (
                          <Box
                            sx={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 0.4,
                              px: 0.9,
                              py: 0.2,
                              borderRadius: '8px',
                              bgcolor: alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1),
                              color: 'primary.main',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                            }}
                          >
                            <ScheduleIcon sx={{ fontSize: 12 }} />
                            {info.forecast}
                          </Box>
                        )}
                      </Box>

                      {/* Spotlight Progress Bar */}
                      {info.total > 0 && (
                        <Box sx={{ mt: 1.5 }}>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.72rem', fontWeight: 500 }}>
                              {isMultiLang && langMeta ? `Fortschritt (${langMeta.short})` : 'Fortschritt'}
                            </Typography>
                            <Typography variant="caption" color="text.primary" sx={{ fontSize: '0.72rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                              {info.pagesRead} / {info.total} S. · {info.pct}%
                            </Typography>
                          </Box>
                          <LinearProgress variant="determinate" value={info.pct} sx={{ height: 6, borderRadius: 9999 }} />
                        </Box>
                      )}
                    </Box>
                  </Box>
                </Card>
              );
            })()}

            {/* 2-Column Shelf Grid for other active books */}
            {shelfActiveEntries.length > 0 && (
              <Box>
                <Typography
                  variant="caption"
                  sx={{
                    display: 'block',
                    mb: 1.25,
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                    color: 'text.secondary',
                  }}
                >
                  Im Regal · {shelfActiveEntries.length}
                </Typography>

                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: { xs: 1.15, sm: 1.5 },
                  }}
                >
                  {shelfActiveEntries.map((entry) => {
                    const { book, langCode, langMeta, coverUrl, rating, totalPages, isMultiLang } = entry;
                    const info = getBookProgressInfo(book, langCode, totalPages);
                    return (
                      <Card
                        key={entry.key}
                        onClick={() => openInfoModal(book, langCode)}
                        sx={{
                          p: { xs: 1.25, sm: 1.75 },
                          borderRadius: '14px',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 1.1,
                          cursor: 'pointer',
                          transition: 'border-color 0.15s ease',
                          '&:hover': {
                            borderColor: alpha(theme.palette.primary.main, 0.4),
                          },
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: { xs: 1, sm: 1.4 } }}>
                          <Tooltip title={langMeta ? `Cover für ${langMeta.label} suchen / ändern` : 'Cover suchen / ändern'}>
                            <Box
                              onClick={(e) => {
                                e.stopPropagation();
                                openCoverPicker(book, langCode);
                              }}
                              sx={{
                                cursor: 'pointer',
                                flexShrink: 0,
                                position: 'relative',
                                width: 44,
                                height: 66,
                                '&:hover': { opacity: 0.9 },
                              }}
                            >
                              <BookCover
                                coverUrl={coverUrl}
                                title={book.name}
                                width={44}
                                height={66}
                                borderRadius="7px"
                              />
                              {langCode && <LanguageCoverBadge languages={[langCode]} size="sm" />}
                              {rating && (
                                <Box
                                  sx={{
                                    position: 'absolute',
                                    bottom: 3,
                                    right: 3,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 0.15,
                                    px: 0.45,
                                    py: 0.05,
                                    borderRadius: '6px',
                                    bgcolor: 'rgba(23, 20, 18, 0.88)',
                                    color: '#E2B164',
                                    fontSize: '0.56rem',
                                    fontWeight: 700,
                                    lineHeight: 1.25,
                                    fontVariantNumeric: 'tabular-nums',
                                  }}
                                >
                                  <StarIcon sx={{ fontSize: 8.5 }} />
                                  {rating}
                                </Box>
                              )}
                            </Box>
                          </Tooltip>

                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography
                              variant="subtitle1"
                              sx={{
                                fontFamily: (t) => t.typography.h5.fontFamily,
                                fontWeight: 600,
                                fontSize: { xs: '0.88rem', sm: '0.98rem' },
                                lineHeight: 1.22,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                              }}
                            >
                              {book.name}
                            </Typography>
                            {(book.author || (sortBy === 'category' && entry.categories.length > 0)) && (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                noWrap
                                sx={{ display: 'block', fontSize: '0.72rem', mt: 0.25 }}
                              >
                                {[
                                  book.author,
                                  sortBy === 'category' && entry.categories.length > 0 ? entry.categories.join(' · ') : null,
                                ].filter(Boolean).join(' · ')}
                              </Typography>
                            )}
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.6 }}>
                              {langCode && <LanguagePill languages={[langCode]} compact />}
                              {book.series && (
                                <Box
                                  sx={{
                                    px: 0.65,
                                    py: 0.1,
                                    borderRadius: '6px',
                                    bgcolor: 'background.surfaceVariant',
                                    border: '1px solid',
                                    borderColor: 'divider',
                                    fontSize: '0.62rem',
                                    fontWeight: 500,
                                    color: 'text.secondary',
                                    maxWidth: '100%',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {book.series}{book.seriesNumber ? ` · Bd. ${book.seriesNumber}` : ''}
                                </Box>
                              )}
                            </Box>
                          </Box>
                        </Box>

                        <Box sx={{ mt: 'auto', display: 'flex', flexDirection: 'column', gap: 1 }}>
                          {info.total > 0 && (
                            <Box>
                              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.35 }}>
                                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.66rem' }}>
                                  {info.pagesRead}/{info.total} S.
                                </Typography>
                                <Typography variant="caption" color="text.primary" fontWeight={700} sx={{ fontSize: '0.66rem', fontVariantNumeric: 'tabular-nums' }}>
                                  {info.pct}%
                                </Typography>
                              </Box>
                              <LinearProgress variant="determinate" value={info.pct} sx={{ height: 4, borderRadius: 9999 }} />
                            </Box>
                          )}

                          <Box
                            sx={{
                              pt: 0.65,
                              borderTop: '1px solid',
                              borderColor: 'divider',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 0.25,
                            }}
                          >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                              {onStartReading && (
                                <Tooltip title="Im Timer weiterlesen">
                                  <IconButton
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onStartReading(book.id, langCode);
                                    }}
                                    size="small"
                                    sx={{
                                      width: 28,
                                      height: 28,
                                      borderRadius: '8px',
                                      color: 'primary.main',
                                      bgcolor: alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1),
                                      '&:hover': { bgcolor: alpha(theme.palette.primary.main, isDark ? 0.28 : 0.18) },
                                    }}
                                  >
                                    <PlayArrowIcon sx={{ fontSize: 16 }} />
                                  </IconButton>
                                </Tooltip>
                              )}
                              {info.forecast && (
                                <Typography
                                  variant="caption"
                                  color="primary.main"
                                  noWrap
                                  sx={{
                                    display: { xs: 'none', sm: 'inline' },
                                    fontSize: '0.66rem',
                                    fontWeight: 600,
                                    ml: 0.4,
                                  }}
                                >
                                  {info.forecast}
                                </Typography>
                              )}
                            </Box>

                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0 }}>
                              <Tooltip title={isMultiLang && langMeta ? `${langMeta.label}-Ausgabe abschließen` : 'Buch abschließen'}>
                                <Checkbox
                                  icon={<CheckCircleOutlinedIcon sx={{ fontSize: 18, color: 'text.secondary', opacity: 0.7 }} />}
                                  checkedIcon={<CheckCircleIcon sx={{ fontSize: 18, color: 'success.main' }} />}
                                  checked={entry.completed}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={() => handleToggleCompleted(entry)}
                                  sx={{ p: 0.3 }}
                                />
                              </Tooltip>
                              {unassignedSessionsCount > 0 && (
                                <Tooltip title={`Allen ${unassignedSessionsCount} Einträgen ohne Buch dieses Buch zuweisen`}>
                                  <IconButton
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      assignBookToUnassignedSessions(book.id);
                                    }}
                                    color="success"
                                    size="small"
                                    sx={{ p: 0.35 }}
                                  >
                                    <LibraryAddCheckIcon sx={{ fontSize: 16 }} />
                                  </IconButton>
                                </Tooltip>
                              )}
                              <IconButton
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(book, langCode);
                                }}
                                size="small"
                                sx={{ color: 'text.secondary', p: 0.35 }}
                              >
                                <EditIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                              <Tooltip title={isMultiLang && langMeta ? `${langMeta.label}-Ausgabe entfernen` : 'Buch löschen'}>
                                <IconButton
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteEntry(entry);
                                  }}
                                  size="small"
                                  sx={{ color: 'text.secondary', p: 0.35, '&:hover': { color: 'error.main' } }}
                                >
                                  <DeleteIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            </Box>
                          </Box>
                        </Box>
                      </Card>
                    );
                  })}
                </Box>
              </Box>
            )}
          </Box>
        )}
      </Box>

      {/* Planned / SUB (Stapel ungelesener Bücher) Section */}
      {plannedEntries.length > 0 && (
        <Box>
          <Box
            onClick={() => setExpandedPlanned(!expandedPlanned)}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              cursor: 'pointer',
              userSelect: 'none',
              px: 1.5,
              py: 0.7,
              mb: 1.5,
              borderRadius: '10px',
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              color: 'text.secondary',
              transition: 'color 0.2s ease, border-color 0.2s ease',
              '&:hover': { color: 'text.primary', borderColor: alpha(theme.palette.primary.main, 0.35) },
            }}
          >
            <ExpandMoreIcon
              fontSize="small"
              sx={{
                transform: (expandedPlanned || Boolean(searchQuery.trim())) ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s ease',
              }}
            />
            <BookmarkBorderIcon sx={{ fontSize: 16, color: 'secondary.main' }} />
            <Typography variant="body2" fontWeight={600}>
              Geplant / SUB ({plannedEntries.length})
            </Typography>
          </Box>

          <Collapse in={expandedPlanned || Boolean(searchQuery.trim())} timeout={220}>
            <Card sx={{ p: 0, borderRadius: '16px', overflow: 'hidden' }}>
              <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                {plannedEntries.map((entry, idx) => {
                  const { book, langCode, langMeta, coverUrl, isMultiLang } = entry;
                  return (
                    <Box
                      key={entry.key}
                      onClick={() => openInfoModal(book, langCode)}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        p: { xs: 1.5, sm: 1.75 },
                        borderBottom: idx < plannedEntries.length - 1 ? '1px solid' : 'none',
                        borderColor: 'divider',
                        cursor: 'pointer',
                        transition: 'background-color 0.15s ease',
                        '&:hover': {
                          bgcolor: alpha(theme.palette.primary.main, isDark ? 0.05 : 0.03),
                        },
                      }}
                    >
                      <Tooltip title={langMeta ? `Cover für ${langMeta.label} suchen / ändern` : 'Cover suchen / ändern'}>
                        <Box
                          onClick={(e) => {
                            e.stopPropagation();
                            openCoverPicker(book, langCode);
                          }}
                          sx={{ cursor: 'pointer', flexShrink: 0, position: 'relative' }}
                        >
                          <BookCover coverUrl={coverUrl} title={book.name} width={40} height={58} borderRadius="7px" />
                          {langCode && <LanguageCoverBadge languages={[langCode]} size="sm" />}
                        </Box>
                      </Tooltip>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                          <Typography
                            variant="body2"
                            fontWeight={600}
                            color="text.primary"
                            sx={{ fontFamily: (t) => t.typography.h5.fontFamily, fontSize: '0.95rem' }}
                          >
                            {book.name}
                          </Typography>
                          {langCode && <LanguagePill languages={[langCode]} compact />}
                        </Box>
                        <Typography variant="caption" color="text.secondary">
                          {[
                            book.author,
                            book.series ? `${book.series}${book.seriesNumber ? ` (Bd. ${book.seriesNumber})` : ''}` : null,
                            book.totalPages ? `${book.totalPages} S.` : null,
                          ].filter(Boolean).join(' · ')}
                        </Typography>
                      </Box>
                      <Tooltip title="Jetzt aktiv lesen">
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<PlayArrowIcon sx={{ fontSize: 15 }} />}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateBookPlanned(book.id, false, langCode);
                          }}
                          sx={{ borderRadius: '8px', px: 1.25, py: 0.35, fontSize: '0.74rem', minWidth: 'auto', flexShrink: 0 }}
                        >
                          Lesen
                        </Button>
                      </Tooltip>
                      <IconButton
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(book, langCode);
                        }}
                        size="small"
                        sx={{ color: 'text.secondary' }}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <Tooltip title={isMultiLang && langMeta ? `${langMeta.label}-Ausgabe entfernen` : 'Buch löschen'}>
                        <IconButton
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteEntry(entry);
                          }}
                          size="small"
                          sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  );
                })}
              </Box>
            </Card>
          </Collapse>
        </Box>
      )}

      {/* Completed Books Section (differentiated per language edition) */}
      {completedEntries.length > 0 && (
        <Box>
          <Box
            onClick={() => setExpandedCompleted(!expandedCompleted)}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              cursor: 'pointer',
              userSelect: 'none',
              px: 1.5,
              py: 0.7,
              mb: 1.5,
              borderRadius: '10px',
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              color: 'text.secondary',
              transition: 'color 0.2s ease, border-color 0.2s ease',
              '&:hover': { color: 'text.primary', borderColor: alpha(theme.palette.primary.main, 0.35) },
            }}
          >
            <ExpandMoreIcon
              fontSize="small"
              sx={{
                transform: (expandedCompleted || Boolean(searchQuery.trim())) ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s ease',
              }}
            />
            <Typography variant="body2" fontWeight={600}>
              Abgeschlossene Bücher ({completedEntries.length})
            </Typography>
          </Box>

          <Collapse in={expandedCompleted || Boolean(searchQuery.trim())} timeout={220}>
            <Card sx={{ p: 0, borderRadius: '16px', overflow: 'hidden' }}>
              <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                {completedEntries.map((entry, idx) => {
                  const { book, langCode, langMeta, coverUrl, rating, isMultiLang } = entry;
                  return (
                    <Box
                      key={entry.key}
                      onClick={() => openInfoModal(book, langCode)}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        p: { xs: 1.5, sm: 1.75 },
                        borderBottom: idx < completedEntries.length - 1 ? '1px solid' : 'none',
                        borderColor: 'divider',
                        opacity: 0.88,
                        cursor: 'pointer',
                        transition: 'background-color 0.15s ease, opacity 0.15s ease',
                        '&:hover': {
                          opacity: 1,
                          bgcolor: alpha(theme.palette.primary.main, isDark ? 0.05 : 0.03),
                        },
                      }}
                    >
                      <Tooltip title={langMeta ? `Cover für ${langMeta.label} suchen / ändern` : 'Cover suchen / ändern'}>
                        <Box
                          onClick={(e) => {
                            e.stopPropagation();
                            openCoverPicker(book, langCode);
                          }}
                          sx={{ cursor: 'pointer', flexShrink: 0, position: 'relative' }}
                        >
                          <BookCover coverUrl={coverUrl} title={book.name} width={38} height={56} borderRadius="7px" />
                          {rating && (
                            <Box
                              sx={{
                                position: 'absolute',
                                bottom: 3,
                                right: 3,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 0.15,
                                px: 0.45,
                                py: 0.05,
                                borderRadius: '6px',
                                bgcolor: 'rgba(23, 20, 18, 0.88)',
                                color: '#E2B164',
                                fontSize: '0.56rem',
                                fontWeight: 700,
                                lineHeight: 1.25,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              <StarIcon sx={{ fontSize: 8.5 }} />
                              {rating}
                            </Box>
                          )}
                        </Box>
                      </Tooltip>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                          <Typography
                            variant="body2"
                            fontWeight={600}
                            sx={{
                              fontFamily: (t) => t.typography.h5.fontFamily,
                              fontSize: '0.94rem',
                              textDecoration: 'line-through',
                              color: 'text.secondary',
                            }}
                          >
                            {book.name}
                          </Typography>
                          {langCode && <LanguagePill languages={[langCode]} compact />}
                        </Box>
                        <Typography variant="caption" color="text.secondary">
                          {[
                            book.author,
                            book.series ? `${book.series}${book.seriesNumber ? ` (Bd. ${book.seriesNumber})` : ''}` : null,
                            sortBy === 'category' && entry.categories.length > 0 ? entry.categories.join(' · ') : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Typography>
                      </Box>
                      <Tooltip title={isMultiLang && langMeta ? `${langMeta.label}-Ausgabe wieder öffnen` : 'Buch wieder öffnen'}>
                        <Checkbox
                          icon={<CheckCircleOutlinedIcon />}
                          checkedIcon={<CheckCircleIcon color="success" />}
                          checked={entry.completed}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => handleToggleCompleted(entry)}
                          sx={{ p: 0.5 }}
                        />
                      </Tooltip>
                      <IconButton
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(book, langCode);
                        }}
                        size="small"
                        sx={{ color: 'text.secondary' }}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <Tooltip title={isMultiLang && langMeta ? `${langMeta.label}-Ausgabe entfernen` : 'Buch löschen'}>
                        <IconButton
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteEntry(entry);
                          }}
                          size="small"
                          sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  );
                })}
              </Box>
            </Card>
          </Collapse>
        </Box>
      )}
        </>
      )}

      {/* Unified Book Info & Reading Progress Dialog */}
      <BookInfoDialog
        open={infoModalState.bookIds.length > 0}
        onClose={() => setInfoModalState({ bookIds: [], initialLangCode: null })}
        bookIds={infoModalState.bookIds}
        initialLangCode={infoModalState.initialLangCode}
        onStartReading={onStartReading}
        onShareBook={(bookId) => {
          setInfoModalState({ bookIds: [], initialLangCode: null });
          setLendingDialogState({ open: true, initialTab: 1, preselectedBookIds: [bookId] });
        }}
        onEditBook={(book, langCode) => {
          setInfoModalState({ bookIds: [], initialLangCode: null });
          openEditModal(book, langCode);
        }}
      />

      {/* Redesigned Add / Edit Book Dialog */}
      <BookEditDialog
        open={editModalState.open}
        onClose={() => setEditModalState({ open: false, book: null, focusLangCode: null })}
        book={editModalState.book}
        focusLangCode={editModalState.focusLangCode}
      />

      {/* Lending & Share Shelf Dialog */}
      <BookLendingShareDialog
        open={lendingDialogState.open}
        onClose={() => setLendingDialogState({ open: false, initialTab: 0, preselectedBookIds: null })}
        initialTab={lendingDialogState.initialTab}
        preselectedBookIds={lendingDialogState.preselectedBookIds}
      />

      {/* Manage Authors / Series Dialog */}
      <Dialog open={isManageModalOpen} onClose={() => setIsManageModalOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
          <span>Autoren & Reihen</span>
          <IconButton size="small" onClick={() => setIsManageModalOpen(false)} sx={{ color: 'text.secondary' }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
          <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.84rem' }}>
            Korrigiere Schreibfehler bei Autoren oder Reihen. Lass „Neuer Name“ leer, um den Eintrag aus allen Büchern zu entfernen.
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 0.75,
              p: 0.5,
              borderRadius: '14px',
              bgcolor: 'background.surfaceVariant',
            }}
          >
            {[
              { id: 'author', label: 'Autor' },
              { id: 'series', label: 'Reihe' },
            ].map(opt => {
              const active = manageType === opt.id;
              return (
                <Box
                  key={opt.id}
                  onClick={() => {
                    setManageType(opt.id);
                    setManageOldName('');
                  }}
                  sx={{
                    py: 0.85,
                    textAlign: 'center',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    fontSize: '0.84rem',
                    fontWeight: active ? 700 : 500,
                    bgcolor: active ? 'background.paper' : 'transparent',
                    color: active ? 'primary.main' : 'text.secondary',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {opt.label}
                </Box>
              );
            })}
          </Box>
          <Autocomplete
            options={manageType === 'author' ? uniqueAuthors : uniqueSeries}
            value={manageOldName}
            onChange={(e, newValue) => setManageOldName(newValue || '')}
            renderInput={(params) => (
              <TextField
                {...params}
                label={manageType === 'author' ? 'Autor auswählen' : 'Reihe auswählen'}
                size="small"
              />
            )}
          />
          <TextField
            label="Neuer Name (leer = entfernen)"
            value={manageNewName}
            onChange={(e) => setManageNewName(e.target.value)}
            size="small"
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setIsManageModalOpen(false)} sx={{ borderRadius: 9999 }}>
            Abbrechen
          </Button>
          <Button
            variant="contained"
            onClick={handleManageRename}
            disabled={!manageOldName}
            sx={{ borderRadius: 9999, px: 3 }}
          >
            Anwenden
          </Button>
        </DialogActions>
      </Dialog>

      {/* Interactive Cover Search Menu Dialog */}
      <Dialog
        open={!!coverPickerBook}
        onClose={() => {
          setCoverPickerBook(null);
          setCoverPickerLang(null);
        }}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" fontWeight={700} sx={{ fontSize: '1.05rem', lineHeight: 1.2 }}>
              Cover auswählen
            </Typography>
            {coverPickerBook && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {coverPickerBook.name}
                {coverPickerLang ? ` · ${getLanguageMeta(coverPickerLang).flag} ${getLanguageMeta(coverPickerLang).label}` : ''}
              </Typography>
            )}
          </Box>
          <IconButton
            size="small"
            onClick={() => {
              setCoverPickerBook(null);
              setCoverPickerLang(null);
            }}
            sx={{ color: 'text.secondary' }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '12px !important' }}>
          {/* Editable Search Bar */}
          <Box
            component="form"
            onSubmit={(e) => {
              e.preventDefault();
              runPickerSearch(pickerQuery, coverPickerLang);
            }}
            sx={{ display: 'flex', gap: 1 }}
          >
            <TextField
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              placeholder="Titel, englischer Titel oder Autor..."
              size="small"
              fullWidth
            />
            <Button
              type="submit"
              variant="contained"
              disabled={!pickerQuery.trim() || pickerLoading}
              startIcon={pickerLoading ? <CircularProgress size={14} color="inherit" /> : <ImageSearchIcon fontSize="small" />}
              sx={{ borderRadius: 9999, px: 2.25, flexShrink: 0 }}
            >
              Suchen
            </Button>
          </Box>

          {/* Search Results Grid */}
          {pickerLoading ? (
            <Box sx={{ py: 5, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
              <CircularProgress size={28} />
              <Typography variant="caption" color="text.secondary">
                Durchsuche Apple Books, Open Library & Google Books...
              </Typography>
            </Box>
          ) : pickerResults.length > 0 ? (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))' },
                gap: 1.25,
                maxHeight: 360,
                overflowY: 'auto',
                pr: 0.5,
              }}
            >
              {pickerResults.map((item, idx) => {
                const currentCover = coverPickerLang
                  ? (getBookEditions(coverPickerBook).find((e) => e.code === coverPickerLang)?.coverUrl || coverPickerBook?.coverUrl)
                  : coverPickerBook?.coverUrl;
                const isSelected = currentCover === item.url;
                return (
                  <Box
                    key={idx}
                    onClick={() => handleSelectPickedCover(item.url)}
                    sx={{
                      p: 1.25,
                      borderRadius: '16px',
                      bgcolor: 'background.surfaceVariant',
                      border: '2px solid',
                      borderColor: isSelected ? 'primary.main' : 'transparent',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                      gap: 0.75,
                      transition: 'border-color 0.15s ease, transform 0.15s ease',
                      '&:hover': {
                        borderColor: 'primary.main',
                        transform: 'translateY(-2px)',
                      },
                    }}
                  >
                    <BookCover coverUrl={item.url} title={item.title} width={72} height={106} borderRadius="8px" />
                    <Typography
                      variant="caption"
                      fontWeight={600}
                      sx={{
                        lineHeight: 1.2,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {item.title}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.64rem' }}>
                      {item.source}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          ) : (typeof navigator !== 'undefined' && navigator.onLine === false) ? (
            <Box sx={{ p: 3, textAlign: 'center', borderRadius: '14px', bgcolor: 'background.surfaceVariant', border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="body2" fontWeight={600} gutterBottom>
                Offline – Keine Online-Suche möglich
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Ohne Internetverbindung können keine neuen Cover geladen werden. Sobald du wieder online bist, funktioniert die Suche automatisch.
              </Typography>
            </Box>
          ) : pickerSearched ? (
            <Box sx={{ p: 3, textAlign: 'center', borderRadius: '14px', bgcolor: 'background.surfaceVariant', border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="body2" fontWeight={600} gutterBottom>
                Keine Treffer für „{pickerQuery}“
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Tipp: Probiere einen kürzeren Titel, den englischen Originaltitel oder füge unten direkt eine Bild-URL ein.
              </Typography>
            </Box>
          ) : null}

          {/* Manual URL Fallback */}
          <Box sx={{ display: 'flex', gap: 1, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
            <TextField
              label="Oder eigene Bild-URL"
              value={pickerCustomUrl}
              onChange={(e) => setPickerCustomUrl(e.target.value)}
              placeholder="https://..."
              size="small"
              fullWidth
            />
            <Button
              variant="outlined"
              onClick={() => handleSelectPickedCover(pickerCustomUrl.trim() || null)}
              disabled={!pickerCustomUrl.trim()}
              sx={{ borderRadius: '10px', flexShrink: 0 }}
            >
              Nutzen
            </Button>
          </Box>
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'space-between', px: 3, pb: 2.5 }}>
          {coverPickerBook?.coverUrl ? (
            <Button color="error" onClick={() => handleSelectPickedCover(null)} sx={{ borderRadius: '10px' }}>
              Cover entfernen
            </Button>
          ) : <Box />}
          <Button
            onClick={() => {
              setCoverPickerBook(null);
              setCoverPickerLang(null);
            }}
            sx={{ borderRadius: '10px' }}
          >
            Schließen
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Book / Language Edition Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteConfirmEntry)}
        onClose={() => setDeleteConfirmEntry(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ pb: 1 }}>
          {deleteConfirmEntry?.isMultiLang ? 'Ausgabe entfernen?' : 'Buch löschen?'}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {deleteConfirmEntry?.isMultiLang
              ? `Nur die ${deleteConfirmEntry.langMeta?.label || deleteConfirmEntry.langCode?.toUpperCase()}-Ausgabe von „${deleteConfirmEntry.book.name}“ entfernen? Die andere Sprache bleibt erhalten.`
              : `Möchtest du „${deleteConfirmEntry?.book?.name || ''}“ wirklich dauerhaft aus deiner Bibliothek löschen?`}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setDeleteConfirmEntry(null)} sx={{ borderRadius: '10px' }}>
            Abbrechen
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={executeDeleteEntry}
            sx={{ borderRadius: '10px', px: 2.5 }}
          >
            {deleteConfirmEntry?.isMultiLang ? 'Entfernen' : 'Löschen'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default BookManager;
