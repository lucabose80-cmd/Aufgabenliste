import { useState, useEffect, useMemo } from 'react';
import {
  Box, Dialog, DialogContent, Typography, TextField, Button
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import StarIcon from '@mui/icons-material/Star';
import { useTaskContext } from '../context/TaskContext';
import BookCover from './BookCover';
import EditionCoverPickerDialog from './EditionCoverPickerDialog';
import { LanguagePicker } from './LanguageBadge';
import {
  normalizeLanguages,
  getBookEditions,
  getLanguageMeta,
  getBookCoverForLanguage,
} from '../utils/bookLanguages';
import { computeBookEditionStats } from '../utils/bookStats';
import { fireSafeConfetti, resetSafeConfetti } from '../utils/safeConfetti';

const BookCompletionModalBody = ({
  book,
  langCode,
  justSavedSession,
  readingSessions,
  updateBookReview,
  updateBookLanguages,
  updateBookEdition,
  onClose,
}) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const editions = useMemo(() => getBookEditions(book), [book]);
  const matchedEd = langCode ? editions.find((e) => e.code === langCode) : (editions.length === 1 ? editions[0] : null);
  const langMeta = langCode ? getLanguageMeta(langCode) : (matchedEd?.meta || null);
  const coverUrl = matchedEd?.coverUrl || getBookCoverForLanguage(book, langCode);

  const [rating, setRating] = useState(matchedEd ? (matchedEd.rating ?? null) : (book.rating ?? null));
  const [notes, setNotes] = useState(matchedEd ? (matchedEd.notes || '') : (book.notes || ''));
  const [languages, setLanguages] = useState(() => normalizeLanguages(book));
  const [editionCoverPicker, setEditionCoverPicker] = useState(null);

  useEffect(() => {
    fireSafeConfetti({ particleCount: 70, spread: 60, origin: { y: 0.78 } });
    return () => {
      resetSafeConfetti();
    };
  }, []);

  const stats = useMemo(
    () =>
      computeBookEditionStats(
        book,
        readingSessions,
        langCode || matchedEd?.code || null,
        matchedEd?.totalPages || book.totalPages,
        justSavedSession ? [justSavedSession] : []
      ),
    [book, readingSessions, langCode, matchedEd, justSavedSession]
  );

  const lastSessionInfo = useMemo(() => {
    if (!justSavedSession) return null;
    const secs = Number(justSavedSession.timeSpent) || 0;
    const amt = Number(justSavedSession.amount) || 0;
    const speed = secs > 0 && amt > 0 ? Math.round(amt / (secs / 3600)) : null;
    const mins = Math.max(1, Math.round(secs / 60));
    const parts = [];
    if (amt > 0) parts.push(`${amt} S.`);
    if (secs > 0) parts.push(`${mins} Min`);
    if (speed) parts.push(`${speed} S/h`);
    return parts.length > 0 ? `Letzte Session: ${parts.join(' · ')}` : null;
  }, [justSavedSession]);

  const handleSave = () => {
    updateBookReview(book.id, rating, notes, langCode || null);
    const existingLangs = normalizeLanguages(book);
    const normalizedNextLangs = normalizeLanguages(languages);
    if (JSON.stringify(existingLangs) !== JSON.stringify(normalizedNextLangs)) {
      updateBookLanguages(book.id, normalizedNextLangs);
    }
    onClose();
  };

  return (
    <>
      <DialogContent sx={{ p: 3, textAlign: 'center' }}>
        {coverUrl ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', mb: 1.5 }}>
            <BookCover
              coverUrl={coverUrl}
              title={book.name}
              width={72}
              height={106}
              borderRadius="12px"
              sx={{
                boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.55)' : '0 6px 18px rgba(0,0,0,0.16)',
              }}
            />
          </Box>
        ) : (
          <Box
            sx={{
              width: 54,
              height: 54,
              borderRadius: '50%',
              bgcolor: alpha(theme.palette.success.main, isDark ? 0.18 : 0.12),
              color: 'success.main',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              mx: 'auto',
              mb: 1.5,
            }}
          >
            <AutoAwesomeIcon />
          </Box>
        )}

        <Typography variant="h6" fontWeight={700}>
          Buch abgeschlossen!
        </Typography>
        <Typography variant="body2" color="primary.main" fontWeight={600} sx={{ mt: 0.4 }}>
          {book.name}
          {langMeta ? ` · ${langMeta.flag} ${langMeta.label}` : ''}
        </Typography>

        {lastSessionInfo && (
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              px: 1.25,
              py: 0.3,
              mt: 1,
              borderRadius: 9999,
              bgcolor: alpha(theme.palette.success.main, isDark ? 0.18 : 0.12),
              color: 'success.main',
              fontSize: '0.72rem',
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {lastSessionInfo}
          </Box>
        )}

        {stats?.timeStr && (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.15, mt: 2 }}>
            <Box sx={{ p: 1.35, borderRadius: '14px', bgcolor: 'background.surfaceVariant' }}>
              <Typography variant="subtitle1" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>
                {stats.timeStr}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                Lesezeit
              </Typography>
            </Box>
            <Box sx={{ p: 1.35, borderRadius: '14px', bgcolor: 'background.surfaceVariant' }}>
              <Typography variant="subtitle1" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>
                {stats.pagesRead}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                Seiten
              </Typography>
            </Box>
            <Box sx={{ p: 1.35, borderRadius: '14px', bgcolor: 'background.surfaceVariant' }}>
              <Typography variant="subtitle1" fontWeight={700} color="primary.main" sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>
                {stats.bookSpeed ?? '—'}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                Seiten/h
              </Typography>
            </Box>
          </Box>
        )}

        {stats?.precisionStr && (
          <Box
            sx={{
              mt: 1.5,
              p: 1.25,
              borderRadius: '14px',
              bgcolor: alpha(theme.palette.primary.main, isDark ? 0.14 : 0.08),
            }}
          >
            <Typography variant="caption" fontWeight={600} color="text.primary" sx={{ fontSize: '0.78rem' }}>
              {stats.precisionStr}
            </Typography>
          </Box>
        )}

        {/* Rating & Comment section */}
        <Box sx={{ mt: 2.25, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Deine Bewertung{langMeta ? ` (${langMeta.flag} ${langMeta.short})` : ''} (1–10)
            </Typography>
            {rating && (
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, color: isDark ? '#E2B164' : '#B57B20', fontSize: '0.76rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                <StarIcon sx={{ fontSize: 13 }} />
                {rating}/10
              </Box>
            )}
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(10, minmax(0, 1fr))', gap: 0.4 }}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
              const active = rating === num;
              const filled = rating && num <= rating;
              return (
                <Box
                  key={num}
                  onClick={() => setRating(active ? null : num)}
                  sx={{
                    py: 0.65,
                    borderRadius: '9px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    userSelect: 'none',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    bgcolor: filled
                      ? alpha(theme.palette.warning.main, isDark ? 0.28 : 0.2)
                      : 'background.surfaceVariant',
                    color: filled ? (isDark ? '#E2B164' : '#B57B20') : 'text.secondary',
                    border: '1px solid',
                    borderColor: active ? 'warning.main' : 'transparent',
                    transition: 'all 0.12s ease',
                  }}
                >
                  {num}
                </Box>
              );
            })}
          </Box>

          <TextField
            label="Kommentar / Fazit (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            size="small"
            fullWidth
            multiline
            minRows={2}
            maxRows={4}
            placeholder="Wie fandest du das Buch? Gedanken oder Lieblingszitat..."
          />

          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.65, mt: 0.25 }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Gelesene Sprache(n)
            </Typography>
            <LanguagePicker
              value={languages}
              onToggleLanguage={(code, isActive) => {
                if (isActive) {
                  setLanguages(languages.filter((c) => c !== code));
                  return;
                }
                if (code === 'en' || languages.length >= 1) {
                  setEditionCoverPicker({
                    langCode: code,
                    initialCoverUrl: '',
                  });
                } else {
                  setLanguages(normalizeLanguages([...languages, code]));
                }
              }}
              compact
              showHint={false}
            />
          </Box>
        </Box>

        <Box sx={{ display: 'flex', gap: 1.25, mt: 2.5 }}>
          <Button
            fullWidth
            variant="outlined"
            onClick={onClose}
            sx={{ borderRadius: 9999, py: 1, borderColor: 'divider', color: 'text.secondary' }}
          >
            Überspringen
          </Button>
          <Button
            fullWidth
            variant="contained"
            onClick={handleSave}
            sx={{ borderRadius: 9999, py: 1 }}
          >
            Speichern
          </Button>
        </Box>
      </DialogContent>

      <EditionCoverPickerDialog
        open={Boolean(editionCoverPicker)}
        bookTitle={book.name || ''}
        bookAuthor={book.author || ''}
        langCode={editionCoverPicker?.langCode || 'en'}
        initialCoverUrl={editionCoverPicker?.initialCoverUrl || ''}
        isNewEdition
        onClose={() => setEditionCoverPicker(null)}
        onConfirm={(pickedUrl) => {
          if (!editionCoverPicker) return;
          updateBookEdition(book.id, editionCoverPicker.langCode, {
            coverUrl: pickedUrl || null,
            completed: false,
            planned: false,
          });
          setLanguages((prev) => normalizeLanguages([...prev, editionCoverPicker.langCode]));
          setEditionCoverPicker(null);
        }}
      />
    </>
  );
};

const BookCompletionModal = () => {
  const {
    pendingCompletionModal,
    dismissBookCompletionModal,
    books,
    readingSessions,
    updateBookReview,
    updateBookLanguages,
    updateBookEdition,
  } = useTaskContext();

  const book = pendingCompletionModal?.bookId
    ? books.find((b) => b.id === pendingCompletionModal.bookId) || null
    : null;

  return (
    <Dialog open={Boolean(book)} onClose={dismissBookCompletionModal} maxWidth="xs" fullWidth>
      {book && pendingCompletionModal && (
        <BookCompletionModalBody
          key={`${book.id}-${pendingCompletionModal.langCode || 'single'}-${pendingCompletionModal.openedAt}`}
          book={book}
          langCode={pendingCompletionModal.langCode || null}
          justSavedSession={pendingCompletionModal.justSavedSession || null}
          readingSessions={readingSessions}
          updateBookReview={updateBookReview}
          updateBookLanguages={updateBookLanguages}
          updateBookEdition={updateBookEdition}
          onClose={dismissBookCompletionModal}
        />
      )}
    </Dialog>
  );
};

export default BookCompletionModal;
