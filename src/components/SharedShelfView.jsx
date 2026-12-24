import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box, Button, Card, CircularProgress, Dialog, DialogContent,
  IconButton, InputAdornment, TextField, ThemeProvider, Tooltip, Typography, useMediaQuery
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AutoStoriesIcon from '@mui/icons-material/AutoStories';
import BookmarkAddedIcon from '@mui/icons-material/BookmarkAdded';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import SearchIcon from '@mui/icons-material/Search';
import ShareIcon from '@mui/icons-material/Share';
import StarIcon from '@mui/icons-material/Star';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import BookCover from './BookCover';
import { LanguageCoverBadge, LanguagePill } from './LanguageBadge';
import { createAppTheme } from '../Theme';
import { fetchBookDescription } from '../utils/bookCoverApi';
import { loadSharedShelf } from '../utils/shelfShare';
import { chunkItems, getShelfRecessSx, getWoodLedgeSx } from '../utils/shelfStyles';

const SharedShelfInner = ({ shareSearch, previewData, onClose, colorMode, onToggleColorMode }) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const isMdUp = useMediaQuery(theme.breakpoints.up('md'));
  const isSmUp = useMediaQuery(theme.breakpoints.up('sm'));
  const shelfCols = isMdUp ? 5 : (isSmUp ? 4 : 3);

  const [data, setData] = useState(previewData || null);
  const [loading, setLoading] = useState(!previewData);
  const [error, setError] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'available' | 'genre:<name>'
  const [activeBook, setActiveBook] = useState(null);
  const [requestedIds, setRequestedIds] = useState([]);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [liveBlurbs, setLiveBlurbs] = useState({});
  const [loadingBlurbId, setLoadingBlurbId] = useState(null);
  const [blurbExpanded, setBlurbExpanded] = useState(false);
  const fetchedBlurbIdsRef = useRef(new Set());

  useEffect(() => {
    setBlurbExpanded(false);
    if (!activeBook || data?.showDescriptions === false) return undefined;
    const bookId = activeBook.id;
    const existing = String(activeBook.description || '').trim();
    const looksTruncated = existing.endsWith('…');
    if ((existing && !looksTruncated) || fetchedBlurbIdsRef.current.has(bookId)) {
      return undefined;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return undefined;

    fetchedBlurbIdsRef.current.add(bookId);
    let cancelled = false;
    setLoadingBlurbId(bookId);
    fetchBookDescription(activeBook.name, activeBook.author || '', activeBook.languages?.[0] || null)
      .then((desc) => {
        if (cancelled) return;
        setLiveBlurbs((prev) => ({ ...prev, [bookId]: desc || null }));
      })
      .catch(() => {
        if (cancelled) return;
        setLiveBlurbs((prev) => ({ ...prev, [bookId]: null }));
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingBlurbId((cur) => (cur === bookId ? null : cur));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeBook?.id, data?.showDescriptions]);

  useEffect(() => {
    if (previewData) {
      setData(previewData);
      setLoading(false);
      setError(false);
      return undefined;
    }
    let mounted = true;
    setLoading(true);
    setError(false);
    const searchStr = shareSearch ?? (typeof window !== 'undefined' ? window.location.search : '');
    loadSharedShelf(searchStr)
      .then((loaded) => {
        if (!mounted) return;
        if (!loaded) {
          setError(true);
          setData(null);
        } else {
          setData(loaded);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [previewData, shareSearch]);

  const books = useMemo(() => (Array.isArray(data?.books) ? data.books : []), [data]);
  const showAvailability = data?.showAvailability !== false;

  const topGenres = useMemo(() => {
    const counts = new Map();
    books.forEach((b) => {
      (b.categories || []).forEach((c) => {
        counts.set(c, (counts.get(c) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name]) => name);
  }, [books]);

  const availableCount = useMemo(
    () => books.filter((b) => !b.isLent).length,
    [books]
  );

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((b) => {
      if (statusFilter === 'available' && b.isLent) return false;
      if (statusFilter.startsWith('genre:')) {
        const g = statusFilter.slice(6);
        if (!(b.categories || []).includes(g)) return false;
      }
      if (q) {
        const hay = [b.name, b.author, b.series, b.universe, b.description, ...(b.categories || []), ...(b.tags || [])]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [books, statusFilter, searchQuery]);

  const requestedBooks = useMemo(
    () => books.filter((b) => requestedIds.includes(b.id)),
    [books, requestedIds]
  );

  const toggleRequested = (bookId) => {
    setRequestedIds((prev) =>
      prev.includes(bookId) ? prev.filter((id) => id !== bookId) : [...prev, bookId]
    );
  };

  const buildRequestText = () => {
    const lines = requestedBooks.map((b) => `• ${b.name}${b.author ? ` (${b.author})` : ''}`);
    const intro = data?.ownerName
      ? `Hey ${data.ownerName}, ich würde mir gerne aus deinem Regal ausleihen:`
      : 'Hey, ich würde mir gerne folgende Bücher ausleihen:';
    return `${intro}\n\n${lines.join('\n')}`;
  };

  const handleCopyRequest = async () => {
    const text = buildRequestText();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2200);
    } catch {
      // Fallback
      window.prompt('Anfrage kopieren:', text);
    }
  };

  const handleShareRequest = async () => {
    const text = buildRequestText();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: data?.title || 'Buch-Ausleih-Anfrage', text });
        return;
      } catch {
        // Fall through to WhatsApp web URL
      }
    }
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  if (loading) {
    return (
      <Box sx={{ minHeight: '100dvh', bgcolor: 'background.default', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, p: 3 }}>
        <CircularProgress size={30} />
        <Typography variant="body2" color="text.secondary">
          Regal wird geladen...
        </Typography>
      </Box>
    );
  }

  if (error || !data) {
    return (
      <Box sx={{ minHeight: '100dvh', bgcolor: 'background.default', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3 }}>
        <Card sx={{ maxWidth: 420, width: '100%', p: 3.5, borderRadius: '18px', textAlign: 'center' }}>
          <MenuBookIcon sx={{ fontSize: 42, color: 'text.secondary', opacity: 0.6, mb: 1.5 }} />
          <Typography variant="h6" fontWeight={700} sx={{ fontFamily: (t) => t.typography.h5.fontFamily, mb: 1 }}>
            Regal nicht gefunden
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
            Dieser Regal-Link ist ungültig oder wurde entfernt. Bitte den Besitzer um einen aktuellen Link.
          </Typography>
          {onClose && (
            <Button variant="contained" onClick={onClose} sx={{ borderRadius: '10px', px: 3 }}>
              Zur App
            </Button>
          )}
        </Card>
      </Box>
    );
  }

  const rows = chunkItems(filteredBooks, shelfCols);

  return (
    <Box sx={{ minHeight: '100dvh', bgcolor: 'background.default', color: 'text.primary', pb: requestedBooks.length > 0 ? 15 : 6 }}>
      {/* Editorial Paper Header */}
      <Box
        sx={{
          borderBottom: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.default',
          px: { xs: 2, sm: 3.5 },
          py: { xs: 2, sm: 2.5 },
        }}
      >
        <Box sx={{ maxWidth: 920, mx: 'auto', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.35, minWidth: 0 }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: '10px',
                bgcolor: alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1),
                border: '1px solid',
                borderColor: alpha(theme.palette.primary.main, 0.28),
                color: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                mt: 0.2,
              }}
            >
              <AutoStoriesIcon fontSize="small" />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="h5"
                sx={{
                  fontFamily: (t) => t.typography.h3.fontFamily,
                  fontWeight: 700,
                  fontSize: { xs: '1.25rem', sm: '1.5rem' },
                  lineHeight: 1.15,
                }}
              >
                {data.title || 'Geteiltes Bücherregal'}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.3 }}>
                {data.ownerName ? `von ${data.ownerName} · ` : ''}
                {books.length} {books.length === 1 ? 'Buch' : 'Bücher'}
                {showAvailability ? ` · ${availableCount} verfügbar` : ''}
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
            <Tooltip title={colorMode === 'dark' ? 'Helles Papier' : 'Dunkles Espresso'}>
              <IconButton
                size="small"
                onClick={onToggleColorMode}
                sx={{
                  borderRadius: '10px',
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                }}
              >
                {colorMode === 'dark' ? <LightModeIcon fontSize="small" /> : <DarkModeIcon fontSize="small" />}
              </IconButton>
            </Tooltip>
            {onClose && (
              <Button
                size="small"
                variant="outlined"
                onClick={onClose}
                sx={{ borderRadius: '10px', borderColor: 'divider', px: 1.5 }}
              >
                {previewData ? 'Schließen' : 'Zur App'}
              </Button>
            )}
          </Box>
        </Box>
      </Box>

      {/* Main Content */}
      <Box sx={{ maxWidth: 920, mx: 'auto', px: { xs: 2, sm: 3.5 }, pt: 2.25, display: 'flex', flexDirection: 'column', gap: 2 }}>
        {data.message && (
          <Card sx={{ p: 1.75, borderRadius: '14px', borderLeft: '3.5px solid', borderColor: 'divider', borderLeftColor: 'primary.main' }}>
            <Typography variant="body2" sx={{ fontStyle: 'italic', color: 'text.primary', lineHeight: 1.5 }}>
              „{data.message}“
            </Typography>
          </Card>
        )}

        {/* Search + Filter Pills */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.15 }}>
          {books.length > 4 && (
            <TextField
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Im Regal suchen (Titel, Autor, Reihe, Genre)..."
              size="small"
              fullWidth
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
          )}

          <Box sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', pb: 0.25, scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
            {[
              { id: 'all', label: `Alle (${books.length})` },
              ...(showAvailability ? [{ id: 'available', label: `Verfügbar (${availableCount})` }] : []),
              ...topGenres.map((g) => ({ id: `genre:${g}`, label: g })),
            ].map((pill) => {
              const active = statusFilter === pill.id;
              return (
                <Box
                  key={pill.id}
                  onClick={() => setStatusFilter(pill.id)}
                  sx={{
                    px: 1.35,
                    py: 0.5,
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
                  {pill.label}
                </Box>
              );
            })}
          </Box>
        </Box>

        {/* Wooden Front-Cover Shelves */}
        {filteredBooks.length === 0 ? (
          <Card sx={{ p: 4, textAlign: 'center', borderRadius: '16px' }}>
            <Typography variant="body2" color="text.secondary">
              Keine passenden Bücher in diesem Regal.
            </Typography>
          </Card>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
            {rows.map((row, rowIdx) => (
              <Box key={`shared-row-${rowIdx}-${row[0]?.id || rowIdx}`}>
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
                  {row.map((book) => {
                    const isRequested = requestedIds.includes(book.id);
                    return (
                      <Box
                        key={book.id}
                        onClick={() => setActiveBook(book)}
                        sx={{
                          position: 'relative',
                          width: '100%',
                          aspectRatio: '2 / 3',
                          borderRadius: '6px 6px 2px 2px',
                          overflow: 'hidden',
                          cursor: 'pointer',
                          userSelect: 'none',
                          boxShadow: isRequested
                            ? `0 0 0 2.5px ${theme.palette.primary.main}, 0 6px 16px rgba(0, 0, 0, 0.42)`
                            : (isDark ? '0 4px 12px rgba(0, 0, 0, 0.46)' : '0 4px 10px rgba(42, 33, 26, 0.20)'),
                          opacity: book.isLent ? 0.78 : 1,
                          transition: 'box-shadow 0.16s ease, opacity 0.16s ease',
                        }}
                      >
                        <BookCover
                          coverUrl={book.coverUrl}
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
                              fontSize: '0.66rem',
                              fontWeight: 700,
                              lineHeight: 1.25,
                            }}
                          >
                            #{book.seriesNumber}
                          </Box>
                        )}

                        {isRequested && (
                          <Box
                            sx={{
                              position: 'absolute',
                              top: 5,
                              right: 5,
                              width: 22,
                              height: 22,
                              borderRadius: '50%',
                              bgcolor: 'primary.main',
                              color: 'primary.contrastText',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              boxShadow: '0 2px 8px rgba(0,0,0,0.45)',
                            }}
                          >
                            <CheckIcon sx={{ fontSize: 14 }} />
                          </Box>
                        )}

                        {showAvailability && (
                          <Box
                            sx={{
                              position: 'absolute',
                              bottom: 5,
                              left: 5,
                              px: 0.6,
                              py: 0.12,
                              borderRadius: '5px',
                              bgcolor: book.isLent ? 'rgba(23, 20, 18, 0.9)' : 'rgba(62, 110, 79, 0.92)',
                              color: book.isLent ? '#E2B164' : '#FAF6F0',
                              border: book.isLent ? '1px solid rgba(226, 177, 100, 0.5)' : 'none',
                              fontSize: '0.62rem',
                              fontWeight: 700,
                              lineHeight: 1.25,
                            }}
                          >
                            {book.isLent ? 'Verliehen' : 'Verfügbar'}
                          </Box>
                        )}

                        {book.languages?.[0] && <LanguageCoverBadge languages={[book.languages[0]]} size="sm" />}
                      </Box>
                    );
                  })}
                </Box>

                <Box sx={getWoodLedgeSx(isDark)} />

                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${shelfCols}, minmax(0, 1fr))`,
                    gap: { xs: 1.25, sm: 1.75 },
                    px: { xs: 1.25, sm: 1.75 },
                    mt: 0.7,
                  }}
                >
                  {row.map((book) => (
                    <Box key={`cap-${book.id}`} sx={{ minWidth: 0, textAlign: 'center' }}>
                      <Typography
                        onClick={() => setActiveBook(book)}
                        noWrap
                        sx={{
                          fontSize: '0.73rem',
                          fontWeight: requestedIds.includes(book.id) ? 700 : 600,
                          color: requestedIds.includes(book.id) ? 'primary.main' : 'text.primary',
                          lineHeight: 1.25,
                          cursor: 'pointer',
                        }}
                      >
                        {book.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', fontSize: '0.67rem' }}>
                        {book.rating && data.showRatings ? `★ ${book.rating}/10` : (book.author || '')}
                      </Typography>
                    </Box>
                  ))}
                </Box>
              </Box>
            ))}
          </Box>
        )}
      </Box>

      {/* Book Detail Modal */}
      <Dialog open={Boolean(activeBook)} onClose={() => setActiveBook(null)} maxWidth="xs" fullWidth>
        {activeBook && (
          <DialogContent sx={{ p: { xs: 2.25, sm: 2.75 } }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1.5 }}>
              <Box sx={{ display: 'flex', gap: 1.75, minWidth: 0, flex: 1 }}>
                <BookCover
                  coverUrl={activeBook.coverUrl}
                  title={activeBook.name}
                  width={76}
                  height={114}
                  borderRadius="10px"
                  sx={{ flexShrink: 0 }}
                />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="h6" fontWeight={700} sx={{ fontFamily: (t) => t.typography.h5.fontFamily, fontSize: '1.08rem', lineHeight: 1.25 }}>
                    {activeBook.name}
                  </Typography>
                  {activeBook.author && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35 }}>
                      {activeBook.author}
                    </Typography>
                  )}

                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6, mt: 1 }}>
                    {showAvailability && (
                      <Box
                        sx={{
                          px: 0.9,
                          py: 0.2,
                          borderRadius: '8px',
                          bgcolor: activeBook.isLent
                            ? alpha(theme.palette.warning.main, isDark ? 0.2 : 0.14)
                            : alpha(theme.palette.success.main, isDark ? 0.2 : 0.14),
                          color: activeBook.isLent ? (isDark ? '#E2B164' : '#B57B20') : 'success.main',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                        }}
                      >
                        {activeBook.isLent ? 'Gerade verliehen' : 'Verfügbar'}
                      </Box>
                    )}
                    {activeBook.rating && data.showRatings && (
                      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, px: 0.85, py: 0.2, borderRadius: '8px', bgcolor: alpha(theme.palette.warning.main, 0.15), color: isDark ? '#E2B164' : '#B57B20', fontSize: '0.7rem', fontWeight: 700 }}>
                        <StarIcon sx={{ fontSize: 12 }} />
                        {activeBook.rating}/10
                      </Box>
                    )}
                    {activeBook.languages?.length > 0 && <LanguagePill languages={activeBook.languages} compact />}
                  </Box>
                </Box>
              </Box>
              <IconButton size="small" onClick={() => setActiveBook(null)} sx={{ color: 'text.secondary', mt: -0.5, mr: -0.5 }}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Box>

            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.65, mt: 1.75 }}>
              {activeBook.series && (
                <Box sx={{ px: 1, py: 0.25, borderRadius: '8px', bgcolor: 'background.surfaceVariant', fontSize: '0.72rem', color: 'text.secondary' }}>
                  {activeBook.series}{activeBook.seriesNumber ? ` · Bd. ${activeBook.seriesNumber}` : ''}
                </Box>
              )}
              {activeBook.universe && (
                <Box sx={{ px: 1, py: 0.25, borderRadius: '8px', bgcolor: alpha(theme.palette.secondary.main, 0.14), fontSize: '0.72rem', color: 'secondary.main', fontWeight: 600 }}>
                  {activeBook.universe}
                </Box>
              )}
              {activeBook.totalPages && (
                <Box sx={{ px: 1, py: 0.25, borderRadius: '8px', bgcolor: 'background.surfaceVariant', fontSize: '0.72rem', color: 'text.secondary' }}>
                  {activeBook.totalPages} Seiten
                </Box>
              )}
              {activeBook.physicalFormat && (
                <Box sx={{ px: 1, py: 0.25, borderRadius: '8px', bgcolor: 'background.surfaceVariant', fontSize: '0.72rem', color: 'text.secondary' }}>
                  {activeBook.physicalFormat}
                </Box>
              )}
              {(activeBook.categories || []).map((c) => (
                <Box key={c} sx={{ px: 1, py: 0.25, borderRadius: '8px', bgcolor: 'background.surfaceVariant', fontSize: '0.72rem', color: 'text.secondary' }}>
                  {c}
                </Box>
              ))}
            </Box>

            {data.showDescriptions !== false && (() => {
              const liveDesc = liveBlurbs[activeBook.id];
              const baseDesc = String(activeBook.description || '').trim();
              const resolvedBlurb = (liveDesc && liveDesc.length >= baseDesc.length)
                ? liveDesc
                : (baseDesc || liveDesc || '');
              const isFetching = loadingBlurbId === activeBook.id;

              if (!resolvedBlurb && !isFetching) return null;

              const needsClamp = resolvedBlurb.length > 300;
              const displayedBlurb = needsClamp && !blurbExpanded
                ? `${resolvedBlurb.slice(0, 300).trimEnd()}…`
                : resolvedBlurb;

              return (
                <Box
                  sx={{
                    mt: 1.75,
                    p: 1.5,
                    borderRadius: '12px',
                    bgcolor: 'background.surfaceVariant',
                    border: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 0.5 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                      <MenuBookIcon sx={{ fontSize: 13.5, color: 'primary.main' }} />
                      <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: '0.68rem' }}>
                        Klappentext
                      </Typography>
                    </Box>
                    {isFetching && <CircularProgress size={13} />}
                  </Box>
                  {resolvedBlurb ? (
                    <>
                      <Typography
                        variant="body2"
                        sx={{
                          fontSize: '0.84rem',
                          lineHeight: 1.55,
                          color: 'text.primary',
                          whiteSpace: 'pre-line',
                        }}
                      >
                        {displayedBlurb}
                      </Typography>
                      {needsClamp && (
                        <Button
                          size="small"
                          onClick={() => setBlurbExpanded((v) => !v)}
                          sx={{ mt: 0.5, px: 0, minHeight: 0, py: 0.25, fontSize: '0.76rem', fontWeight: 700 }}
                        >
                          {blurbExpanded ? 'Weniger anzeigen' : 'Mehr lesen'}
                        </Button>
                      )}
                    </>
                  ) : (
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.78rem' }}>
                      Klappentext wird geladen...
                    </Typography>
                  )}
                </Box>
              );
            })()}

            {data.showNotes && activeBook.notes && (
              <Box sx={{ mt: 1.75, p: 1.5, borderRadius: '12px', bgcolor: 'background.surfaceVariant' }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ display: 'block', mb: 0.4, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Notiz / Fazit
                </Typography>
                <Typography variant="body2" sx={{ fontSize: '0.84rem', lineHeight: 1.5 }}>
                  {activeBook.notes}
                </Typography>
              </Box>
            )}

            <Box sx={{ mt: 2.25, display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
              <Button
                fullWidth
                variant={requestedIds.includes(activeBook.id) ? 'outlined' : 'contained'}
                color={requestedIds.includes(activeBook.id) ? 'success' : 'primary'}
                startIcon={requestedIds.includes(activeBook.id) ? <CheckIcon /> : <BookmarkAddedIcon />}
                onClick={() => toggleRequested(activeBook.id)}
                sx={{ borderRadius: '10px', py: 1 }}
              >
                {requestedIds.includes(activeBook.id) ? 'Vorgemerkt (Antippen zum Entfernen)' : 'Zum Ausleihen vormerken'}
              </Button>
            </Box>
          </DialogContent>
        )}
      </Dialog>

      {/* Sticky Borrow Request Tray */}
      {requestedBooks.length > 0 && (
        <Box
          sx={{
            position: 'fixed',
            bottom: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            width: { xs: 'calc(100% - 28px)', sm: 540 },
            zIndex: 1300,
            bgcolor: isDark ? alpha('#211D1A', 0.96) : alpha('#FFFDF9', 0.97),
            backdropFilter: 'blur(14px)',
            border: '1px solid',
            borderColor: alpha(theme.palette.primary.main, 0.45),
            borderRadius: '16px',
            p: 1.5,
            boxShadow: isDark ? '0 10px 30px rgba(0,0,0,0.6)' : '0 10px 26px rgba(42,33,26,0.16)',
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
            <Typography variant="subtitle2" fontWeight={700}>
              {requestedBooks.length} {requestedBooks.length === 1 ? 'Buch' : 'Bücher'} vorgemerkt
            </Typography>
            <Button size="small" onClick={() => setRequestedIds([])} sx={{ minHeight: 0, py: 0.25, color: 'text.secondary' }}>
              Leeren
            </Button>
          </Box>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={copiedNotice ? <CheckIcon fontSize="small" /> : <ContentCopyIcon fontSize="small" />}
              onClick={handleCopyRequest}
              sx={{ flex: 1, borderRadius: '10px', borderColor: 'divider' }}
            >
              {copiedNotice ? 'Kopiert!' : 'Anfrage kopieren'}
            </Button>
            <Button
              size="small"
              variant="contained"
              startIcon={typeof navigator !== 'undefined' && navigator.share ? <ShareIcon fontSize="small" /> : <WhatsAppIcon fontSize="small" />}
              onClick={handleShareRequest}
              sx={{ flex: 1, borderRadius: '10px' }}
            >
              Senden / WhatsApp
            </Button>
          </Box>
        </Box>
      )}
    </Box>
  );
};

const SharedShelfView = ({ shareSearch = null, previewData = null, onClose = null }) => {
  const outerTheme = useTheme();
  const [colorMode, setColorMode] = useState(outerTheme?.palette?.mode || 'dark');
  const localTheme = useMemo(() => createAppTheme(colorMode), [colorMode]);

  return (
    <ThemeProvider theme={localTheme}>
      <SharedShelfInner
        shareSearch={shareSearch}
        previewData={previewData}
        onClose={onClose}
        colorMode={colorMode}
        onToggleColorMode={() => setColorMode((m) => (m === 'dark' ? 'light' : 'dark'))}
      />
    </ThemeProvider>
  );
};

export default SharedShelfView;
