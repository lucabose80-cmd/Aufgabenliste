import { useMemo, useState } from 'react';
import {
  Autocomplete, Box, Button, Dialog, DialogContent, DialogTitle,
  Divider, FormControlLabel, IconButton, InputAdornment, Switch, TextField, Tooltip, Typography
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import HandshakeIcon from '@mui/icons-material/Handshake';
import LinkIcon from '@mui/icons-material/Link';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import SearchIcon from '@mui/icons-material/Search';
import ShareIcon from '@mui/icons-material/Share';
import { format } from 'date-fns';
import { useAuth } from '../context/AuthContext';
import { useTaskContext } from '../context/TaskContext';
import BookCover from './BookCover';
import SharedShelfView from './SharedShelfView';
import { createShelfShareLink, selectBooksForShareMode } from '../utils/shelfShare';

const formatGermanDate = (isoDate) => {
  if (!isoDate) return '';
  try {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return String(isoDate);
    return format(d, 'dd.MM.yyyy');
  } catch {
    return String(isoDate);
  }
};

const DEFAULT_TITLES = {
  selected: 'Meine Buchempfehlungen',
  'physical-available': 'Verfügbare Bücher zum Ausleihen',
  'physical-all': 'Mein physisches Bücherregal',
};

const BookLendingShareDialogBody = ({ onClose, initialTab = 0, preselectedBookIds = null }) => {
  const { user } = useAuth();
  const {
    books,
    userDisplayName,
    savedShelfShareId,
    saveShelfShareId,
    lendBook,
    returnLentBook,
  } = useTaskContext();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const hasPreselection = Array.isArray(preselectedBookIds) && preselectedBookIds.length > 0;
  const physicalCount = useMemo(() => books.filter((b) => Boolean(b.ownedPhysical)).length, [books]);

  const [tab, setTab] = useState(initialTab);

  // Tab 0: Verleih state
  const lentBooks = useMemo(
    () => books.filter((b) => typeof b.lentTo === 'string' && b.lentTo.trim()),
    [books]
  );
  const availableCount = useMemo(
    () => books.filter((b) => Boolean(b.ownedPhysical) && !(typeof b.lentTo === 'string' && b.lentTo.trim())).length,
    [books]
  );

  const lendableOptions = useMemo(() => {
    const openBooks = books.filter((b) => !(typeof b.lentTo === 'string' && b.lentTo.trim()));
    return [...openBooks].sort((a, b) => {
      if (Boolean(a.ownedPhysical) !== Boolean(b.ownedPhysical)) {
        return a.ownedPhysical ? -1 : 1;
      }
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [books]);

  const knownBorrowers = useMemo(() => {
    const set = new Set();
    books.forEach((b) => {
      if (b.lentTo && b.lentTo.trim()) set.add(b.lentTo.trim());
      if (Array.isArray(b.loanHistory)) {
        b.loanHistory.forEach((entry) => {
          if (entry?.to && entry.to.trim()) set.add(entry.to.trim());
        });
      }
    });
    return Array.from(set).slice(0, 8);
  }, [books]);

  const [lendBookObj, setLendBookObj] = useState(() => {
    if (hasPreselection) {
      const found = lendableOptions.find((b) => b.id === preselectedBookIds[0]);
      if (found) return found;
    }
    return null;
  });
  const [borrowerName, setBorrowerName] = useState('');
  const [lentAt, setLentAt] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [lentNote, setLentNote] = useState('');
  const [lendFeedback, setLendFeedback] = useState('');

  const handleCreateLoan = (e) => {
    e.preventDefault();
    if (!lendBookObj || !borrowerName.trim()) return;
    lendBook(lendBookObj.id, borrowerName.trim(), lentAt, lentNote.trim());
    setLendFeedback(`„${lendBookObj.name}“ als verliehen an ${borrowerName.trim()} gespeichert.`);
    setLendBookObj(null);
    setBorrowerName('');
    setLentNote('');
    setLentAt(format(new Date(), 'yyyy-MM-dd'));
    setTimeout(() => setLendFeedback(''), 3500);
  };

  // Tab 1: Share link state
  const [shareMode, setShareMode] = useState(() => {
    if (hasPreselection) return 'selected';
    if (physicalCount > 0) return 'physical-available';
    return 'selected';
  });
  const [selectedBookIds, setSelectedBookIds] = useState(() => (hasPreselection ? [...preselectedBookIds] : []));
  const [pickerSearch, setPickerSearch] = useState('');
  const [shareTitle, setShareTitle] = useState(() => {
    if (hasPreselection) return DEFAULT_TITLES.selected;
    if (physicalCount > 0) return DEFAULT_TITLES['physical-available'];
    return DEFAULT_TITLES.selected;
  });
  const [titleTouched, setTitleTouched] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const [showRatings, setShowRatings] = useState(true);
  const [showNotes, setShowNotes] = useState(false);
  const [showAvailability, setShowAvailability] = useState(true);
  const [showDescriptions, setShowDescriptions] = useState(true);

  const [shareLoading, setShareLoading] = useState(false);
  const [shareResult, setShareResult] = useState(null);
  const [shareStale, setShareStale] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const markShareDirty = () => {
    setCopiedLink(false);
    if (shareResult) setShareStale(true);
  };

  const pickerBooks = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return [...books]
      .filter((b) => {
        if (!q) return true;
        return [b.name, b.author, b.series].filter(Boolean).join(' ').toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aSel = selectedBookIds.includes(a.id);
        const bSel = selectedBookIds.includes(b.id);
        if (aSel !== bSel) return aSel ? -1 : 1;
        if (Boolean(a.ownedPhysical) !== Boolean(b.ownedPhysical)) return a.ownedPhysical ? -1 : 1;
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [books, pickerSearch, selectedBookIds]);

  const matchedShareCount = useMemo(
    () => selectBooksForShareMode(books, shareMode, selectedBookIds).length,
    [books, shareMode, selectedBookIds]
  );

  const handleModeChange = (nextMode) => {
    setShareMode(nextMode);
    setShareResult(null);
    setShareStale(false);
    if (!titleTouched) {
      setShareTitle(DEFAULT_TITLES[nextMode] || 'Mein Bücherregal');
    }
  };

  const toggleSelectBook = (id) => {
    setShareResult(null);
    setShareStale(false);
    setSelectedBookIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGenerateLink = async () => {
    if (matchedShareCount === 0 || shareLoading) return;
    setShareLoading(true);
    setCopiedLink(false);
    try {
      const ownerName = userDisplayName || user?.displayName || '';
      const result = await createShelfShareLink({
        user,
        ownerName,
        title: shareTitle.trim() || DEFAULT_TITLES[shareMode],
        message: shareMessage.trim(),
        mode: shareMode,
        selectedBookIds,
        books,
        showRatings,
        showNotes,
        showAvailability,
        showDescriptions,
        existingShareId: shareMode !== 'selected' ? savedShelfShareId : null,
      });
      setShareResult(result);
      setShareStale(false);
      if (shareMode !== 'selected' && result.shareId && result.shareId !== savedShelfShareId) {
        saveShelfShareId(result.shareId);
      }
    } finally {
      setShareLoading(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!shareResult?.url) return;
    try {
      await navigator.clipboard.writeText(shareResult.url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      window.prompt('Link kopieren:', shareResult.url);
    }
  };

  const handleNativeShare = async () => {
    if (!shareResult?.url) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle.trim() || 'Mein Bücherregal',
          text: shareMessage.trim() || undefined,
          url: shareResult.url,
        });
        return;
      } catch {
        // Fall through
      }
    }
    handleCopyUrl();
  };

  return (
    <>
      <DialogTitle
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pb: 1.25,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <HandshakeIcon fontSize="small" color="primary" />
          <Typography variant="h6" fontWeight={700} sx={{ fontFamily: (t) => t.typography.h5.fontFamily, fontSize: '1.15rem' }}>
            Regal, Verleih &amp; Link
          </Typography>
        </Box>
        <IconButton size="small" onClick={onClose} sx={{ color: 'text.secondary' }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, pt: '16px !important', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {/* Segmented Tab Switch */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 0.6,
            p: 0.45,
            borderRadius: '12px',
            bgcolor: 'background.surfaceVariant',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          {[
            { id: 0, label: `Verliehen${lentBooks.length > 0 ? ` (${lentBooks.length})` : ''}`, icon: HandshakeIcon },
            { id: 1, label: 'Link teilen', icon: LinkIcon },
          ].map(({ id, label, icon: IconComp }) => {
            const active = tab === id;
            return (
              <Box
                key={id}
                onClick={() => setTab(id)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 0.75,
                  py: 0.8,
                  borderRadius: '9px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  bgcolor: active ? 'background.paper' : 'transparent',
                  color: active ? 'primary.main' : 'text.secondary',
                  fontWeight: active ? 700 : 500,
                  fontSize: '0.84rem',
                  boxShadow: active ? (isDark ? '0 2px 6px rgba(0,0,0,0.4)' : '0 1px 4px rgba(42,33,26,0.08)') : 'none',
                }}
              >
                <IconComp sx={{ fontSize: 16 }} />
                <span>{label}</span>
              </Box>
            );
          })}
        </Box>

        {/* Tab 0: Verleih & Rückgabe */}
        {tab === 0 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {/* Summary strip */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 1,
              }}
            >
              {[
                { label: 'Physisch', value: physicalCount, color: 'text.primary' },
                { label: 'Verfügbar', value: availableCount, color: 'success.main' },
                { label: 'Verliehen', value: lentBooks.length, color: isDark ? '#E2B164' : '#B57B20' },
              ].map((stat) => (
                <Box
                  key={stat.label}
                  sx={{
                    p: 1.25,
                    borderRadius: '12px',
                    bgcolor: 'background.surfaceVariant',
                    border: '1px solid',
                    borderColor: 'divider',
                    textAlign: 'center',
                  }}
                >
                  <Typography variant="h6" fontWeight={700} sx={{ color: stat.color, fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
                    {stat.value}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem', fontWeight: 600 }}>
                    {stat.label}
                  </Typography>
                </Box>
              ))}
            </Box>

            {/* Currently Lent Books */}
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ display: 'block', mb: 1, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Aktuell verliehen
              </Typography>
              {lentBooks.length === 0 ? (
                <Box sx={{ p: 2, borderRadius: '12px', bgcolor: 'background.surfaceVariant', textAlign: 'center' }}>
                  <Typography variant="body2" color="text.secondary">
                    Gerade ist kein Buch verliehen.
                  </Typography>
                </Box>
              ) : (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {lentBooks.map((book) => (
                    <Box
                      key={book.id}
                      sx={{
                        p: 1.25,
                        borderRadius: '14px',
                        bgcolor: alpha(theme.palette.warning.main, isDark ? 0.1 : 0.06),
                        border: '1px solid',
                        borderColor: alpha(theme.palette.warning.main, 0.35),
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.25,
                      }}
                    >
                      <BookCover coverUrl={book.coverUrl} title={book.name} width={38} height={56} borderRadius="6px" sx={{ flexShrink: 0 }} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="subtitle2" fontWeight={700} noWrap sx={{ lineHeight: 1.25 }}>
                          {book.name}
                        </Typography>
                        <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: isDark ? '#E2B164' : '#B57B20', mt: 0.2 }}>
                          Verliehen an {book.lentTo}
                          {book.lentAt ? ` · seit ${formatGermanDate(book.lentAt)}` : ''}
                        </Typography>
                        {book.lentNote && (
                          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', fontSize: '0.7rem' }}>
                            {book.lentNote}
                          </Typography>
                        )}
                      </Box>
                      <Button
                        size="small"
                        variant="contained"
                        color="success"
                        startIcon={<AssignmentTurnedInIcon sx={{ fontSize: 15 }} />}
                        onClick={() => returnLentBook(book.id)}
                        sx={{ borderRadius: '9px', px: 1.25, py: 0.5, fontSize: '0.72rem', flexShrink: 0 }}
                      >
                        Zurück
                      </Button>
                    </Box>
                  ))}
                </Box>
              )}
            </Box>

            <Divider />

            {/* Quick Lend Form */}
            <Box
              component="form"
              onSubmit={handleCreateLoan}
              sx={{
                p: 1.75,
                borderRadius: '14px',
                bgcolor: 'background.surfaceVariant',
                border: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                flexDirection: 'column',
                gap: 1.35,
              }}
            >
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Buch verleihen
              </Typography>

              <Autocomplete
                options={lendableOptions}
                value={lendBookObj}
                onChange={(_, val) => setLendBookObj(val)}
                getOptionLabel={(opt) => `${opt.name || ''}${opt.author ? ` · ${opt.author}` : ''}${opt.ownedPhysical ? ' (Physisch)' : ''}`}
                noOptionsText="Alle Bücher bereits verliehen oder noch keine angelegt"
                size="small"
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Buch auswählen"
                    placeholder="Buch suchen..."
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
                  />
                )}
              />

              <TextField
                label="An wen verliehen?"
                value={borrowerName}
                onChange={(e) => setBorrowerName(e.target.value)}
                size="small"
                fullWidth
                placeholder="z. B. Lisa, Tom..."
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
              />

              {knownBorrowers.length > 0 && (
                <Box sx={{ display: 'flex', gap: 0.6, flexWrap: 'wrap', mt: -0.4 }}>
                  {knownBorrowers.map((name) => (
                    <Box
                      key={name}
                      onClick={() => setBorrowerName(name)}
                      sx={{
                        px: 1,
                        py: 0.25,
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        bgcolor: borrowerName === name ? alpha(theme.palette.primary.main, 0.16) : 'background.paper',
                        border: '1px solid',
                        borderColor: borrowerName === name ? 'primary.main' : 'divider',
                        color: borrowerName === name ? 'primary.main' : 'text.secondary',
                      }}
                    >
                      {name}
                    </Box>
                  ))}
                </Box>
              )}

              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.3fr' }, gap: 1 }}>
                <TextField
                  label="Seit wann"
                  type="date"
                  value={lentAt}
                  onChange={(e) => setLentAt(e.target.value)}
                  size="small"
                  slotProps={{ inputLabel: { shrink: true } }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
                />
                <TextField
                  label="Notiz (optional)"
                  value={lentNote}
                  onChange={(e) => setLentNote(e.target.value)}
                  size="small"
                  placeholder="z. B. Hardcover"
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
                />
              </Box>

              {lendFeedback && (
                <Typography variant="caption" color="success.main" fontWeight={600}>
                  ✓ {lendFeedback}
                </Typography>
              )}

              <Button
                type="submit"
                variant="contained"
                disabled={!lendBookObj || !borrowerName.trim()}
                startIcon={<HandshakeIcon />}
                sx={{ borderRadius: '10px', py: 0.9 }}
              >
                Als verliehen speichern
              </Button>
            </Box>
          </Box>
        )}

        {/* Tab 1: Share Link */}
        {tab === 1 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ display: 'block', mb: 0.85, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Was möchtest du teilen?
              </Typography>
              <Box sx={{ display: 'flex', gap: 0.7, flexWrap: 'wrap' }}>
                {[
                  { id: 'selected', label: 'Auswahl empfehlen' },
                  { id: 'physical-available', label: `Verfügbare (${availableCount})` },
                  { id: 'physical-all', label: `Ganzes Regal (${physicalCount})` },
                ].map((opt) => {
                  const active = shareMode === opt.id;
                  return (
                    <Box
                      key={opt.id}
                      onClick={() => handleModeChange(opt.id)}
                      sx={{
                        px: 1.25,
                        py: 0.55,
                        borderRadius: '10px',
                        cursor: 'pointer',
                        userSelect: 'none',
                        fontSize: '0.76rem',
                        fontWeight: active ? 700 : 500,
                        bgcolor: active ? alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12) : 'background.surfaceVariant',
                        border: '1px solid',
                        borderColor: active ? 'primary.main' : 'divider',
                        color: active ? 'primary.main' : 'text.secondary',
                      }}
                    >
                      {opt.label}
                    </Box>
                  );
                })}
              </Box>
            </Box>

            {shareMode === 'selected' && (
              <Box
                sx={{
                  p: 1.35,
                  borderRadius: '14px',
                  bgcolor: 'background.surfaceVariant',
                  border: '1px solid',
                  borderColor: 'divider',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.75, flexWrap: 'wrap' }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    {selectedBookIds.length} ausgewählt
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                    {availableCount > 0 && (
                      <Button
                        size="small"
                        onClick={() => {
                          setShareResult(null);
                          setShareStale(false);
                          setSelectedBookIds(books.filter((b) => b.ownedPhysical && !b.lentTo).map((b) => b.id));
                        }}
                        sx={{ minHeight: 0, py: 0.2, px: 0.85, fontSize: '0.68rem' }}
                      >
                        Verfügbare
                      </Button>
                    )}
                    {physicalCount > 0 && (
                      <Button
                        size="small"
                        onClick={() => {
                          setShareResult(null);
                          setShareStale(false);
                          setSelectedBookIds(books.filter((b) => b.ownedPhysical).map((b) => b.id));
                        }}
                        sx={{ minHeight: 0, py: 0.2, px: 0.85, fontSize: '0.68rem' }}
                      >
                        Alle physischen
                      </Button>
                    )}
                    {selectedBookIds.length > 0 && (
                      <Button
                        size="small"
                        color="error"
                        onClick={() => {
                          setShareResult(null);
                          setShareStale(false);
                          setSelectedBookIds([]);
                        }}
                        sx={{ minHeight: 0, py: 0.2, px: 0.85, fontSize: '0.68rem' }}
                      >
                        Leeren
                      </Button>
                    )}
                  </Box>
                </Box>

                <TextField
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Bücher für Link suchen..."
                  size="small"
                  fullWidth
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon sx={{ fontSize: 17, color: 'text.secondary' }} />
                        </InputAdornment>
                      ),
                      sx: { borderRadius: '10px', bgcolor: 'background.paper' },
                    },
                  }}
                />

                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: 'repeat(3, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' },
                    gap: 1,
                    maxHeight: 220,
                    overflowY: 'auto',
                    pr: 0.25,
                  }}
                >
                  {pickerBooks.map((b) => {
                    const selected = selectedBookIds.includes(b.id);
                    return (
                      <Box
                        key={b.id}
                        onClick={() => toggleSelectBook(b.id)}
                        sx={{ cursor: 'pointer', userSelect: 'none' }}
                      >
                        <Box
                          sx={{
                            position: 'relative',
                            width: '100%',
                            aspectRatio: '2 / 3',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            boxShadow: selected
                              ? `0 0 0 2.5px ${theme.palette.primary.main}`
                              : 'none',
                          }}
                        >
                          <BookCover
                            coverUrl={b.coverUrl}
                            title={b.name}
                            width="100%"
                            height="100%"
                            borderRadius="8px"
                            showTitleFallback
                            sx={{ height: '100%' }}
                          />
                          {selected && (
                            <Box
                              sx={{
                                position: 'absolute',
                                top: 4,
                                right: 4,
                                width: 20,
                                height: 20,
                                borderRadius: '50%',
                                bgcolor: 'primary.main',
                                color: 'primary.contrastText',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <CheckIcon sx={{ fontSize: 13 }} />
                            </Box>
                          )}
                          {b.lentTo && (
                            <Box
                              sx={{
                                position: 'absolute',
                                bottom: 4,
                                left: 4,
                                px: 0.5,
                                py: 0.1,
                                borderRadius: '4px',
                                bgcolor: 'rgba(23,20,18,0.88)',
                                color: '#E2B164',
                                fontSize: '0.58rem',
                                fontWeight: 700,
                              }}
                            >
                              Verliehen
                            </Box>
                          )}
                        </Box>
                        <Typography variant="caption" noWrap sx={{ display: 'block', mt: 0.4, fontSize: '0.68rem', fontWeight: selected ? 700 : 500, color: selected ? 'primary.main' : 'text.primary', textAlign: 'center' }}>
                          {b.name}
                        </Typography>
                      </Box>
                    );
                  })}
                </Box>
              </Box>
            )}

            {shareMode !== 'selected' && matchedShareCount === 0 && (
              <Box sx={{ p: 1.5, borderRadius: '12px', bgcolor: alpha(theme.palette.warning.main, 0.1), border: '1px solid', borderColor: alpha(theme.palette.warning.main, 0.35) }}>
                <Typography variant="caption" color="text.primary" fontWeight={600}>
                  Noch keine Bücher als „Physisch im Regal“ markiert — öffne ein Buch oder wechsle auf „Auswahl empfehlen“, um beliebige Bücher direkt per Link zu teilen.
                </Typography>
              </Box>
            )}

            <TextField
              label="Titel für deinen Regal-Link"
              value={shareTitle}
              onChange={(e) => {
                setShareTitle(e.target.value);
                setTitleTouched(true);
                markShareDirty();
              }}
              size="small"
              fullWidth
            />

            <TextField
              label="Nachricht (optional)"
              value={shareMessage}
              onChange={(e) => {
                setShareMessage(e.target.value);
                markShareDirty();
              }}
              size="small"
              fullWidth
              multiline
              minRows={2}
              maxRows={3}
              placeholder="z. B. Sag einfach Bescheid, welches Buch ich dir mitbringen soll!"
            />

            {/* Privacy Switches (borrower names are NEVER shared) */}
            <Box
              sx={{
                p: 1.25,
                borderRadius: '12px',
                bgcolor: 'background.surfaceVariant',
                display: 'flex',
                flexDirection: 'column',
                gap: 0.25,
              }}
            >
              <FormControlLabel
                control={(
                  <Switch
                    size="small"
                    checked={showDescriptions}
                    onChange={(e) => {
                      setShowDescriptions(e.target.checked);
                      markShareDirty();
                    }}
                  />
                )}
                label={<Typography variant="caption" fontWeight={600}>Klappentext anzeigen</Typography>}
              />
              <FormControlLabel
                control={(
                  <Switch
                    size="small"
                    checked={showRatings}
                    onChange={(e) => {
                      setShowRatings(e.target.checked);
                      markShareDirty();
                    }}
                  />
                )}
                label={<Typography variant="caption" fontWeight={600}>Eigene Bewertungen anzeigen</Typography>}
              />
              <FormControlLabel
                control={(
                  <Switch
                    size="small"
                    checked={showNotes}
                    onChange={(e) => {
                      setShowNotes(e.target.checked);
                      markShareDirty();
                    }}
                  />
                )}
                label={<Typography variant="caption" fontWeight={600}>Kommentar / Fazit anzeigen</Typography>}
              />
              <FormControlLabel
                control={(
                  <Switch
                    size="small"
                    checked={showAvailability}
                    onChange={(e) => {
                      setShowAvailability(e.target.checked);
                      markShareDirty();
                    }}
                  />
                )}
                label={<Typography variant="caption" fontWeight={600}>Verfügbar / Verliehen anzeigen (Namen bleiben privat)</Typography>}
              />
            </Box>

            <Button
              variant="contained"
              onClick={handleGenerateLink}
              disabled={matchedShareCount === 0 || shareLoading}
              startIcon={<LinkIcon />}
              sx={{ borderRadius: '10px', py: 1 }}
            >
              {shareLoading
                ? 'Erstelle Link...'
                : (shareResult ? 'Link aktualisieren' : `Regal-Link erstellen (${matchedShareCount} ${matchedShareCount === 1 ? 'Buch' : 'Bücher'})`)}
            </Button>

            {shareResult && (
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: '14px',
                  bgcolor: alpha(theme.palette.primary.main, isDark ? 0.14 : 0.08),
                  border: '1px solid',
                  borderColor: alpha(theme.palette.primary.main, 0.35),
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1,
                }}
              >
                <Typography variant="caption" fontWeight={700} color={shareStale ? 'warning.main' : 'primary.main'}>
                  {shareStale
                    ? 'Einstellungen geändert – tippe oben auf „Link aktualisieren“'
                    : (shareResult.isLive
                      ? '✓ Live-Link bereit — Änderungen am Verleih-Status aktualisieren sich mit'
                      : '✓ Kompakt-Link bereit (auch ohne Login teilbar)')}
                </Typography>
                <Box
                  sx={{
                    p: 1,
                    borderRadius: '10px',
                    bgcolor: 'background.paper',
                    border: '1px solid',
                    borderColor: 'divider',
                    fontSize: '0.75rem',
                    fontFamily: 'monospace',
                    wordBreak: 'break-all',
                    maxHeight: 68,
                    overflowY: 'auto',
                  }}
                >
                  {shareResult.url}
                </Box>
                <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={copiedLink ? <CheckIcon fontSize="small" /> : <ContentCopyIcon fontSize="small" />}
                    onClick={handleCopyUrl}
                    sx={{ flex: 1, borderRadius: '9px' }}
                  >
                    {copiedLink ? 'Kopiert!' : 'Kopieren'}
                  </Button>
                  <Tooltip title="Über System-Share senden">
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<ShareIcon fontSize="small" />}
                      onClick={handleNativeShare}
                      sx={{ borderRadius: '9px', borderColor: 'divider' }}
                    >
                      Teilen
                    </Button>
                  </Tooltip>
                  <Tooltip title="Geteilte Ansicht testen">
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<OpenInNewIcon fontSize="small" />}
                      onClick={() => setPreviewOpen(true)}
                      sx={{ borderRadius: '9px', borderColor: 'divider' }}
                    >
                      Vorschau
                    </Button>
                  </Tooltip>
                </Box>
              </Box>
            )}
          </Box>
        )}
      </DialogContent>

      {/* Fullscreen Preview of SharedShelfView */}
      <Dialog fullScreen open={previewOpen && Boolean(shareResult?.previewPayload)} onClose={() => setPreviewOpen(false)}>
        {shareResult?.previewPayload && (
          <SharedShelfView
            previewData={shareResult.previewPayload}
            onClose={() => setPreviewOpen(false)}
          />
        )}
      </Dialog>
    </>
  );
};

const BookLendingShareDialog = ({ open, onClose, initialTab = 0, preselectedBookIds = null }) => {
  const preKey = Array.isArray(preselectedBookIds) ? preselectedBookIds.join(',') : 'none';
  return (
    <Dialog open={Boolean(open)} onClose={onClose} maxWidth="sm" fullWidth>
      {open && (
        <BookLendingShareDialogBody
          key={`lend-share-${initialTab}-${preKey}`}
          onClose={onClose}
          initialTab={initialTab}
          preselectedBookIds={preselectedBookIds}
        />
      )}
    </Dialog>
  );
};

export default BookLendingShareDialog;
