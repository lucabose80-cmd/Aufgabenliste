import { useState, useMemo, useEffect } from 'react';
import {
  Box, Dialog, DialogTitle, DialogContent, DialogActions,
  Typography, TextField, Button, IconButton, Autocomplete,
  Tooltip, CircularProgress, Collapse
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import SaveIcon from '@mui/icons-material/Save';
import ImageSearchIcon from '@mui/icons-material/ImageSearch';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import TranslateIcon from '@mui/icons-material/Translate';
import CollectionsBookmarkIcon from '@mui/icons-material/CollectionsBookmark';
import StarIcon from '@mui/icons-material/Star';
import TuneIcon from '@mui/icons-material/Tune';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import { useTaskContext } from '../context/TaskContext';
import BookCover from './BookCover';
import EditionCoverPickerDialog from './EditionCoverPickerDialog';
import { LanguagePicker } from './LanguageBadge';
import { searchBookCovers, fetchBestBookCover, fetchBookDescription } from '../utils/bookCoverApi';
import {
  normalizeLanguages,
  normalizeLanguageEditions,
  getLanguageMeta,
} from '../utils/bookLanguages';
import {
  PRESET_BOOK_CATEGORIES,
  normalizeCategories,
  PRESET_BOOK_TAGS,
  normalizeTags,
} from '../utils/bookCategories';
import { getSessionsForBookEdition } from '../utils/bookStats';

const PHYSICAL_FORMATS = ['Taschenbuch', 'Hardcover', 'Sonderausgabe'];

const BookEditDialogBody = ({ book, focusLangCode, onClose }) => {
  const {
    books,
    readingSessions,
    addBook,
    updateBook,
    triggerBookCompletionModal,
  } = useTaskContext();

  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const isEditing = Boolean(book);

  const initialLangs = useMemo(() => (book ? normalizeLanguages(book) : []), [book]);
  const initialEditions = useMemo(
    () =>
      book
        ? normalizeLanguageEditions(
            initialLangs,
            book.languageEditions || {},
            book.coverUrl || null,
            !!book.completed,
            book.rating || null,
            book.notes || '',
            book.totalPages || null,
            !!book.planned
          )
        : {},
    [book, initialLangs]
  );

  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const [formName, setFormName] = useState(book?.name || '');
  const [formAuthor, setFormAuthor] = useState(book?.author || '');
  const [formSeries, setFormSeries] = useState(book?.series || '');
  const [formSeriesNumber, setFormSeriesNumber] = useState(book?.seriesNumber ? String(book.seriesNumber) : '');
  const [formUniverse, setFormUniverse] = useState(book?.universe || '');
  const [formTotalPages, setFormTotalPages] = useState(book?.totalPages ? String(book.totalPages) : '');
  const [formWordsPerPage, setFormWordsPerPage] = useState(book?.wordsPerPage ? String(book.wordsPerPage) : '');
  const [formCoverUrl, setFormCoverUrl] = useState(book?.coverUrl || '');
  const [formRating, setFormRating] = useState(book?.rating ?? null);
  const [formNotes, setFormNotes] = useState(book?.notes || '');
  const [formDescription, setFormDescription] = useState(book?.description || '');
  const [formCompleted, setFormCompleted] = useState(Boolean(book?.completed));
  const [formPlanned, setFormPlanned] = useState(Boolean(book && !book.completed && book.planned));
  const [formLanguages, setFormLanguages] = useState(initialLangs);
  const [formEditions, setFormEditions] = useState(initialEditions);
  const [formCategories, setFormCategories] = useState(() => (book ? normalizeCategories(book) : []));
  const [formTags, setFormTags] = useState(() => (book ? normalizeTags(book) : []));
  const [formReviewLang, setFormReviewLang] = useState(() =>
    focusLangCode && initialLangs.includes(focusLangCode) ? focusLangCode : (initialLangs[0] || null)
  );
  const [formOwnedPhysical, setFormOwnedPhysical] = useState(Boolean(book?.ownedPhysical || book?.lentTo));
  const [formPhysicalFormat, setFormPhysicalFormat] = useState(book?.physicalFormat || '');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [coverCandidates, setCoverCandidates] = useState([]);
  const [isSearchingCovers, setIsSearchingCovers] = useState(false);
  const [coverSearchDone, setCoverSearchDone] = useState(false);
  const [autoFillNotice, setAutoFillNotice] = useState('');
  const [isFetchingDesc, setIsFetchingDesc] = useState(false);
  const [descNotice, setDescNotice] = useState('');
  const [editionCoverPicker, setEditionCoverPicker] = useState(null);

  const uniqueAuthors = useMemo(() => Array.from(new Set(books.map((b) => b.author).filter(Boolean))), [books]);
  const uniqueSeries = useMemo(() => Array.from(new Set(books.map((b) => b.series).filter(Boolean))), [books]);
  const uniqueUniverses = useMemo(() => Array.from(new Set(books.map((b) => b.universe).filter(Boolean))), [books]);
  const availableCategories = useMemo(() => {
    const set = new Set();
    books.forEach((b) => normalizeCategories(b).forEach((c) => set.add(c)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [books]);
  const availableTags = useMemo(() => {
    const set = new Set();
    books.forEach((b) => normalizeTags(b).forEach((t) => set.add(t)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [books]);

  const seriesAuthorMap = useMemo(
    () =>
      books.reduce((acc, b) => {
        if (b.series && b.author) acc[b.series] = b.author;
        return acc;
      }, {}),
    [books]
  );

  // Current max read page hint when editing
  const currentMaxReadPage = useMemo(() => {
    if (!book) return 0;
    const focusLang = formLanguages.length >= 2 ? (formReviewLang || formLanguages[0]) : null;
    const sessions = getSessionsForBookEdition(book, readingSessions, focusLang);
    if (sessions.length === 0) return 0;
    const maxEnd = Math.max(0, ...sessions.map((s) => s.endedOnPage || 0));
    return maxEnd > 0 ? maxEnd : sessions.reduce((acc, s) => acc + (s.amount || 0), 0);
  }, [book, readingSessions, formLanguages, formReviewLang]);

  const handleSeriesInput = (newValue) => {
    setFormSeries(newValue);
    if (seriesAuthorMap[newValue] && !formAuthor) {
      setFormAuthor(seriesAuthorMap[newValue]);
    }
  };

  const handleSearchCovers = async () => {
    if (!formName.trim() || !isOnline) return;
    setIsSearchingCovers(true);
    setCoverSearchDone(false);
    setAutoFillNotice('');
    const primaryLang = formLanguages[0] || null;
    const results = await searchBookCovers(formName, formAuthor, primaryLang);
    setCoverCandidates(results);
    setIsSearchingCovers(false);
    setCoverSearchDone(true);
  };

  const handleFetchDescription = async () => {
    if (!formName.trim() || !isOnline || isFetchingDesc) return;
    setIsFetchingDesc(true);
    setDescNotice('');
    try {
      const desc = await fetchBookDescription(formName, formAuthor, formLanguages[0] || null);
      if (desc) {
        setFormDescription(desc);
        setDescNotice('Klappentext übernommen');
      } else {
        setDescNotice('Kein Klappentext gefunden');
      }
    } catch {
      setDescNotice('Klappentext-Suche fehlgeschlagen');
    } finally {
      setIsFetchingDesc(false);
    }
  };

  const handlePickSearchCandidate = (cand) => {
    const url = cand.url || '';
    setFormCoverUrl(url);
    if (formLanguages.length > 0 && url) {
      const primaryCode = formLanguages[0];
      setFormEditions((prev) => ({
        ...prev,
        [primaryCode]: {
          ...prev[primaryCode],
          coverUrl: url,
          completed: prev[primaryCode]?.completed ?? false,
        },
      }));
    }
    const filled = ['Cover'];
    if (cand.author && (!formAuthor.trim() || !isEditing)) {
      setFormAuthor(cand.author);
      filled.push('Autor');
    }
    if (cand.pageCount && (!formTotalPages || !isEditing)) {
      setFormTotalPages(String(cand.pageCount));
      filled.push(`${cand.pageCount} Seiten`);
    }
    if (Array.isArray(cand.categories) && cand.categories.length > 0 && formCategories.length === 0) {
      const normalized = normalizeCategories(cand.categories);
      if (normalized.length > 0) {
        setFormCategories(normalized);
        filled.push('Kategorie');
      }
    }
    if (Array.isArray(cand.tags) && cand.tags.length > 0 && formTags.length === 0) {
      const normalized = normalizeTags(cand.tags);
      if (normalized.length > 0) {
        setFormTags(normalized);
        filled.push('Tags');
      }
    }
    if (cand.description && (!formDescription.trim() || !isEditing)) {
      setFormDescription(cand.description);
      filled.push('Klappentext');
    }
    setAutoFillNotice(`Übernommen: ${filled.join(', ')}`);
  };

  // Enforce choosing a cover for English or any 2nd+ language when online; allow offline saving
  const missingEditionCoverLangs = useMemo(() => {
    if (!isOnline) return [];
    return formLanguages.filter((code, idx) => {
      const requiresCover = code === 'en' || idx >= 1;
      if (!requiresCover) return false;
      const edCover = formEditions[code]?.coverUrl || (idx === 0 ? formCoverUrl.trim() : '');
      return !edCover;
    });
  }, [formLanguages, formEditions, formCoverUrl, isOnline]);

  const singleLangCode = formLanguages.length === 1 ? formLanguages[0] : null;
  const heroStatus = useMemo(() => {
    if (singleLangCode) {
      const ed = formEditions[singleLangCode];
      if (ed?.completed) return 'completed';
      if (ed?.planned) return 'planned';
      return 'active';
    }
    if (formCompleted) return 'completed';
    if (formPlanned) return 'planned';
    return 'active';
  }, [singleLangCode, formEditions, formCompleted, formPlanned]);

  const handleSetHeroStatus = (nextStatus) => {
    const isComp = nextStatus === 'completed';
    const isPlan = nextStatus === 'planned';
    setFormCompleted(isComp);
    setFormPlanned(isPlan);
    if (singleLangCode) {
      setFormEditions((prev) => ({
        ...prev,
        [singleLangCode]: {
          ...prev[singleLangCode],
          coverUrl: prev[singleLangCode]?.coverUrl || formCoverUrl.trim() || null,
          completed: isComp,
          planned: isPlan,
        },
      }));
    }
  };

  const heroCoverPreview = useMemo(() => {
    if (formCoverUrl.trim()) return formCoverUrl.trim();
    if (formLanguages.length > 0) {
      return formEditions[formLanguages[0]]?.coverUrl || '';
    }
    return '';
  }, [formCoverUrl, formLanguages, formEditions]);

  const handleSaveBook = async () => {
    if (!formName.trim() || missingEditionCoverLangs.length > 0) return;

    let wordsToSave = formWordsPerPage;
    if (!isEditing && !wordsToSave) {
      const similarBooks = books.filter(
        (b) =>
          b.wordsPerPage &&
          ((formAuthor && b.author === formAuthor) || (formSeries && b.series === formSeries))
      );
      if (similarBooks.length > 0) {
        const avg = similarBooks.reduce((acc, b) => acc + parseInt(b.wordsPerPage, 10), 0) / similarBooks.length;
        wordsToSave = Math.round(avg).toString();
      }
    }

    let finalCoverUrl = formCoverUrl.trim() || null;
    if (!isEditing && !finalCoverUrl && isOnline) {
      try {
        finalCoverUrl = await fetchBestBookCover(formName, formAuthor, formLanguages[0] || null);
      } catch {
        finalCoverUrl = null;
      }
    }

    const primaryCode = formLanguages[0] || null;
    const primaryRating = primaryCode && formEditions[primaryCode]
      ? (formEditions[primaryCode].rating ?? null)
      : formRating;
    const primaryNotes = primaryCode && formEditions[primaryCode]
      ? (formEditions[primaryCode].notes ?? '')
      : formNotes;
    const parsedTotalPages = formTotalPages ? parseInt(formTotalPages, 10) : null;

    const normalizedEditions = normalizeLanguageEditions(
      formLanguages,
      formEditions,
      finalCoverUrl,
      formCompleted,
      primaryRating,
      primaryNotes,
      parsedTotalPages,
      formPlanned
    );

    // Keep single-language edition page count synced with the form input
    if (formLanguages.length === 1 && normalizedEditions[formLanguages[0]]) {
      normalizedEditions[formLanguages[0]].totalPages = parsedTotalPages && parsedTotalPages > 0 ? parsedTotalPages : null;
    }

    // Track if saving causes a fresh completion (manual toggle or reduced page count)
    let newlyCompletedLang = null;
    let bookJustCompleted = false;

    if (book) {
      if (formLanguages.length > 0) {
        formLanguages.forEach((code) => {
          const ed = normalizedEditions[code];
          if (!ed) return;
          const prevEd = initialEditions[code];
          const wasDone = prevEd ? !!prevEd.completed : (initialLangs[0] === code && !!book.completed);

          if (!ed.completed && !ed.planned) {
            const sessions = getSessionsForBookEdition(book, readingSessions, formLanguages.length >= 2 ? code : null);
            if (sessions.length > 0) {
              const maxEnded = Math.max(0, ...sessions.map((s) => s.endedOnPage || 0));
              const read = maxEnded > 0 ? maxEnded : sessions.reduce((acc, s) => acc + (s.amount || 0), 0);
              const total = Number(ed.totalPages || parsedTotalPages) || 0;
              if (total > 0 && read >= total) {
                normalizedEditions[code] = { ...ed, completed: true, planned: false };
              }
            }
          }

          if (!wasDone && normalizedEditions[code].completed && !newlyCompletedLang) {
            const hasNewReview = normalizedEditions[code].rating != null || Boolean(normalizedEditions[code].notes?.trim());
            if (!hasNewReview) {
              bookJustCompleted = true;
              newlyCompletedLang = code;
            }
          }
        });
      } else {
        let nextComp = formCompleted;
        if (!nextComp && !formPlanned && parsedTotalPages > 0) {
          const sessions = getSessionsForBookEdition(book, readingSessions, null);
          if (sessions.length > 0) {
            const maxEnded = Math.max(0, ...sessions.map((s) => s.endedOnPage || 0));
            const read = maxEnded > 0 ? maxEnded : sessions.reduce((acc, s) => acc + (s.amount || 0), 0);
            if (read >= parsedTotalPages) {
              nextComp = true;
            }
          }
        }
        if (!book.completed && nextComp) {
          const hasNewReview = primaryRating != null || Boolean(primaryNotes?.trim());
          if (!hasNewReview) {
            bookJustCompleted = true;
          }
        }
        const ownershipPayload = {
          ownedPhysical: formOwnedPhysical,
          physicalFormat: formOwnedPhysical ? formPhysicalFormat : '',
          description: formDescription.trim(),
        };
        updateBook(
          book.id,
          formName,
          formAuthor,
          formSeries,
          nextComp,
          wordsToSave,
          formSeriesNumber,
          formUniverse,
          formTotalPages,
          finalCoverUrl,
          primaryRating,
          primaryNotes,
          formLanguages,
          normalizedEditions,
          formCategories,
          formTags,
          nextComp ? false : formPlanned,
          ownershipPayload
        );
        onClose();
        if (bookJustCompleted) {
          triggerBookCompletionModal(book.id, null);
        }
        return;
      }

      updateBook(
        book.id,
        formName,
        formAuthor,
        formSeries,
        undefined,
        wordsToSave,
        formSeriesNumber,
        formUniverse,
        formTotalPages,
        finalCoverUrl,
        primaryRating,
        primaryNotes,
        formLanguages,
        normalizedEditions,
        formCategories,
        formTags,
        formPlanned,
        {
          ownedPhysical: formOwnedPhysical,
          physicalFormat: formOwnedPhysical ? formPhysicalFormat : '',
          description: formDescription.trim(),
        }
      );
      onClose();
      if (bookJustCompleted) {
        triggerBookCompletionModal(book.id, newlyCompletedLang);
      }
      return;
    }

    addBook(
      formName,
      formAuthor,
      formSeries,
      wordsToSave,
      formSeriesNumber,
      formUniverse,
      formTotalPages,
      finalCoverUrl,
      primaryRating,
      primaryNotes,
      formLanguages,
      normalizedEditions,
      formCategories,
      formTags,
      formPlanned,
      formCompleted,
      {
        ownedPhysical: formOwnedPhysical,
        physicalFormat: formOwnedPhysical ? formPhysicalFormat : '',
        description: formDescription.trim(),
      }
    );
    onClose();
  };

  const sectionCardSx = {
    p: 2,
    borderRadius: '18px',
    bgcolor: 'background.surfaceVariant',
    border: '1px solid',
    borderColor: 'divider',
    display: 'flex',
    flexDirection: 'column',
    gap: 1.5,
  };

  return (
    <>
      <DialogTitle
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pb: 1.25,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <span>{isEditing ? 'Buch bearbeiten' : 'Neues Buch hinzufügen'}</span>
        <IconButton size="small" onClick={onClose} sx={{ color: 'text.secondary' }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '16px !important' }}>
        {/* Hero Preview Card */}
        <Box
          sx={{
            p: 1.75,
            borderRadius: '20px',
            background: isDark
              ? `linear-gradient(135deg, ${alpha(theme.palette.primary.main, 0.16)} 0%, ${alpha(theme.palette.secondary.main, 0.08)} 100%)`
              : `linear-gradient(135deg, ${alpha(theme.palette.primary.main, 0.1)} 0%, ${alpha(theme.palette.secondary.main, 0.05)} 100%)`,
            border: '1px solid',
            borderColor: alpha(theme.palette.primary.main, isDark ? 0.28 : 0.18),
            display: 'flex',
            gap: 1.75,
            alignItems: 'center',
          }}
        >
          <Box
            onClick={() => {
              const targetLang = formLanguages[0] || 'de';
              setEditionCoverPicker({
                langCode: targetLang,
                isNewEdition: false,
                initialCoverUrl: heroCoverPreview,
                bookTitle: formName,
                bookAuthor: formAuthor,
              });
            }}
            sx={{ position: 'relative', cursor: 'pointer', flexShrink: 0, '&:hover': { opacity: 0.9 } }}
            title="Cover wählen / ändern"
          >
            <BookCover
              coverUrl={heroCoverPreview}
              title={formName}
              width={72}
              height={108}
              borderRadius="12px"
              sx={{
                boxShadow: isDark ? '0 8px 20px rgba(0,0,0,0.5)' : '0 4px 14px rgba(0,0,0,0.14)',
              }}
            />
            <Box
              sx={{
                position: 'absolute',
                bottom: 4,
                right: 4,
                width: 22,
                height: 22,
                borderRadius: '50%',
                bgcolor: 'rgba(23, 20, 18, 0.88)',
                color: '#F3ECE4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ImageSearchIcon sx={{ fontSize: 12 }} />
            </Box>
          </Box>

          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.85 }}>
            <Box>
              <Typography
                variant="subtitle1"
                fontWeight={700}
                sx={{
                  fontSize: '1rem',
                  lineHeight: 1.25,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {formName.trim() || 'Neues Buch'}
              </Typography>
              {(formAuthor.trim() || formSeries.trim()) && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{
                    display: 'block',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {[
                    formAuthor.trim(),
                    formSeries.trim()
                      ? `${formSeries.trim()}${formSeriesNumber ? ` · Bd. ${formSeriesNumber}` : ''}`
                      : null,
                  ].filter(Boolean).join(' · ')}
                </Typography>
              )}
            </Box>

            {/* Quick 3-state status selector for single/no-language books */}
            {formLanguages.length <= 1 && (
              <Box
                sx={{
                  display: 'inline-grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 0.4,
                  p: 0.35,
                  borderRadius: 9999,
                  bgcolor: 'background.paper',
                  border: '1px solid',
                  borderColor: 'divider',
                  alignSelf: 'flex-start',
                }}
              >
                {[
                  { id: 'active', label: 'Aktiv', color: 'primary' },
                  { id: 'planned', label: 'SUB', color: 'secondary' },
                  ...(isEditing ? [{ id: 'completed', label: 'Gelesen', color: 'success' }] : []),
                ].map((opt) => {
                  const active = heroStatus === opt.id;
                  return (
                    <Box
                      key={opt.id}
                      onClick={() => handleSetHeroStatus(opt.id)}
                      sx={{
                        px: 1.1,
                        py: 0.28,
                        borderRadius: 9999,
                        textAlign: 'center',
                        cursor: 'pointer',
                        userSelect: 'none',
                        fontSize: '0.68rem',
                        fontWeight: active ? 700 : 500,
                        bgcolor: active
                          ? alpha(theme.palette[opt.color].main, isDark ? 0.24 : 0.14)
                          : 'transparent',
                        color: active ? `${opt.color}.main` : 'text.secondary',
                        transition: 'all 0.12s ease',
                      }}
                    >
                      {opt.label}
                    </Box>
                  );
                })}
              </Box>
            )}

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant="contained"
                startIcon={isSearchingCovers ? <CircularProgress size={13} color="inherit" /> : <ImageSearchIcon sx={{ fontSize: 15 }} />}
                onClick={handleSearchCovers}
                disabled={!formName.trim() || isSearchingCovers || !isOnline}
                sx={{ borderRadius: 9999, px: 1.5, py: 0.35, fontSize: '0.74rem' }}
              >
                {isSearchingCovers ? 'Suche...' : 'Auto-Fill suchen'}
              </Button>
              {formCoverUrl && (
                <Tooltip title="Cover entfernen">
                  <IconButton
                    size="small"
                    color="error"
                    onClick={() => setFormCoverUrl('')}
                    sx={{ bgcolor: alpha(theme.palette.error.main, 0.1) }}
                  >
                    <DeleteOutlineIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Tooltip>
              )}
            </Box>
            {!isOnline && (
              <Typography variant="caption" color="warning.main" fontWeight={600} sx={{ fontSize: '0.68rem' }}>
                Offline — Auto-Fill benötigt Internet; Speichern klappt trotzdem lokal.
              </Typography>
            )}
          </Box>
        </Box>

        {autoFillNotice && (
          <Typography variant="caption" color="success.main" fontWeight={600} sx={{ px: 0.5 }}>
            ✓ {autoFillNotice}
          </Typography>
        )}

        {/* Auto-Fill Search Results Strip */}
        {coverCandidates.length > 0 && (
          <Box sx={{ px: 0.25 }}>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.85 }}>
              Treffer antippen (übernimmt Cover, Autor, Seitenzahl &amp; Genre):
            </Typography>
            <Box sx={{ display: 'flex', gap: 1.15, overflowX: 'auto', pb: 0.5 }}>
              {coverCandidates.map((cand, idx) => {
                const selected = formCoverUrl === cand.url;
                return (
                  <Box
                    key={idx}
                    onClick={() => handlePickSearchCandidate(cand)}
                    sx={{
                      cursor: 'pointer',
                      p: 1,
                      width: 104,
                      borderRadius: '14px',
                      border: '2px solid',
                      borderColor: selected ? 'primary.main' : 'transparent',
                      bgcolor: selected ? alpha(theme.palette.primary.main, 0.14) : 'background.surfaceVariant',
                      flexShrink: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                      gap: 0.5,
                      transition: 'border-color 0.15s ease',
                    }}
                  >
                    <BookCover coverUrl={cand.url} title={cand.title} width={52} height={78} borderRadius="7px" />
                    <Typography
                      variant="caption"
                      fontWeight={600}
                      sx={{
                        fontSize: '0.68rem',
                        lineHeight: 1.15,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {cand.title}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.62rem', lineHeight: 1.1 }}>
                      {cand.pageCount ? `${cand.pageCount} S.` : cand.source}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}
        {coverSearchDone && coverCandidates.length === 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>
            Kein passender Treffer gefunden. Du kannst unten unter „Erweitert“ direkt eine Bild-URL einfügen.
          </Typography>
        )}

        {/* Section 1: Basisinfos */}
        <Box sx={sectionCardSx}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <MenuBookIcon sx={{ fontSize: 16, color: 'primary.main' }} />
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Basisinfos
              </Typography>
            </Box>
            {isEditing && currentMaxReadPage > 0 && (
              <Box
                sx={{
                  px: 1,
                  py: 0.15,
                  borderRadius: 9999,
                  bgcolor: alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12),
                  color: 'primary.main',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                Aktuell auf S. {currentMaxReadPage}
              </Box>
            )}
          </Box>

          <TextField
            label="Titel *"
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
            size="small"
            fullWidth
            autoFocus={!isEditing}
            sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
          />

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.6fr 1fr' }, gap: 1.25 }}>
            <Autocomplete
              freeSolo
              options={uniqueAuthors}
              value={formAuthor}
              onInputChange={(_, newValue) => setFormAuthor(newValue)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Autor"
                  size="small"
                  fullWidth
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
                />
              )}
            />
            <TextField
              label="Gesamtseiten"
              type="number"
              value={formTotalPages}
              onChange={(e) => setFormTotalPages(e.target.value)}
              size="small"
              fullWidth
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
            />
          </Box>
        </Box>

        {/* Section 2: Sprachen & Ausgaben */}
        <Box sx={sectionCardSx}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <TranslateIcon sx={{ fontSize: 16, color: 'primary.main' }} />
            <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Sprache(n) &amp; Ausgaben
            </Typography>
          </Box>

          <LanguagePicker
            value={formLanguages}
            onToggleLanguage={(code, isActive) => {
              if (isActive) {
                const nextLangs = formLanguages.filter((c) => c !== code);
                setFormLanguages(nextLangs);
                setFormEditions((prev) => {
                  const copy = { ...prev };
                  delete copy[code];
                  return copy;
                });
                if (formReviewLang === code) {
                  setFormReviewLang(nextLangs[0] || null);
                }
                return;
              }
              if ((code === 'en' || formLanguages.length >= 1) && isOnline) {
                setEditionCoverPicker({
                  langCode: code,
                  isNewEdition: true,
                  initialCoverUrl: formEditions[code]?.coverUrl || '',
                  bookTitle: formName,
                  bookAuthor: formAuthor,
                });
              } else {
                const nextLangs = normalizeLanguages([...formLanguages, code]);
                const isFirstAndOnly = formLanguages.length === 0;
                setFormLanguages(nextLangs);
                setFormEditions((prev) => ({
                  ...prev,
                  [code]: {
                    coverUrl: isFirstAndOnly ? (formCoverUrl.trim() || null) : null,
                    completed: isFirstAndOnly ? formCompleted : false,
                    planned: isFirstAndOnly ? (!formCompleted && formPlanned) : false,
                    rating: isFirstAndOnly ? (formRating ?? null) : null,
                    notes: isFirstAndOnly ? (formNotes || '') : '',
                    totalPages: isFirstAndOnly && formTotalPages ? parseInt(formTotalPages, 10) : null,
                  },
                }));
                setFormReviewLang(code);
              }
            }}
          />

          {formLanguages.length >= 1 && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {formLanguages.map((code, idx) => {
                const meta = getLanguageMeta(code);
                const ed = formEditions[code] || {
                  coverUrl: idx === 0 ? (formCoverUrl.trim() || null) : null,
                  completed: false,
                  planned: idx === 0 ? formPlanned : false,
                  rating: idx === 0 ? formRating : null,
                  notes: idx === 0 ? formNotes : '',
                  totalPages: idx === 0 && formTotalPages ? parseInt(formTotalPages, 10) : null,
                };
                const edCover = ed.coverUrl || (idx === 0 ? (formCoverUrl.trim() || null) : null);
                const needsCover = isOnline && (code === 'en' || idx >= 1) && !edCover;
                const edStatus = ed.completed ? 'completed' : (ed.planned ? 'planned' : 'active');

                return (
                  <Box
                    key={code}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 1.15,
                      p: 1.1,
                      borderRadius: '14px',
                      bgcolor: 'background.paper',
                      border: '1px solid',
                      borderColor: needsCover ? 'warning.main' : 'divider',
                    }}
                  >
                    <BookCover coverUrl={edCover} title={formName} width={36} height={54} borderRadius="7px" />
                    <Box sx={{ flex: 1, minWidth: 96 }}>
                      <Typography variant="body2" fontWeight={700} sx={{ fontSize: '0.84rem' }}>
                        {meta.flag} {meta.label}
                      </Typography>
                      <Typography variant="caption" color={needsCover ? 'warning.main' : 'text.secondary'} sx={{ display: 'block', fontSize: '0.68rem' }}>
                        {needsCover
                          ? 'Cover erforderlich — bitte wählen'
                          : (edCover ? 'Cover gewählt' : 'Standard-Cover')}
                      </Typography>
                    </Box>
                    {formLanguages.length >= 2 && (
                      <TextField
                        label="Seiten"
                        type="number"
                        size="small"
                        value={ed.totalPages ?? ''}
                        placeholder={formTotalPages || '—'}
                        onChange={(e) => {
                          const val = e.target.value ? parseInt(e.target.value, 10) : null;
                          setFormEditions((prev) => ({
                            ...prev,
                            [code]: {
                              ...ed,
                              coverUrl: edCover,
                              totalPages: val && val > 0 ? val : null,
                            },
                          }));
                        }}
                        sx={{ width: 82 }}
                        slotProps={{ htmlInput: { style: { fontSize: '0.78rem', padding: '6px 8px' } } }}
                      />
                    )}
                    <Tooltip title="Status wechseln: Aktiv → SUB → Gelesen">
                      <Box
                        onClick={() => {
                          const nextCompleted = edStatus === 'planned';
                          const nextPlanned = edStatus === 'active';
                          setFormEditions((prev) => ({
                            ...prev,
                            [code]: {
                              ...ed,
                              coverUrl: edCover,
                              completed: nextCompleted,
                              planned: nextPlanned,
                            },
                          }));
                          if (formLanguages.length === 1) {
                            setFormCompleted(nextCompleted);
                            setFormPlanned(nextPlanned);
                          }
                        }}
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.35,
                          px: 1,
                          py: 0.35,
                          borderRadius: 9999,
                          cursor: 'pointer',
                          userSelect: 'none',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          bgcolor: edStatus === 'completed'
                            ? alpha(theme.palette.success.main, isDark ? 0.2 : 0.14)
                            : edStatus === 'planned'
                              ? alpha(theme.palette.secondary.main, isDark ? 0.2 : 0.14)
                              : alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12),
                          color: edStatus === 'completed'
                            ? 'success.main'
                            : edStatus === 'planned'
                              ? 'secondary.main'
                              : 'primary.main',
                        }}
                      >
                        {edStatus === 'completed' ? (
                          <CheckCircleIcon sx={{ fontSize: 13 }} />
                        ) : edStatus === 'planned' ? (
                          <BookmarkBorderIcon sx={{ fontSize: 13 }} />
                        ) : (
                          <CheckCircleOutlinedIcon sx={{ fontSize: 13 }} />
                        )}
                        {edStatus === 'completed' ? 'Gelesen' : edStatus === 'planned' ? 'SUB' : 'Aktiv'}
                      </Box>
                    </Tooltip>
                    <Button
                      size="small"
                      variant={needsCover ? 'contained' : 'outlined'}
                      color={needsCover ? 'warning' : 'primary'}
                      onClick={() => {
                        setEditionCoverPicker({
                          langCode: code,
                          isNewEdition: false,
                          initialCoverUrl: edCover || '',
                          bookTitle: formName,
                          bookAuthor: formAuthor,
                        });
                      }}
                      sx={{ borderRadius: 9999, px: 1.4, minWidth: 'auto', fontSize: '0.72rem' }}
                    >
                      {edCover ? 'Cover' : 'Cover wählen'}
                    </Button>
                  </Box>
                );
              })}
            </Box>
          )}
        </Box>

        {/* Section 3: Reihe, Universum & Einordnung */}
        <Box sx={sectionCardSx}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <CollectionsBookmarkIcon sx={{ fontSize: 16, color: 'secondary.main' }} />
            <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Reihe, Universum &amp; Einordnung
            </Typography>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 1.25 }}>
            <Autocomplete
              freeSolo
              options={uniqueSeries}
              value={formSeries}
              onInputChange={(_, newValue) => handleSeriesInput(newValue)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Reihe"
                  size="small"
                  fullWidth
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
                />
              )}
            />
            <TextField
              label="Band"
              type="number"
              value={formSeriesNumber}
              onChange={(e) => setFormSeriesNumber(e.target.value)}
              size="small"
              fullWidth
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
            />
          </Box>

          <Autocomplete
            freeSolo
            options={uniqueUniverses}
            value={formUniverse}
            onInputChange={(_, newValue) => setFormUniverse(newValue)}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Universum"
                size="small"
                fullWidth
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
              />
            )}
          />

          <Autocomplete
            multiple
            freeSolo
            size="small"
            options={Array.from(new Set([...PRESET_BOOK_CATEGORIES, ...availableCategories]))}
            value={formCategories}
            onChange={(_, val) => setFormCategories(normalizeCategories(val))}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Kategorie / Genre (optional)"
                placeholder={formCategories.length === 0 ? 'z. B. Romantasy, Fantasy, Thriller...' : ''}
                size="small"
                fullWidth
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
              />
            )}
          />

          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            <Autocomplete
              multiple
              freeSolo
              size="small"
              options={Array.from(new Set([...PRESET_BOOK_TAGS, ...availableTags]))}
              value={formTags}
              onChange={(_, val) => setFormTags(normalizeTags(val))}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Tags / Elemente (optional)"
                  placeholder={formTags.length === 0 ? 'z. B. Magie, Drachen, Schwertkampf, Moderne...' : ''}
                  size="small"
                  fullWidth
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
                />
              )}
            />
            <Box sx={{ display: 'flex', gap: 0.55, overflowX: 'auto', pb: 0.25 }}>
              {PRESET_BOOK_TAGS.slice(0, 12).map((tag) => {
                const active = formTags.includes(tag);
                return (
                  <Box
                    key={tag}
                    onClick={() => {
                      setFormTags((prev) =>
                        prev.includes(tag) ? prev.filter((t) => t !== tag) : normalizeTags([...prev, tag])
                      );
                    }}
                    sx={{
                      px: 1,
                      py: 0.25,
                      borderRadius: 9999,
                      cursor: 'pointer',
                      userSelect: 'none',
                      flexShrink: 0,
                      fontSize: '0.68rem',
                      fontWeight: active ? 700 : 500,
                      bgcolor: active
                        ? alpha(theme.palette.secondary.main, isDark ? 0.24 : 0.14)
                        : 'background.paper',
                      border: '1px solid',
                      borderColor: active ? 'secondary.main' : 'divider',
                      color: active ? 'secondary.main' : 'text.secondary',
                      transition: 'all 0.12s ease',
                    }}
                  >
                    {active ? `✓ ${tag}` : `+ ${tag}`}
                  </Box>
                );
              })}
            </Box>
          </Box>
        </Box>

        {/* Section 4: Bewertung & Kommentar */}
        {(() => {
          const activeReviewLang = formLanguages.length >= 2
            ? (formReviewLang && formLanguages.includes(formReviewLang) ? formReviewLang : formLanguages[0])
            : (formLanguages[0] || null);
          const activeReviewMeta = activeReviewLang ? getLanguageMeta(activeReviewLang) : null;
          const currentRating = activeReviewLang && formEditions[activeReviewLang]
            ? (formEditions[activeReviewLang].rating ?? null)
            : formRating;
          const currentNotes = activeReviewLang && formEditions[activeReviewLang]
            ? (formEditions[activeReviewLang].notes ?? '')
            : formNotes;

          const handleSetReviewRating = (nextRating) => {
            if (activeReviewLang) {
              setFormEditions((prev) => ({
                ...prev,
                [activeReviewLang]: {
                  ...prev[activeReviewLang],
                  rating: nextRating,
                },
              }));
              if (activeReviewLang === formLanguages[0]) {
                setFormRating(nextRating);
              }
            } else {
              setFormRating(nextRating);
            }
          };

          const handleSetReviewNotes = (nextNotes) => {
            if (activeReviewLang) {
              setFormEditions((prev) => ({
                ...prev,
                [activeReviewLang]: {
                  ...prev[activeReviewLang],
                  notes: nextNotes,
                },
              }));
              if (activeReviewLang === formLanguages[0]) {
                setFormNotes(nextNotes);
              }
            } else {
              setFormNotes(nextNotes);
            }
          };

          return (
            <Box
              sx={{
                p: 2,
                borderRadius: '18px',
                bgcolor: alpha(theme.palette.warning.main, isDark ? 0.08 : 0.05),
                border: '1px solid',
                borderColor: alpha(theme.palette.warning.main, isDark ? 0.25 : 0.2),
                display: 'flex',
                flexDirection: 'column',
                gap: 1.25,
              }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 0.75 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <StarIcon sx={{ fontSize: 16, color: isDark ? '#E2B164' : '#B57B20' }} />
                  <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Bewertung &amp; Kommentar{formLanguages.length >= 2 && activeReviewMeta ? ` (${activeReviewMeta.flag} ${activeReviewMeta.short})` : ''}
                  </Typography>
                </Box>
                {currentRating && (
                  <Typography variant="caption" fontWeight={700} sx={{ color: isDark ? '#E2B164' : '#B57B20', fontVariantNumeric: 'tabular-nums' }}>
                    ★ {currentRating} / 10
                  </Typography>
                )}
              </Box>

              {formLanguages.length >= 2 && (
                <Box sx={{ display: 'flex', gap: 0.6, flexWrap: 'wrap' }}>
                  {formLanguages.map((code) => {
                    const meta = getLanguageMeta(code);
                    const selected = code === activeReviewLang;
                    const edRating = formEditions[code]?.rating;
                    return (
                      <Box
                        key={code}
                        onClick={() => setFormReviewLang(code)}
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.4,
                          px: 1.1,
                          py: 0.35,
                          borderRadius: '8px',
                          cursor: 'pointer',
                          userSelect: 'none',
                          fontSize: '0.72rem',
                          fontWeight: selected ? 700 : 500,
                          bgcolor: selected
                            ? alpha(meta.accent, isDark ? 0.24 : 0.16)
                            : 'background.paper',
                          border: '1.5px solid',
                          borderColor: selected ? meta.accent : 'transparent',
                          color: selected ? 'text.primary' : 'text.secondary',
                        }}
                      >
                        <span>{meta.flag}</span>
                        <span>{meta.label}</span>
                        {edRating && (
                          <span style={{ color: isDark ? '#E2B164' : '#B57B20', fontWeight: 700 }}>
                            ★{edRating}
                          </span>
                        )}
                      </Box>
                    );
                  })}
                </Box>
              )}

              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(10, minmax(0, 1fr))', gap: 0.45 }}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                  const active = currentRating === num;
                  const filled = currentRating && num <= currentRating;
                  return (
                    <Box
                      key={num}
                      onClick={() => handleSetReviewRating(active ? null : num)}
                      sx={{
                        py: 0.65,
                        borderRadius: '10px',
                        textAlign: 'center',
                        cursor: 'pointer',
                        userSelect: 'none',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        bgcolor: filled
                          ? alpha(theme.palette.warning.main, isDark ? 0.28 : 0.2)
                          : 'background.paper',
                        color: filled ? (isDark ? '#E2B164' : '#B57B20') : 'text.secondary',
                        border: '1px solid',
                        borderColor: active ? 'warning.main' : 'divider',
                        transition: 'all 0.12s ease',
                      }}
                    >
                      {num}
                    </Box>
                  );
                })}
              </Box>

              <TextField
                label="Kommentar, Fazit oder Lieblingszitat"
                value={currentNotes}
                onChange={(e) => handleSetReviewNotes(e.target.value)}
                size="small"
                fullWidth
                multiline
                minRows={2}
                maxRows={4}
                placeholder="Was hat dir besonders gefallen?"
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
              />
            </Box>
          );
        })()}

        {/* Section 4a: Klappentext (für Verleih-Link & Details) */}
        <Box sx={sectionCardSx}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <MenuBookIcon sx={{ fontSize: 16, color: 'primary.main' }} />
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Klappentext (Verleih-Link &amp; Details)
              </Typography>
            </Box>
            <Button
              size="small"
              variant="outlined"
              disabled={!formName.trim() || !isOnline || isFetchingDesc}
              startIcon={isFetchingDesc ? <CircularProgress size={12} /> : <MenuBookIcon sx={{ fontSize: 14 }} />}
              onClick={handleFetchDescription}
              sx={{ borderRadius: '9px', px: 1.25, py: 0.3, fontSize: '0.72rem', minHeight: 0 }}
            >
              {isFetchingDesc ? 'Lädt...' : 'Automatisch laden'}
            </Button>
          </Box>

          <TextField
            label="Klappentext / Kurzbeschreibung"
            value={formDescription}
            onChange={(e) => {
              setFormDescription(e.target.value);
              if (descNotice) setDescNotice('');
            }}
            size="small"
            fullWidth
            multiline
            minRows={2}
            maxRows={5}
            placeholder="Kurze Inhaltsangabe / Klappentext für Ausleih-Empfänger..."
            sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
          />
          {descNotice && (
            <Typography variant="caption" color={descNotice.includes('übernommen') ? 'success.main' : 'text.secondary'} fontWeight={600} sx={{ fontSize: '0.72rem' }}>
              {descNotice}
            </Typography>
          )}
        </Box>

        {/* Section 4b: Besitz & Regal */}
        <Box sx={sectionCardSx}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <Inventory2Icon sx={{ fontSize: 16, color: 'secondary.main' }} />
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Besitz &amp; Regal
              </Typography>
            </Box>
            {book?.lentTo && (
              <Box
                sx={{
                  px: 1,
                  py: 0.2,
                  borderRadius: '8px',
                  bgcolor: alpha(theme.palette.warning.main, isDark ? 0.2 : 0.14),
                  color: isDark ? '#E2B164' : '#B57B20',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                }}
              >
                Verliehen an {book.lentTo}
              </Box>
            )}
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
            <Box
              onClick={() => {
                if (book?.lentTo) return; // keep physical while actively lent
                setFormOwnedPhysical((v) => !v);
              }}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.6,
                px: 1.35,
                py: 0.55,
                borderRadius: '10px',
                cursor: book?.lentTo ? 'default' : 'pointer',
                userSelect: 'none',
                fontSize: '0.78rem',
                fontWeight: formOwnedPhysical ? 700 : 500,
                bgcolor: formOwnedPhysical
                  ? alpha(theme.palette.success.main, isDark ? 0.22 : 0.14)
                  : 'background.paper',
                border: '1px solid',
                borderColor: formOwnedPhysical ? 'success.main' : 'divider',
                color: formOwnedPhysical ? 'success.main' : 'text.secondary',
                transition: 'all 0.15s ease',
              }}
            >
              <span>{formOwnedPhysical ? '✓ Physisch im Regal' : '+ Physisch im Regal'}</span>
            </Box>

            {formOwnedPhysical && PHYSICAL_FORMATS.map((fmt) => {
              const active = formPhysicalFormat === fmt;
              return (
                <Box
                  key={fmt}
                  onClick={() => setFormPhysicalFormat(active ? '' : fmt)}
                  sx={{
                    px: 1.1,
                    py: 0.45,
                    borderRadius: '9px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    fontSize: '0.72rem',
                    fontWeight: active ? 700 : 500,
                    bgcolor: active ? alpha(theme.palette.primary.main, isDark ? 0.2 : 0.12) : 'background.paper',
                    border: '1px solid',
                    borderColor: active ? 'primary.main' : 'divider',
                    color: active ? 'primary.main' : 'text.secondary',
                  }}
                >
                  {fmt}
                </Box>
              );
            })}
          </Box>
        </Box>

        {/* Section 5: Collapsible Advanced Details */}
        <Box>
          <Box
            onClick={() => setShowAdvanced((v) => !v)}
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              userSelect: 'none',
              px: 1.5,
              py: 1,
              borderRadius: '14px',
              bgcolor: 'background.surfaceVariant',
              color: 'text.secondary',
              '&:hover': { color: 'text.primary' },
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <TuneIcon sx={{ fontSize: 16 }} />
              <Typography variant="caption" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Erweitert (Cover-URL &amp; Wörter/Seite)
              </Typography>
            </Box>
            <ExpandMoreIcon
              sx={{
                fontSize: 18,
                transform: showAdvanced ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s ease',
              }}
            />
          </Box>
          <Collapse in={showAdvanced}>
            <Box sx={{ ...sectionCardSx, mt: 1 }}>
              <TextField
                label="Cover Bild-URL (optional)"
                value={formCoverUrl}
                onChange={(e) => setFormCoverUrl(e.target.value)}
                size="small"
                fullWidth
                placeholder="https://..."
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
              />
              <TextField
                label="Wörter / Seite (Ø)"
                type="number"
                value={formWordsPerPage}
                onChange={(e) => setFormWordsPerPage(e.target.value)}
                size="small"
                fullWidth
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
              />
            </Box>
          </Collapse>
        </Box>
      </DialogContent>

      <DialogActions
        sx={{
          px: 3,
          py: 2,
          borderTop: '1px solid',
          borderColor: 'divider',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        {missingEditionCoverLangs.length > 0 ? (
          <Typography variant="caption" color="warning.main" fontWeight={600}>
            Bitte Cover wählen für: {missingEditionCoverLangs.map((c) => getLanguageMeta(c).label).join(', ')}
          </Typography>
        ) : (
          <Box />
        )}
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button onClick={onClose} sx={{ borderRadius: '10px' }}>
            Abbrechen
          </Button>
          <Button
            variant="contained"
            onClick={handleSaveBook}
            disabled={!formName.trim() || missingEditionCoverLangs.length > 0}
            startIcon={<SaveIcon />}
            sx={{ borderRadius: '10px', px: 3 }}
          >
            Speichern
          </Button>
        </Box>
      </DialogActions>

      <EditionCoverPickerDialog
        open={Boolean(editionCoverPicker)}
        bookTitle={editionCoverPicker?.bookTitle || ''}
        bookAuthor={editionCoverPicker?.bookAuthor || ''}
        langCode={editionCoverPicker?.langCode || 'en'}
        initialCoverUrl={editionCoverPicker?.initialCoverUrl || ''}
        isNewEdition={Boolean(editionCoverPicker?.isNewEdition)}
        onClose={() => setEditionCoverPicker(null)}
        onConfirm={(pickedUrl) => {
          if (!editionCoverPicker) return;
          const { langCode, isNewEdition } = editionCoverPicker;
          const nextLangs = normalizeLanguages([...formLanguages, langCode]);
          setFormLanguages(nextLangs);
          setFormEditions((prev) => ({
            ...prev,
            [langCode]: {
              coverUrl: pickedUrl || null,
              completed: isNewEdition ? false : Boolean(prev[langCode]?.completed),
              planned: isNewEdition ? false : Boolean(prev[langCode]?.planned),
              rating: isNewEdition ? null : (prev[langCode]?.rating ?? null),
              notes: isNewEdition ? '' : (prev[langCode]?.notes ?? ''),
              totalPages: isNewEdition ? null : (prev[langCode]?.totalPages ?? null),
            },
          }));
          if (isNewEdition) {
            setFormReviewLang(langCode);
          }
          if ((nextLangs[0] === langCode || !formCoverUrl.trim()) && pickedUrl) {
            setFormCoverUrl(pickedUrl);
          }
          setEditionCoverPicker(null);
        }}
      />
    </>
  );
};

const BookEditDialog = ({ open, onClose, book = null, focusLangCode = null }) => (
  <Dialog open={Boolean(open)} onClose={onClose} maxWidth="sm" fullWidth>
    {open && (
      <BookEditDialogBody
        key={`${book?.id || 'new'}-${focusLangCode || 'auto'}`}
        book={book}
        focusLangCode={focusLangCode}
        onClose={onClose}
      />
    )}
  </Dialog>
);

export default BookEditDialog;
