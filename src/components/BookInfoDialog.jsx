import { useMemo, useState } from 'react';
import {
  Box, Dialog, DialogContent, Typography, TextField, Button, IconButton,
  Collapse, LinearProgress, Autocomplete, Tooltip, CircularProgress
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import EditIcon from '@mui/icons-material/Edit';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder';
import StarIcon from '@mui/icons-material/Star';
import ImageSearchIcon from '@mui/icons-material/ImageSearch';
import FlipToFrontIcon from '@mui/icons-material/FlipToFront';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ScheduleIcon from '@mui/icons-material/Schedule';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import HandshakeIcon from '@mui/icons-material/Handshake';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import LinkIcon from '@mui/icons-material/Link';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import { format } from 'date-fns';
import { useTaskContext } from '../context/TaskContext';
import BookCover from './BookCover';
import EditionCoverPickerDialog from './EditionCoverPickerDialog';
import { LanguagePicker } from './LanguageBadge';
import { fetchBookDescription } from '../utils/bookCoverApi';
import { normalizeLanguages } from '../utils/bookLanguages';
import { PRESET_BOOK_CATEGORIES, normalizeCategories, PRESET_BOOK_TAGS, normalizeTags } from '../utils/bookCategories';
import { buildVisualEditionsForGroup, computeBookEditionStats } from '../utils/bookStats';

const PHYSICAL_FORMATS = ['Taschenbuch', 'Hardcover', 'Sonderausgabe'];

const BookInfoDialogBody = ({
  selectedBookGroup,
  initialLangCode,
  showMapFrontToggle,
  onClose,
  onEditBook,
  onStartReading,
  onShareBook = null,
}) => {
  const {
    books,
    readingSessions,
    updateBookReview,
    updateBookLanguages,
    updateBookEdition,
    updateBookPlanned,
    updateBook,
    updateBookCategories,
    updateBookTags,
    updateBookFrontLanguage,
    updateBookPhysical,
    updateBookDescription,
    lendBook,
    returnLentBook,
    updateReadingSession,
    deleteReadingSession,
    triggerBookCompletionModal,
  } = useTaskContext();

  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const modalVisualEditions = useMemo(
    () => buildVisualEditionsForGroup(selectedBookGroup),
    [selectedBookGroup]
  );

  const initialVisual = useMemo(() => {
    if (initialLangCode) {
      const matched = modalVisualEditions.find((e) => e.langCode === initialLangCode);
      if (matched) return matched;
    }
    return modalVisualEditions[0] || null;
  }, [modalVisualEditions, initialLangCode]);

  const [activeVisualKey, setActiveVisualKey] = useState(initialVisual?.key || null);
  const [detailRating, setDetailRating] = useState(initialVisual?.rating ?? null);
  const [detailNotes, setDetailNotes] = useState(initialVisual?.notes || '');
  const [reviewSaved, setReviewSaved] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyEdit, setHistoryEdit] = useState(null);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState(null);
  const [coverPickerState, setCoverPickerState] = useState(null);
  const [lendFormOpen, setLendFormOpen] = useState(false);
  const [lendBorrower, setLendBorrower] = useState('');
  const [lendDate, setLendDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [lendNoteInput, setLendNoteInput] = useState('');
  const [loanHistoryOpen, setLoanHistoryOpen] = useState(false);
  const [blurbExpanded, setBlurbExpanded] = useState(false);
  const [fetchingBlurb, setFetchingBlurb] = useState(false);
  const [blurbNotice, setBlurbNotice] = useState('');

  const activeVisualEdition = useMemo(
    () => modalVisualEditions.find((e) => e.key === activeVisualKey) || modalVisualEditions[0] || null,
    [modalVisualEditions, activeVisualKey]
  );

  const selectedBook = activeVisualEdition?.book || selectedBookGroup[0] || null;
  const selectedEditionIds = useMemo(() => selectedBookGroup.map((b) => b.id), [selectedBookGroup]);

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

  const switchVisualEditionInModal = (ed) => {
    setActiveVisualKey(ed.key);
    setDetailRating(ed.rating ?? null);
    setDetailNotes(ed.notes || '');
    setReviewSaved(false);
    setHistoryEdit(null);
    setConfirmDeleteSessionId(null);
    setBlurbExpanded(false);
    setBlurbNotice('');
  };

  const stats = useMemo(() => {
    if (!selectedBook) return null;
    const base = computeBookEditionStats(
      selectedBook,
      readingSessions,
      activeVisualEdition?.langCode || null,
      activeVisualEdition?.totalPages || selectedBook.totalPages
    );
    let combinedTimeStr = null;
    if (modalVisualEditions.length > 1) {
      const allIds = new Set(selectedEditionIds);
      const allSec = readingSessions
        .filter((s) => s.bookId && allIds.has(s.bookId))
        .reduce((acc, s) => acc + (s.timeSpent || 0), 0);
      if (allSec > 0) {
        const ch = Math.floor(allSec / 3600);
        const cm = Math.floor((allSec % 3600) / 60);
        combinedTimeStr = ch > 0 ? `${ch}h ${cm}m` : `${cm}m`;
      }
    }
    return { ...base, combinedTimeStr };
  }, [selectedBook, activeVisualEdition, modalVisualEditions.length, selectedEditionIds, readingSessions]);

  const selectedBookSessions = useMemo(() => {
    if (!selectedBook) return [];
    const activeLang = activeVisualEdition?.langCode || null;
    const bookLangs = normalizeLanguages(selectedBook);
    return readingSessions
      .filter((s) => s.bookId === selectedBook.id)
      .filter((s) => !(bookLangs.length >= 2 && activeLang)
        || (s.language ? s.language.toLowerCase() === activeLang : bookLangs[0] === activeLang))
      .sort((a, b) => {
        const d = new Date(b.date) - new Date(a.date);
        if (d !== 0) return d;
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      });
  }, [selectedBook, activeVisualEdition, readingSessions]);

  if (!selectedBook || !activeVisualEdition) return null;

  const status = activeVisualEdition.completed
    ? 'completed'
    : (activeVisualEdition.planned ? 'planned' : 'active');
  const shortPrefix = activeVisualEdition.meta ? `${activeVisualEdition.meta.short} ` : '';
  const statusLabel = status === 'completed'
    ? `${shortPrefix}Gelesen`
    : status === 'planned'
      ? `${shortPrefix}SUB`
      : `${shortPrefix}Aktiv`;
  const statusPaletteColor = status === 'completed'
    ? theme.palette.success.main
    : status === 'planned'
      ? theme.palette.secondary.main
      : theme.palette.primary.main;

  const handleCycleStatus = () => {
    const nextCompleted = status === 'planned';
    const nextPlanned = status === 'active';
    if (activeVisualEdition.langCode) {
      updateBookEdition(selectedBook.id, activeVisualEdition.langCode, {
        completed: nextCompleted,
        planned: nextPlanned,
      });
    } else if (nextPlanned) {
      updateBookPlanned(selectedBook.id, true);
    } else {
      updateBook(
        selectedBook.id,
        selectedBook.name,
        selectedBook.author,
        selectedBook.series,
        nextCompleted,
        selectedBook.wordsPerPage,
        selectedBook.seriesNumber,
        selectedBook.universe,
        selectedBook.totalPages,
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
    if (nextCompleted) {
      onClose();
      triggerBookCompletionModal(selectedBook.id, activeVisualEdition.langCode || null);
    }
  };

  return (
    <>
      <DialogContent sx={{ p: { xs: 2.25, sm: 2.75 } }}>
        {/* Edition switcher + optional Map front-cover selector when 2+ editions exist */}
        {modalVisualEditions.length > 1 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mb: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <Box
                sx={{
                  flex: 1,
                  display: 'flex',
                  gap: 0.65,
                  p: 0.45,
                  borderRadius: '14px',
                  bgcolor: 'background.surfaceVariant',
                }}
              >
                {modalVisualEditions.map((ed) => {
                  const active = ed.key === activeVisualEdition.key;
                  const label = ed.meta ? `${ed.meta.flag} ${ed.meta.label}` : ed.book.name;
                  return (
                    <Box
                      key={ed.key}
                      onClick={() => switchVisualEditionInModal(ed)}
                      sx={{
                        flex: 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 0.5,
                        py: 0.65,
                        px: 1,
                        borderRadius: '10px',
                        cursor: 'pointer',
                        userSelect: 'none',
                        fontSize: '0.78rem',
                        fontWeight: active ? 700 : 500,
                        bgcolor: active ? 'background.paper' : 'transparent',
                        color: active ? 'text.primary' : 'text.secondary',
                        boxShadow: active ? (isDark ? '0 1px 4px rgba(0,0,0,0.45)' : '0 1px 3px rgba(0,0,0,0.08)') : 'none',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <span>{label}</span>
                      {ed.completed ? (
                        <CheckCircleIcon sx={{ fontSize: 13, color: 'success.main' }} />
                      ) : (
                        <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'primary.main' }} />
                      )}
                    </Box>
                  );
                })}
              </Box>
              {showMapFrontToggle && (
                <IconButton
                  size="small"
                  title="Vorderes Cover im Regal tauschen"
                  onClick={() => {
                    const currentFront = modalVisualEditions[0];
                    const nextFront = modalVisualEditions.find((e) => e.key !== currentFront.key);
                    if (nextFront?.langCode) {
                      updateBookFrontLanguage(selectedEditionIds, nextFront.langCode);
                    }
                  }}
                  sx={{
                    width: 34,
                    height: 34,
                    bgcolor: 'background.surfaceVariant',
                    color: 'text.secondary',
                    '&:hover': { color: 'primary.main' },
                  }}
                >
                  <SwapHorizIcon sx={{ fontSize: 18 }} />
                </IconButton>
              )}
            </Box>

            {showMapFrontToggle && (() => {
              const isCurrentlyFront = modalVisualEditions[0]?.key === activeVisualEdition.key;
              return (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 0.25 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                    {isCurrentlyFront
                      ? '✓ Wird im Regal vorne angezeigt'
                      : 'Liegt im Regal aktuell hinten'}
                  </Typography>
                  {!isCurrentlyFront && activeVisualEdition.langCode && (
                    <Button
                      size="small"
                      startIcon={<FlipToFrontIcon sx={{ fontSize: 14 }} />}
                      onClick={() => updateBookFrontLanguage(selectedEditionIds, activeVisualEdition.langCode)}
                      sx={{ borderRadius: 9999, py: 0.2, px: 1.25, fontSize: '0.7rem', minHeight: 0 }}
                    >
                      Vorne anzeigen
                    </Button>
                  )}
                </Box>
              );
            })()}
          </Box>
        )}

        {/* Hero Header */}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1.5 }}>
          <Box sx={{ display: 'flex', gap: 1.75, minWidth: 0, flex: 1 }}>
            <Box
              onClick={() => {
                const targetLang = activeVisualEdition.langCode || normalizeLanguages(selectedBook)[0] || 'de';
                setCoverPickerState({
                  book: selectedBook,
                  langCode: targetLang,
                  isNewEdition: false,
                  initialCoverUrl: activeVisualEdition.coverUrl || '',
                });
              }}
              sx={{ position: 'relative', cursor: 'pointer', flexShrink: 0, '&:hover': { opacity: 0.88 } }}
              title="Cover dieser Ausgabe ändern"
            >
              <BookCover
                coverUrl={activeVisualEdition.coverUrl}
                title={selectedBook.name}
                width={76}
                height={114}
                borderRadius="12px"
              />
              <Box
                sx={{
                  position: 'absolute',
                  bottom: 5,
                  right: 5,
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  bgcolor: 'rgba(23, 20, 18, 0.88)',
                  color: '#F3ECE4',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
                }}
              >
                <ImageSearchIcon sx={{ fontSize: 13 }} />
              </Box>
            </Box>

            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="h6" fontWeight={700} sx={{ fontSize: '1.06rem', lineHeight: 1.25 }}>
                {selectedBook.name}
              </Typography>
              {selectedBook.author && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35 }}>
                  {selectedBook.author}
                </Typography>
              )}

              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6, mt: 1.15 }}>
                <Tooltip title="Status wechseln: Aktiv → SUB → Gelesen">
                  <Box
                    onClick={handleCycleStatus}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.4,
                      px: 1,
                      py: 0.25,
                      borderRadius: 9999,
                      cursor: 'pointer',
                      userSelect: 'none',
                      bgcolor: alpha(statusPaletteColor, isDark ? 0.2 : 0.14),
                      color: status === 'completed' ? 'success.main' : status === 'planned' ? 'secondary.main' : 'primary.main',
                      border: '1px solid',
                      borderColor: alpha(statusPaletteColor, 0.38),
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      transition: 'transform 0.12s ease',
                      '&:active': { transform: 'scale(0.96)' },
                    }}
                  >
                    {status === 'completed' ? (
                      <CheckCircleIcon sx={{ fontSize: 13 }} />
                    ) : status === 'planned' ? (
                      <BookmarkBorderIcon sx={{ fontSize: 13 }} />
                    ) : (
                      <CheckCircleOutlinedIcon sx={{ fontSize: 13 }} />
                    )}
                    {statusLabel}
                  </Box>
                </Tooltip>
                {selectedBook.series && (
                  <Box
                    sx={{
                      px: 1,
                      py: 0.2,
                      borderRadius: 9999,
                      bgcolor: 'background.surfaceVariant',
                      color: 'text.secondary',
                      fontSize: '0.7rem',
                      fontWeight: 600,
                    }}
                  >
                    {selectedBook.series}{selectedBook.seriesNumber ? ` · Bd. ${selectedBook.seriesNumber}` : ''}
                  </Box>
                )}
                {selectedBook.universe && (
                  <Box
                    sx={{
                      px: 1,
                      py: 0.2,
                      borderRadius: 9999,
                      bgcolor: alpha(theme.palette.secondary.main, isDark ? 0.16 : 0.1),
                      color: 'secondary.main',
                      fontSize: '0.7rem',
                      fontWeight: 600,
                    }}
                  >
                    {selectedBook.universe}
                  </Box>
                )}
              </Box>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.35, flexShrink: 0, mt: -0.5, mr: -0.5 }}>
            <IconButton size="small" onClick={onClose} sx={{ color: 'text.secondary' }}>
              <CloseIcon fontSize="small" />
            </IconButton>
            {onEditBook && (
              <Tooltip title="Buch bearbeiten">
                <IconButton
                  size="small"
                  onClick={() => onEditBook(selectedBook, activeVisualEdition.langCode || null)}
                  sx={{
                    color: 'text.secondary',
                    bgcolor: 'background.surfaceVariant',
                    '&:hover': { color: 'primary.main' },
                  }}
                >
                  <EditIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            )}
            {onStartReading && !activeVisualEdition.completed && (
              <Tooltip title="Im Timer weiterlesen">
                <IconButton
                  size="small"
                  onClick={() => {
                    onStartReading(selectedBook.id, activeVisualEdition.langCode || null);
                    onClose();
                  }}
                  sx={{
                    color: 'primary.main',
                    bgcolor: alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12),
                    '&:hover': { bgcolor: alpha(theme.palette.primary.main, isDark ? 0.28 : 0.2) },
                  }}
                >
                  <PlayArrowIcon sx={{ fontSize: 17 }} />
                </IconButton>
              </Tooltip>
            )}
          </Box>
        </Box>

        {/* Lesefortschritt & kleine Stats Card */}
        {stats && (
          <Box
            sx={{
              mt: 2.25,
              p: 1.75,
              borderRadius: '18px',
              bgcolor: 'background.surfaceVariant',
              display: 'flex',
              flexDirection: 'column',
              gap: 1.25,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                <TrendingUpIcon sx={{ fontSize: 15, color: 'primary.main' }} />
                <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Lesefortschritt &amp; Stats
                </Typography>
              </Box>
              {stats.forecast && (
                <Box
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.35,
                    px: 0.9,
                    py: 0.2,
                    borderRadius: 9999,
                    bgcolor: stats.forecast === 'Fertig gelesen'
                      ? alpha(theme.palette.success.main, isDark ? 0.2 : 0.14)
                      : alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12),
                    color: stats.forecast === 'Fertig gelesen' ? 'success.main' : 'primary.main',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                  }}
                >
                  <ScheduleIcon sx={{ fontSize: 11 }} />
                  {stats.forecast}
                </Box>
              )}
            </Box>

            {stats.totalPages > 0 && (
              <Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.55 }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={500}>
                    Fortschritt{activeVisualEdition.meta && modalVisualEditions.length > 1 ? ` (${activeVisualEdition.meta.short})` : ''}
                  </Typography>
                  <Typography variant="caption" color="text.primary" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {stats.pagesRead} / {stats.totalPages} S. · {stats.pct}%
                  </Typography>
                </Box>
                <LinearProgress variant="determinate" value={stats.pct} sx={{ height: 6.5, borderRadius: 9999 }} />
              </Box>
            )}

            {stats.sessionsCount > 0 ? (
              <>
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.85 }}>
                  <Box sx={{ p: 1.15, borderRadius: '13px', bgcolor: 'background.paper' }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.67rem', display: 'block' }}>
                      Lesezeit
                    </Typography>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 }}>
                      {stats.timeStr || '0m'}
                    </Typography>
                    {stats.combinedTimeStr && modalVisualEditions.length > 1 && (
                      <Typography variant="caption" color="primary.main" sx={{ fontSize: '0.64rem', fontWeight: 600 }}>
                        Gesamt: {stats.combinedTimeStr}
                      </Typography>
                    )}
                  </Box>

                  <Box sx={{ p: 1.15, borderRadius: '13px', bgcolor: 'background.paper' }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.67rem', display: 'block' }}>
                      Ø Tempo
                    </Typography>
                    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.6, flexWrap: 'wrap' }}>
                      <Typography variant="subtitle2" fontWeight={700} color="primary.main" sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 }}>
                        {stats.bookSpeed ? `${stats.bookSpeed} S/h` : '—'}
                      </Typography>
                      {stats.speedDiffPct !== null && stats.speedDiffPct !== 0 && (
                        <Typography
                          variant="caption"
                          sx={{
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                            color: stats.speedDiffPct > 0 ? 'success.main' : 'text.secondary',
                          }}
                        >
                          {stats.speedDiffPct > 0 ? `+${stats.speedDiffPct}%` : `${stats.speedDiffPct}%`} vs. Ø
                        </Typography>
                      )}
                    </Box>
                  </Box>

                  <Box sx={{ p: 1.15, borderRadius: '13px', bgcolor: 'background.paper' }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.67rem', display: 'block' }}>
                      Sessions &amp; Tage
                    </Typography>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 }}>
                      {stats.sessionsCount} {stats.sessionsCount === 1 ? 'Session' : 'Sessions'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.64rem' }}>
                      {stats.uniqueDaysCount} {stats.uniqueDaysCount === 1 ? 'Lesetag' : 'Lesetage'}
                    </Typography>
                  </Box>

                  <Box sx={{ p: 1.15, borderRadius: '13px', bgcolor: 'background.paper' }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.67rem', display: 'block' }}>
                      Ø pro Session
                    </Typography>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 }}>
                      {stats.avgMinutesPerSession ? `${stats.avgMinutesPerSession} Min` : '—'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.64rem' }}>
                      {stats.avgPagesPerSession ? `~${stats.avgPagesPerSession} S. / Session` : `${stats.pagesRead} S. gelesen`}
                    </Typography>
                  </Box>
                </Box>

                {stats.firstDateStr && (
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.69rem', textAlign: 'center', pt: 0.2 }}>
                    Gestartet {stats.firstDateStr}
                    {stats.lastDateStr && stats.lastDateStr !== stats.firstDateStr ? ` · Zuletzt ${stats.lastDateStr}` : ''}
                  </Typography>
                )}
              </>
            ) : (
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, pt: 0.25 }}>
                <Typography variant="caption" color="text.secondary">
                  Noch keine Lese-Sessions erfasst.
                </Typography>
                {onStartReading && !activeVisualEdition.completed && (
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<PlayArrowIcon sx={{ fontSize: 15 }} />}
                    onClick={() => {
                      onStartReading(selectedBook.id, activeVisualEdition.langCode || null);
                      onClose();
                    }}
                    sx={{ borderRadius: '10px', px: 1.5, py: 0.35, fontSize: '0.72rem' }}
                  >
                    Jetzt starten
                  </Button>
                )}
              </Box>
            )}
          </Box>
        )}

        {/* Independent 1-10 Rating & Comment / Quote per language */}
        <Box sx={{ mt: 2.25, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Bewertung &amp; Kommentar{activeVisualEdition.meta && modalVisualEditions.length > 1 ? ` (${activeVisualEdition.meta.flag} ${activeVisualEdition.meta.short})` : ''}
            </Typography>
            {detailRating && (
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.3, color: isDark ? '#E2B164' : '#B57B20', fontSize: '0.76rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                <StarIcon sx={{ fontSize: 14 }} />
                {detailRating}/10
              </Box>
            )}
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(10, minmax(0, 1fr))', gap: 0.4 }}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
              const active = detailRating === num;
              const filled = detailRating && num <= detailRating;
              return (
                <Box
                  key={num}
                  onClick={() => {
                    setDetailRating(active ? null : num);
                    setReviewSaved(false);
                  }}
                  sx={{
                    py: 0.6,
                    borderRadius: '8px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    userSelect: 'none',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    bgcolor: filled
                      ? alpha(theme.palette.warning.main, isDark ? 0.28 : 0.2)
                      : 'background.surfaceVariant',
                    color: filled ? (isDark ? '#E2B164' : '#B57B20') : 'text.secondary',
                    border: '1px solid',
                    borderColor: active ? 'warning.main' : 'transparent',
                  }}
                >
                  {num}
                </Box>
              );
            })}
          </Box>
          <TextField
            label={
              activeVisualEdition.meta && modalVisualEditions.length > 1
                ? `Kommentar / Fazit (${activeVisualEdition.meta.label})`
                : 'Kommentar / Fazit'
            }
            value={detailNotes}
            onChange={(e) => {
              setDetailNotes(e.target.value);
              setReviewSaved(false);
            }}
            size="small"
            fullWidth
            multiline
            minRows={2}
            maxRows={4}
            placeholder="Gedanken oder Zitat zum Buch..."
          />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="caption" color="success.main" fontWeight={600}>
              {reviewSaved ? '✓ Gespeichert' : ''}
            </Typography>
            <Button
              size="small"
              variant="contained"
              onClick={() => {
                updateBookReview(selectedBook.id, detailRating, detailNotes, activeVisualEdition.langCode);
                setReviewSaved(true);
              }}
              sx={{ borderRadius: '10px', px: 2.25 }}
            >
              Speichern
            </Button>
          </Box>
        </Box>

        {/* Lese-Verlauf (collapsible, editable & offline-safe) */}
        {selectedBookSessions.length > 0 && (
          <Box sx={{ mt: 2 }}>
            <Box
              onClick={() => setHistoryOpen((v) => !v)}
              sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', userSelect: 'none', py: 0.5 }}
            >
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Lese-Verlauf ({selectedBookSessions.length})
              </Typography>
              <ExpandMoreIcon sx={{ fontSize: 20, color: 'text.secondary', transform: historyOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }} />
            </Box>
            <Collapse in={historyOpen} unmountOnExit>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, mt: 0.75 }}>
                {selectedBookSessions.map((s) => {
                  const isEditing = historyEdit?.id === s.id;
                  const isConfirmingDelete = confirmDeleteSessionId === s.id;
                  const mins = Math.round((s.timeSpent || 0) / 60);
                  const dateLabel = s.date ? new Date(s.date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
                  if (isEditing) {
                    return (
                      <Box key={s.id} sx={{ p: 1.25, borderRadius: '14px', bgcolor: 'background.surfaceVariant', display: 'flex', flexDirection: 'column', gap: 1 }}>
                        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                          <TextField
                            label="Datum"
                            type="date"
                            size="small"
                            value={historyEdit.date}
                            onChange={(e) => setHistoryEdit({ ...historyEdit, date: e.target.value })}
                            slotProps={{ inputLabel: { shrink: true } }}
                            sx={{ gridColumn: '1 / -1' }}
                          />
                          <TextField
                            label="Minuten"
                            type="number"
                            size="small"
                            value={historyEdit.minutes}
                            onChange={(e) => setHistoryEdit({ ...historyEdit, minutes: e.target.value })}
                          />
                          <TextField
                            label="Seiten gelesen"
                            type="number"
                            size="small"
                            value={historyEdit.amount}
                            onChange={(e) => setHistoryEdit({ ...historyEdit, amount: e.target.value })}
                          />
                          <TextField
                            label="Bis Seite"
                            type="number"
                            size="small"
                            value={historyEdit.endedOnPage}
                            onChange={(e) => setHistoryEdit({ ...historyEdit, endedOnPage: e.target.value })}
                            sx={{ gridColumn: '1 / -1' }}
                          />
                        </Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                          {isConfirmingDelete ? (
                            <Box sx={{ display: 'flex', gap: 0.75 }}>
                              <Button
                                size="small"
                                variant="contained"
                                color="error"
                                sx={{ borderRadius: 9999 }}
                                onClick={() => {
                                  deleteReadingSession(s.id);
                                  setHistoryEdit(null);
                                  setConfirmDeleteSessionId(null);
                                }}
                              >
                                Wirklich löschen
                              </Button>
                              <Button size="small" onClick={() => setConfirmDeleteSessionId(null)}>
                                Nein
                              </Button>
                            </Box>
                          ) : (
                            <Button size="small" color="error" onClick={() => setConfirmDeleteSessionId(s.id)}>
                              Löschen
                            </Button>
                          )}
                          <Box sx={{ display: 'flex', gap: 1 }}>
                            <Button
                              size="small"
                              onClick={() => {
                                setHistoryEdit(null);
                                setConfirmDeleteSessionId(null);
                              }}
                            >
                              Abbrechen
                            </Button>
                            <Button
                              size="small"
                              variant="contained"
                              sx={{ borderRadius: 9999 }}
                              onClick={() => {
                                updateReadingSession(
                                  s.id,
                                  (parseInt(historyEdit.minutes, 10) || 0) * 60,
                                  parseFloat(historyEdit.amount) || 0,
                                  historyEdit.endedOnPage,
                                  s.bookId,
                                  historyEdit.date || undefined,
                                  s.language || undefined
                                );
                                setHistoryEdit(null);
                                setConfirmDeleteSessionId(null);
                              }}
                            >
                              Speichern
                            </Button>
                          </Box>
                        </Box>
                      </Box>
                    );
                  }
                  return (
                    <Box key={s.id} sx={{ px: 1.25, py: 0.85, borderRadius: '12px', bgcolor: 'background.surfaceVariant', display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.8rem' }}>{dateLabel}</Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                          {mins} Min.{s.amount ? ` · ${s.amount} S.` : ''}{s.endedOnPage ? ` · bis S. ${s.endedOnPage}` : ''}
                        </Typography>
                      </Box>
                      <IconButton
                        size="small"
                        aria-label="Eintrag bearbeiten"
                        onClick={() => {
                          setConfirmDeleteSessionId(null);
                          setHistoryEdit({
                            id: s.id,
                            date: s.date ? s.date.slice(0, 10) : '',
                            minutes: mins,
                            amount: s.amount ?? '',
                            endedOnPage: s.endedOnPage ?? '',
                          });
                        }}
                        sx={{ color: 'text.secondary' }}
                      >
                        <EditIcon sx={{ fontSize: 17 }} />
                      </IconButton>
                    </Box>
                  );
                })}
              </Box>
            </Collapse>
          </Box>
        )}

        {/* Klappentext */}
        {(() => {
          const blurb = String(selectedBook.description || '').trim();
          const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
          if (!blurb && !isOnline) return null;

          const needsClamp = blurb.length > 280;
          const displayText = needsClamp && !blurbExpanded
            ? `${blurb.slice(0, 280).trimEnd()}…`
            : blurb;

          const handleLoadBlurb = async () => {
            if (!isOnline || fetchingBlurb) return;
            setFetchingBlurb(true);
            setBlurbNotice('');
            try {
              const primaryLang = activeVisualEdition?.langCode || normalizeLanguages(selectedBook)[0] || null;
              const desc = await fetchBookDescription(selectedBook.name, selectedBook.author || '', primaryLang);
              if (desc) {
                await updateBookDescription(selectedBook.id, desc);
              } else {
                setBlurbNotice('Kein Klappentext gefunden');
              }
            } catch {
              setBlurbNotice('Laden fehlgeschlagen');
            } finally {
              setFetchingBlurb(false);
            }
          };

          return (
            <Box
              sx={{
                mt: 2,
                p: 1.5,
                borderRadius: '16px',
                bgcolor: 'background.surfaceVariant',
                border: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                flexDirection: 'column',
                gap: 0.75,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.65 }}>
                  <MenuBookIcon sx={{ fontSize: 15, color: 'primary.main' }} />
                  <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Klappentext
                  </Typography>
                </Box>
                {!blurb && isOnline && (
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={fetchingBlurb}
                    startIcon={fetchingBlurb ? <CircularProgress size={12} /> : <MenuBookIcon sx={{ fontSize: 14 }} />}
                    onClick={handleLoadBlurb}
                    sx={{ borderRadius: '9px', px: 1.15, py: 0.25, fontSize: '0.72rem', minHeight: 0 }}
                  >
                    {fetchingBlurb ? 'Lädt...' : 'Klappentext laden'}
                  </Button>
                )}
              </Box>

              {blurb ? (
                <Box>
                  <Typography
                    variant="body2"
                    sx={{
                      fontSize: '0.84rem',
                      lineHeight: 1.55,
                      color: 'text.primary',
                      whiteSpace: 'pre-line',
                    }}
                  >
                    {displayText}
                  </Typography>
                  {needsClamp && (
                    <Button
                      size="small"
                      onClick={() => setBlurbExpanded((v) => !v)}
                      sx={{ mt: 0.4, px: 0, minHeight: 0, py: 0.2, fontSize: '0.74rem', fontWeight: 700 }}
                    >
                      {blurbExpanded ? 'Weniger anzeigen' : 'Mehr lesen'}
                    </Button>
                  )}
                </Box>
              ) : (
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.76rem' }}>
                  {blurbNotice || 'Noch kein Klappentext gespeichert — für den Verleih-Link automatisch oder per Klick ladbar.'}
                </Typography>
              )}
            </Box>
          );
        })()}

        {/* Besitz & Verleih */}
        <Box
          sx={{
            mt: 2,
            p: 1.5,
            borderRadius: '16px',
            bgcolor: 'background.surfaceVariant',
            border: '1px solid',
            borderColor: selectedBook.lentTo ? alpha(theme.palette.warning.main, 0.45) : 'divider',
            display: 'flex',
            flexDirection: 'column',
            gap: 1.1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.65 }}>
              <Inventory2Icon sx={{ fontSize: 15, color: 'secondary.main' }} />
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Besitz &amp; Verleih
              </Typography>
            </Box>
            <Box
              onClick={() => {
                if (selectedBook.lentTo) return;
                updateBookPhysical(selectedBook.id, !selectedBook.ownedPhysical);
              }}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.45,
                px: 1.1,
                py: 0.3,
                borderRadius: '9px',
                cursor: selectedBook.lentTo ? 'default' : 'pointer',
                userSelect: 'none',
                fontSize: '0.72rem',
                fontWeight: selectedBook.ownedPhysical || selectedBook.lentTo ? 700 : 500,
                bgcolor: (selectedBook.ownedPhysical || selectedBook.lentTo)
                  ? alpha(theme.palette.success.main, isDark ? 0.22 : 0.14)
                  : 'background.paper',
                border: '1px solid',
                borderColor: (selectedBook.ownedPhysical || selectedBook.lentTo) ? 'success.main' : 'divider',
                color: (selectedBook.ownedPhysical || selectedBook.lentTo) ? 'success.main' : 'text.secondary',
              }}
            >
              <span>{(selectedBook.ownedPhysical || selectedBook.lentTo) ? '✓ Physisch im Regal' : '+ Physisch im Regal'}</span>
            </Box>
          </Box>

          {(selectedBook.ownedPhysical || selectedBook.lentTo) && (
            <Box sx={{ display: 'flex', gap: 0.6, flexWrap: 'wrap' }}>
              {PHYSICAL_FORMATS.map((fmt) => {
                const active = selectedBook.physicalFormat === fmt;
                return (
                  <Box
                    key={fmt}
                    onClick={() => updateBookPhysical(selectedBook.id, true, active ? '' : fmt)}
                    sx={{
                      px: 0.95,
                      py: 0.25,
                      borderRadius: '8px',
                      cursor: 'pointer',
                      userSelect: 'none',
                      fontSize: '0.68rem',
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
          )}

          {selectedBook.lentTo ? (
            <Box
              sx={{
                p: 1.15,
                borderRadius: '12px',
                bgcolor: alpha(theme.palette.warning.main, isDark ? 0.16 : 0.1),
                border: '1px solid',
                borderColor: alpha(theme.palette.warning.main, 0.38),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
                flexWrap: 'wrap',
              }}
            >
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: isDark ? '#E2B164' : '#B57B20', fontSize: '0.76rem' }}>
                  Verliehen an {selectedBook.lentTo}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                  {selectedBook.lentAt ? `seit ${new Date(selectedBook.lentAt).toLocaleDateString('de-DE')}` : 'Ausgeliehen'}
                  {selectedBook.lentNote ? ` · ${selectedBook.lentNote}` : ''}
                </Typography>
              </Box>
              <Button
                size="small"
                variant="contained"
                color="success"
                startIcon={<AssignmentTurnedInIcon sx={{ fontSize: 14 }} />}
                onClick={() => returnLentBook(selectedBook.id)}
                sx={{ borderRadius: '8px', px: 1.2, py: 0.35, fontSize: '0.72rem' }}
              >
                Zurückerhalten
              </Button>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant={lendFormOpen ? 'contained' : 'outlined'}
                startIcon={<HandshakeIcon sx={{ fontSize: 15 }} />}
                onClick={() => setLendFormOpen((v) => !v)}
                sx={{ borderRadius: '9px', borderColor: 'divider', fontSize: '0.73rem', flex: 1 }}
              >
                Buch verleihen
              </Button>
              {onShareBook && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<LinkIcon sx={{ fontSize: 15 }} />}
                  onClick={() => {
                    onClose();
                    onShareBook(selectedBook.id);
                  }}
                  sx={{ borderRadius: '9px', borderColor: 'divider', fontSize: '0.73rem', flex: 1 }}
                >
                  Empfehlen / Link
                </Button>
              )}
            </Box>
          )}

          {selectedBook.lentTo && onShareBook && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<LinkIcon sx={{ fontSize: 14 }} />}
              onClick={() => {
                onClose();
                onShareBook(selectedBook.id);
              }}
              sx={{ alignSelf: 'flex-start', borderRadius: '9px', borderColor: 'divider', fontSize: '0.72rem' }}
            >
              Empfehlen / Link teilen
            </Button>
          )}

          <Collapse in={lendFormOpen && !selectedBook.lentTo} unmountOnExit>
            <Box
              sx={{
                mt: 0.5,
                p: 1.15,
                borderRadius: '12px',
                bgcolor: 'background.paper',
                border: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
              }}
            >
              <TextField
                label="An wen verleihen?"
                value={lendBorrower}
                onChange={(e) => setLendBorrower(e.target.value)}
                size="small"
                fullWidth
                placeholder="Name..."
              />
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.2fr' }, gap: 0.85 }}>
                <TextField
                  label="Seit"
                  type="date"
                  value={lendDate}
                  onChange={(e) => setLendDate(e.target.value)}
                  size="small"
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                <TextField
                  label="Notiz (optional)"
                  value={lendNoteInput}
                  onChange={(e) => setLendNoteInput(e.target.value)}
                  size="small"
                />
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.75 }}>
                <Button size="small" onClick={() => setLendFormOpen(false)}>
                  Abbrechen
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  disabled={!lendBorrower.trim()}
                  onClick={() => {
                    lendBook(selectedBook.id, lendBorrower.trim(), lendDate, lendNoteInput.trim());
                    setLendBorrower('');
                    setLendNoteInput('');
                    setLendFormOpen(false);
                  }}
                  sx={{ borderRadius: '8px' }}
                >
                  Speichern
                </Button>
              </Box>
            </Box>
          </Collapse>

          {Array.isArray(selectedBook.loanHistory) && selectedBook.loanHistory.length > 0 && (
            <Box>
              <Box
                onClick={() => setLoanHistoryOpen((v) => !v)}
                sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', userSelect: 'none', pt: 0.25 }}
              >
                <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ fontSize: '0.68rem' }}>
                  Bisher verliehen ({selectedBook.loanHistory.length})
                </Typography>
                <ExpandMoreIcon sx={{ fontSize: 16, color: 'text.secondary', transform: loanHistoryOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }} />
              </Box>
              <Collapse in={loanHistoryOpen} unmountOnExit>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.45, mt: 0.5 }}>
                  {[...selectedBook.loanHistory].reverse().slice(0, 6).map((h, i) => (
                    <Typography key={`${h.to}-${i}`} variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                      • {h.to} ({h.from ? new Date(h.from).toLocaleDateString('de-DE') : '?'} – {h.returnedAt ? new Date(h.returnedAt).toLocaleDateString('de-DE') : '?'})
                      {h.note ? ` · ${h.note}` : ''}
                    </Typography>
                  ))}
                </Box>
              </Collapse>
            </Box>
          )}
        </Box>

        {/* Quick Language Toggle */}
        <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 0.85 }}>
          <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Sprachen &amp; Ausgaben
          </Typography>
          <LanguagePicker
            value={normalizeLanguages(selectedBook)}
            onToggleLanguage={(code, isActive) => {
              const currentLangs = normalizeLanguages(selectedBook);
              if (isActive) {
                const remaining = currentLangs.filter((c) => c !== code);
                updateBookLanguages(selectedBook.id, remaining);
                if (activeVisualEdition.langCode === code) {
                  setActiveVisualKey(remaining[0] ? `${selectedBook.id}:${remaining[0]}` : null);
                }
                return;
              }
              if (code === 'en' || currentLangs.length >= 1) {
                setCoverPickerState({
                  book: selectedBook,
                  langCode: code,
                  isNewEdition: true,
                  initialCoverUrl: '',
                });
              } else {
                updateBookLanguages(selectedBook.id, [...currentLangs, code]);
                setActiveVisualKey(`${selectedBook.id}:${code}`);
              }
            }}
            compact
            showHint={false}
          />
        </Box>

        {/* Unobtrusive background categories & thematic tags */}
        <Box sx={{ mt: 2, pt: 1.75, borderTop: '1px solid', borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Autocomplete
            multiple
            freeSolo
            size="small"
            options={Array.from(new Set([...PRESET_BOOK_CATEGORIES, ...availableCategories]))}
            value={normalizeCategories(selectedBook)}
            onChange={(_, newValue) => {
              updateBookCategories(selectedBook.id, newValue);
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Kategorie / Genre (optional)"
                placeholder="z. B. Romantasy, Fantasy..."
                size="small"
              />
            )}
          />
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            <Autocomplete
              multiple
              freeSolo
              size="small"
              options={Array.from(new Set([...PRESET_BOOK_TAGS, ...availableTags]))}
              value={normalizeTags(selectedBook)}
              onChange={(_, newValue) => {
                updateBookTags(selectedBook.id, newValue);
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Tags / Elemente (optional)"
                  placeholder="z. B. Magie, Drachen, Schwertkampf, Moderne..."
                  size="small"
                />
              )}
            />
            <Box sx={{ display: 'flex', gap: 0.55, overflowX: 'auto', pb: 0.25 }}>
              {PRESET_BOOK_TAGS.slice(0, 12).map((tag) => {
                const currentTags = normalizeTags(selectedBook);
                const active = currentTags.includes(tag);
                return (
                  <Box
                    key={tag}
                    onClick={() => {
                      const next = active
                        ? currentTags.filter((t) => t !== tag)
                        : normalizeTags([...currentTags, tag]);
                      updateBookTags(selectedBook.id, next);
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
                        : 'background.surfaceVariant',
                      border: '1px solid',
                      borderColor: active ? 'secondary.main' : 'transparent',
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
      </DialogContent>

      <EditionCoverPickerDialog
        open={Boolean(coverPickerState)}
        bookTitle={coverPickerState?.book?.name || ''}
        bookAuthor={coverPickerState?.book?.author || ''}
        langCode={coverPickerState?.langCode || 'en'}
        initialCoverUrl={coverPickerState?.initialCoverUrl || ''}
        isNewEdition={Boolean(coverPickerState?.isNewEdition)}
        onClose={() => setCoverPickerState(null)}
        onConfirm={(pickedCoverUrl) => {
          if (!coverPickerState?.book) return;
          const { book, langCode, isNewEdition } = coverPickerState;
          if (isNewEdition) {
            updateBookEdition(book.id, langCode, {
              coverUrl: pickedCoverUrl || null,
              completed: false,
              rating: null,
              notes: '',
            });
            setActiveVisualKey(`${book.id}:${langCode}`);
            setDetailRating(null);
            setDetailNotes('');
            setReviewSaved(false);
          } else {
            updateBookEdition(book.id, langCode, {
              coverUrl: pickedCoverUrl || null,
            });
          }
          setCoverPickerState(null);
        }}
      />
    </>
  );
};

const BookInfoDialog = ({
  open,
  onClose,
  bookIds = [],
  initialLangCode = null,
  showMapFrontToggle = false,
  onEditBook,
  onStartReading,
  onShareBook = null,
}) => {
  const { books } = useTaskContext();
  const selectedBookGroup = useMemo(
    () => (bookIds || []).map((id) => books.find((b) => b.id === id)).filter(Boolean),
    [books, bookIds]
  );

  return (
    <Dialog
      open={Boolean(open && selectedBookGroup.length > 0)}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
    >
      {open && selectedBookGroup.length > 0 && (
        <BookInfoDialogBody
          key={`${selectedBookGroup.map((b) => b.id).join(',')}-${initialLangCode || 'auto'}`}
          selectedBookGroup={selectedBookGroup}
          initialLangCode={initialLangCode}
          showMapFrontToggle={showMapFrontToggle}
          onClose={onClose}
          onEditBook={onEditBook}
          onStartReading={onStartReading}
          onShareBook={onShareBook}
        />
      )}
    </Dialog>
  );
};

export default BookInfoDialog;
