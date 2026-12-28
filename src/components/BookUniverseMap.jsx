import { useMemo, useState } from 'react';
import { useTaskContext } from '../context/TaskContext';
import {
  Box, Card, Typography, Collapse, LinearProgress,
  IconButton, TextField, Button, Menu, MenuItem, Divider, InputAdornment,
  useMediaQuery
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import PublicIcon from '@mui/icons-material/Public';
import CollectionsBookmarkIcon from '@mui/icons-material/CollectionsBookmark';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CloseIcon from '@mui/icons-material/Close';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import MapIcon from '@mui/icons-material/Map';
import StarIcon from '@mui/icons-material/Star';
import TuneIcon from '@mui/icons-material/Tune';
import SearchIcon from '@mui/icons-material/Search';
import HandshakeIcon from '@mui/icons-material/Handshake';
import { ReactFlow, Handle, Position, Background, Controls } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import BookCover from './BookCover';
import BookInfoDialog from './BookInfoDialog';
import BookEditDialog from './BookEditDialog';
import BookLendingShareDialog from './BookLendingShareDialog';
import { LanguageCoverBadge, LanguagePill } from './LanguageBadge';
import {
  normalizeLanguages,
  getLanguageMeta,
  isBilingual,
  isBookFullyCompleted,
} from '../utils/bookLanguages';
import { normalizeCategories, normalizeTags } from '../utils/bookCategories';
import { buildVisualEditionsForGroup } from '../utils/bookStats';
import { chunkItems, getWoodLedgeSx, getShelfRecessSx } from '../utils/shelfStyles';

/**
 * Groups books in a series shelf so two separate editions of the exact same band
 * (same seriesNumber, distinct non-empty languages like DE + EN) automatically stack
 * into one unified dual-edition tile. Single books with multiple languages (['de', 'en'])
 * and per-language `languageEditions` also produce multi-cover stacked ShelfItems.
 */
const buildShelfItems = (bookList, allowEditionStacking = false) => {
  const makeItem = (groupBooks) => {
    const visualEditions = buildVisualEditionsForGroup(groupBooks);
    const combinedLangs = normalizeLanguages(groupBooks.flatMap((b) => normalizeLanguages(b)));
    const combinedCategories = normalizeCategories(groupBooks.flatMap((b) => normalizeCategories(b)));
    const combinedTags = normalizeTags(groupBooks.flatMap((b) => normalizeTags(b)));
    const primaryBook = visualEditions[0]?.book || groupBooks[0];
    const doneEditions = visualEditions.filter((e) => e.completed).length;
    const totalEditions = visualEditions.length;
    const fullyCompleted = totalEditions > 0
      ? doneEditions === totalEditions
      : groupBooks.every((b) => isBookFullyCompleted(b));
    const isPlannedItem = !fullyCompleted
      && visualEditions.length > 0
      && visualEditions.every((e) => e.completed || e.planned)
      && visualEditions.some((e) => e.planned);
    // Show the front edition's rating on the front cover (or fallback if single-book legacy)
    const frontRating = visualEditions[0]?.rating ?? (visualEditions.length === 1 ? (primaryBook.rating || null) : null);
    const num = primaryBook.seriesNumber ? parseInt(primaryBook.seriesNumber, 10) : null;
    const isLent = groupBooks.some((b) => typeof b.lentTo === 'string' && b.lentTo.trim());
    const ownedPhysical = groupBooks.some((b) => Boolean(b.ownedPhysical || (typeof b.lentTo === 'string' && b.lentTo.trim())));

    return {
      key: groupBooks.length > 1 ? `stack-${groupBooks.map((b) => b.id).join('-')}` : primaryBook.id,
      primaryBook,
      editions: groupBooks,
      visualEditions,
      languages: combinedLangs,
      categories: combinedCategories,
      tags: combinedTags,
      bilingual: isBilingual(combinedLangs) || visualEditions.length >= 2,
      completed: fullyCompleted,
      planned: isPlannedItem,
      doneEditions,
      totalEditions,
      partiallyCompleted: doneEditions > 0 && doneEditions < totalEditions,
      rating: frontRating,
      seriesNumber: num,
      isLent,
      ownedPhysical,
    };
  };

  if (!allowEditionStacking) {
    return bookList.map((book) => makeItem([book]));
  }

  const items = [];
  const usedIds = new Set();

  for (let i = 0; i < bookList.length; i++) {
    const book = bookList[i];
    if (usedIds.has(book.id)) continue;

    const bookLangs = normalizeLanguages(book);
    const num = book.seriesNumber ? parseInt(book.seriesNumber, 10) : null;

    if (num && bookLangs.length > 0) {
      const group = [book];
      const groupLangSet = new Set(bookLangs);
      usedIds.add(book.id);

      for (let j = i + 1; j < bookList.length; j++) {
        const candidate = bookList[j];
        if (usedIds.has(candidate.id)) continue;
        const candNum = candidate.seriesNumber ? parseInt(candidate.seriesNumber, 10) : null;
        const candLangs = normalizeLanguages(candidate);
        if (
          candNum === num &&
          candLangs.length > 0 &&
          candLangs.every((l) => !groupLangSet.has(l))
        ) {
          group.push(candidate);
          candLangs.forEach((l) => groupLangSet.add(l));
          usedIds.add(candidate.id);
        }
      }

      items.push(makeItem(group));
    } else {
      usedIds.add(book.id);
      items.push(makeItem([book]));
    }
  }

  return items;
};

// --- 2D ReactFlow Custom Nodes (optional 2D-Map mode) ---
const UniverseNode = ({ data }) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  return (
    <Box
      sx={{
        px: 2.5,
        py: 1.75,
        minWidth: 210,
        borderRadius: '20px',
        border: '1.5px solid',
        borderColor: 'primary.main',
        bgcolor: isDark ? '#1E2532' : '#E8F0FE',
        boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.4)' : '0 4px 16px rgba(26,115,232,0.12)',
        textAlign: 'center',
      }}
    >
      <Typography variant="subtitle1" sx={{ color: 'primary.main', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
        <PublicIcon fontSize="small" /> {data.label}
      </Typography>
      <Handle type="source" position={Position.Right} style={{ background: theme.palette.primary.main, border: 'none', width: 9, height: 9 }} />
    </Box>
  );
};

const SeriesNode = ({ data }) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  return (
    <Box
      sx={{
        px: 2.25,
        py: 1.5,
        minWidth: 200,
        borderRadius: '18px',
        border: '1.5px solid',
        borderColor: alpha(theme.palette.secondary.main, 0.6),
        bgcolor: 'background.paper',
        boxShadow: isDark ? '0 6px 20px rgba(0,0,0,0.35)' : '0 2px 12px rgba(0,0,0,0.06)',
        textAlign: 'center',
      }}
    >
      <Handle type="target" position={Position.Left} style={{ background: theme.palette.secondary.main, border: 'none', width: 8, height: 8 }} />
      <Typography variant="subtitle2" sx={{ color: 'secondary.main', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.75 }}>
        <CollectionsBookmarkIcon sx={{ fontSize: 16 }} /> {data.label}
      </Typography>
      <Handle type="source" position={Position.Right} style={{ background: theme.palette.secondary.main, border: 'none', width: 8, height: 8 }} />
    </Box>
  );
};

const BookNode = ({ data }) => {
  const { item } = data;
  const book = item.primaryBook;
  const frontEd = item.visualEditions[0] || { coverUrl: book.coverUrl, meta: null };
  const backEd = item.visualEditions.length > 1 ? item.visualEditions[1] : null;
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  return (
    <Box
      sx={{
        position: 'relative',
        cursor: 'pointer',
      }}
    >
      {/* Prominent offset back card for bilingual / dual-edition books */}
      {item.bilingual && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            transform: 'translate(9px, -8px)',
            borderRadius: '16px',
            background: isDark
              ? 'linear-gradient(135deg, rgba(226, 177, 100, 0.26) 0%, rgba(217, 130, 91, 0.32) 100%)'
              : 'linear-gradient(135deg, rgba(181, 123, 32, 0.24) 0%, rgba(196, 99, 59, 0.24) 100%)',
            border: '1.5px solid',
            borderColor: alpha(theme.palette.primary.main, isDark ? 0.5 : 0.38),
            boxShadow: isDark ? '0 6px 18px rgba(0,0,0,0.45)' : '0 3px 10px rgba(38,31,26,0.1)',
            zIndex: 0,
            pointerEvents: 'none',
          }}
        />
      )}
      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          p: 1.25,
          width: 262,
          borderRadius: '16px',
          bgcolor: 'background.paper',
          border: '1.5px solid',
          borderColor: item.bilingual
            ? alpha(theme.palette.primary.main, isDark ? 0.55 : 0.42)
            : (item.completed ? alpha(theme.palette.success.main, 0.4) : 'divider'),
          boxShadow: isDark ? '0 6px 20px rgba(0,0,0,0.5)' : '0 3px 12px rgba(0,0,0,0.08)',
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
        }}
      >
        <Handle type="target" position={Position.Left} style={{ background: item.completed ? theme.palette.success.main : theme.palette.primary.main, border: 'none', width: 8, height: 8 }} />
        <Box sx={{ position: 'relative', flexShrink: 0, width: backEd ? 52 : 38, height: 58 }}>
          {backEd && (
            <Box
              sx={{
                position: 'absolute',
                top: -2,
                left: 14,
                transform: 'rotate(5deg)',
                transformOrigin: 'bottom left',
                zIndex: 0,
                pointerEvents: 'none',
              }}
            >
              <BookCover
                coverUrl={backEd.coverUrl}
                title={book.name}
                width={36}
                height={52}
                borderRadius="7px"
                sx={{
                  borderWidth: '1.5px',
                  borderColor: isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.18)',
                }}
              />
            </Box>
          )}
          <Box sx={{ position: 'relative', zIndex: 1, mt: backEd ? 0.5 : 0.25 }}>
            <BookCover
              coverUrl={frontEd.coverUrl}
              title={book.name}
              width={36}
              height={54}
              borderRadius="7px"
              sx={backEd ? { boxShadow: '4px 4px 12px rgba(0,0,0,0.55)' } : {}}
            />
          </Box>
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.45 }}>
          <Typography variant="subtitle2" fontWeight={700} sx={{ lineHeight: 1.2, color: item.completed ? 'text.secondary' : 'text.primary' }}>
            {book.name}
          </Typography>
          {item.languages.length > 0 && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
              <LanguagePill languages={item.languages} compact />
              {item.partiallyCompleted && (
                <Typography variant="caption" sx={{ fontSize: '0.62rem', fontWeight: 700, color: 'warning.main' }}>
                  {item.doneEditions}/{item.totalEditions} ✓
                </Typography>
              )}
            </Box>
          )}
        </Box>
        {item.completed && <CheckCircleIcon sx={{ fontSize: 16, color: 'success.main', flexShrink: 0 }} />}
      </Box>
    </Box>
  );
};

const nodeTypes = {
  universeNode: UniverseNode,
  seriesNode: SeriesNode,
  bookNode: BookNode,
};

// --- Cover-First Shelf Tile (dramatic, unmistakable stacked dual covers for bilingual books) ---
const CoverShelfTile = ({ item, onSelect, isDark, compactGrid = false, flushOnShelf = false }) => {
  const book = item.primaryBook;
  const frontEd = item.visualEditions[0] || { coverUrl: book.coverUrl, completed: item.completed, meta: null };
  const backEd = item.visualEditions.length > 1 ? item.visualEditions[1] : null;
  const isStacked = !!backEd;

  if (compactGrid) {
    return (
      <Box
        onClick={() => onSelect(item)}
        sx={{
          position: 'relative',
          width: '100%',
          aspectRatio: '2 / 3',
          borderRadius: '6px 6px 2px 2px',
          overflow: 'hidden',
          cursor: 'pointer',
          userSelect: 'none',
          boxShadow: isStacked
            ? (isDark ? '3px 0 0 rgba(217,130,91,0.45), 0 4px 12px rgba(0,0,0,0.48)' : '3px 0 0 rgba(196,99,59,0.35), 0 4px 10px rgba(42,33,26,0.2)')
            : (isDark ? '0 4px 12px rgba(0,0,0,0.48)' : '0 4px 10px rgba(42,33,26,0.2)'),
          opacity: item.planned ? 0.85 : (item.completed ? 0.92 : 1),
          transition: 'transform 0.16s ease',
          '&:hover': { transform: 'translateY(-3px)' },
        }}
      >
        <BookCover
          coverUrl={frontEd.coverUrl}
          title={book.name}
          width="100%"
          height="100%"
          borderRadius="6px 6px 2px 2px"
          showTitleFallback
          sx={{ height: '100%', border: 'none', boxShadow: 'none' }}
        />

        {item.seriesNumber && (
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
            #{item.seriesNumber}
          </Box>
        )}

        {item.completed ? (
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
        ) : item.partiallyCompleted ? (
          <Box
            sx={{
              position: 'absolute',
              top: 5,
              right: 5,
              px: 0.55,
              py: 0.1,
              borderRadius: '5px',
              bgcolor: 'rgba(20, 16, 13, 0.88)',
              color: '#D9825B',
              fontSize: '0.64rem',
              fontWeight: 700,
              lineHeight: 1.25,
            }}
          >
            {item.doneEditions}/{item.totalEditions} ✓
          </Box>
        ) : item.planned ? (
          <Box
            sx={{
              position: 'absolute',
              top: 5,
              right: 5,
              px: 0.55,
              py: 0.1,
              borderRadius: '5px',
              bgcolor: 'rgba(20, 16, 13, 0.86)',
              color: '#E2B164',
              fontSize: '0.64rem',
              fontWeight: 700,
              lineHeight: 1.25,
            }}
          >
            SUB
          </Box>
        ) : null}

        <LanguageCoverBadge languages={item.languages} size="sm" />

        {item.isLent && (
          <Box
            sx={{
              position: 'absolute',
              bottom: item.languages.length > 0 ? 22 : 5,
              left: 5,
              px: 0.55,
              py: 0.1,
              borderRadius: '5px',
              bgcolor: 'rgba(20, 16, 13, 0.9)',
              border: '1px solid rgba(226, 177, 100, 0.55)',
              color: '#E2B164',
              fontSize: '0.58rem',
              fontWeight: 700,
              lineHeight: 1.25,
            }}
          >
            Verliehen
          </Box>
        )}

        {item.rating && (
          <Box
            sx={{
              position: 'absolute',
              bottom: 5,
              right: 5,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.2,
              px: 0.5,
              py: 0.08,
              borderRadius: '5px',
              bgcolor: 'rgba(20, 16, 13, 0.88)',
              color: '#E2B164',
              fontSize: '0.64rem',
              fontWeight: 700,
              lineHeight: 1.25,
            }}
          >
            <StarIcon sx={{ fontSize: 10 }} />
            {item.rating}
          </Box>
        )}
      </Box>
    );
  }

  return (
    <Box
      onClick={() => onSelect(item)}
      sx={{
        width: isStacked ? 122 : 96,
        flexShrink: 0,
        cursor: 'pointer',
        userSelect: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: flushOnShelf ? 0 : 0.85,
        transition: 'transform 0.16s ease',
        '&:hover': { transform: 'translateY(-4px)' },
        '&:active': { transform: 'scale(0.97)' },
      }}
    >
      {/* Fixed-height 154px cover stage so single and stacked tiles share the exact same shelf baseline */}
      <Box sx={{ position: 'relative', width: isStacked ? 122 : 96, height: flushOnShelf ? 142 : 154 }}>
        {/* Back Book Cover (clearly staggered 24px right & 12px higher with gentle fan tilt) */}
        {isStacked && (
          <Box
            sx={{
              position: 'absolute',
              top: 2,
              left: 24,
              width: 90,
              height: 136,
              borderRadius: '12px',
              transform: 'rotate(4deg)',
              transformOrigin: 'bottom left',
              pointerEvents: 'none',
              zIndex: 1,
            }}
          >
            {backEd.coverUrl ? (
              <BookCover
                coverUrl={backEd.coverUrl}
                title={book.name}
                width={90}
                height={136}
                borderRadius="12px"
                sx={{
                  border: '1.5px solid',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(31, 31, 31, 0.2)',
                  boxShadow: isDark ? '0 6px 18px rgba(0,0,0,0.6)' : '0 4px 12px rgba(0,0,0,0.18)',
                  filter: backEd.completed && !frontEd.completed ? 'brightness(0.86)' : 'brightness(0.95)',
                }}
              />
            ) : (
              <Box
                sx={{
                  width: 90,
                  height: 136,
                  borderRadius: '12px',
                  background: isDark
                    ? 'linear-gradient(155deg, rgba(226, 177, 100, 0.28) 0%, rgba(217, 130, 91, 0.34) 100%)'
                    : 'linear-gradient(155deg, rgba(181, 123, 32, 0.24) 0%, rgba(196, 99, 59, 0.24) 100%)',
                  border: '1.5px solid',
                  borderColor: (t) => alpha(t.palette.primary.main, isDark ? 0.5 : 0.38),
                  boxShadow: isDark ? '0 6px 18px rgba(0,0,0,0.55)' : '0 4px 12px rgba(38,31,26,0.14)',
                }}
              />
            )}

            {/* Peeking corner badge on the back book showing its language flag (and check if done) */}
            {backEd.meta && (
              <Box
                sx={{
                  position: 'absolute',
                  top: 5,
                  right: 5,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.2,
                  px: 0.55,
                  py: 0.1,
                  borderRadius: '6px',
                  bgcolor: 'rgba(23, 20, 18, 0.88)',
                  backdropFilter: 'blur(6px)',
                  color: '#F3ECE4',
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  lineHeight: 1.25,
                  border: '1px solid',
                  borderColor: backEd.completed ? 'rgba(127, 169, 139, 0.7)' : 'rgba(244,234,221,0.2)',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.45)',
                }}
              >
                <span>{backEd.meta.flag}</span>
                {backEd.completed && <CheckCircleIcon sx={{ fontSize: 10, color: 'success.main' }} />}
              </Box>
            )}
          </Box>
        )}

        {/* Front Book Cover (casts crisp depth shadow onto back cover so layering pops!) */}
        <Box
          sx={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            zIndex: 2,
            width: isStacked ? 92 : 96,
            height: isStacked ? 138 : 142,
          }}
        >
          <BookCover
            coverUrl={frontEd.coverUrl}
            title={book.name}
            width={isStacked ? 92 : 96}
            height={isStacked ? 138 : 142}
            borderRadius="12px"
            sx={{
              opacity: item.planned ? 0.72 : (item.completed ? 0.85 : 1),
              ...(isStacked ? {
                border: '1.5px solid',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.85)',
                boxShadow: isDark
                  ? '8px 6px 20px rgba(0, 0, 0, 0.78), 0 2px 8px rgba(0, 0, 0, 0.5)'
                  : '8px 6px 18px rgba(0, 0, 0, 0.28), 0 2px 6px rgba(0, 0, 0, 0.14)',
              } : {}),
            }}
          />

          {/* Subtle Band badge in top-left corner */}
          {item.seriesNumber && (
            <Box
              sx={{
                position: 'absolute',
                top: 6,
                left: 6,
                px: 0.75,
                py: 0.15,
                borderRadius: '6px',
                bgcolor: isDark ? 'rgba(23, 20, 18, 0.86)' : 'rgba(255, 253, 249, 0.94)',
                backdropFilter: 'blur(6px)',
                color: 'text.primary',
                fontSize: '0.64rem',
                fontWeight: 700,
                lineHeight: 1.3,
                boxShadow: '0 2px 6px rgba(0,0,0,0.22)',
              }}
            >
              #{item.seriesNumber}
            </Box>
          )}

          {/* Completion / SUB status in top-right */}
          {item.completed ? (
            <Box
              sx={{
                position: 'absolute',
                top: 6,
                right: 6,
                width: 20,
                height: 20,
                borderRadius: '50%',
                bgcolor: isDark ? '#171412' : '#FFFDF9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 6px rgba(0,0,0,0.28)',
              }}
            >
              <CheckCircleIcon sx={{ fontSize: 18, color: 'success.main' }} />
            </Box>
          ) : item.partiallyCompleted ? (
            <Box
              sx={{
                position: 'absolute',
                top: 6,
                right: 6,
                px: 0.65,
                py: 0.12,
                borderRadius: '6px',
                bgcolor: 'rgba(23, 20, 18, 0.88)',
                backdropFilter: 'blur(6px)',
                color: 'primary.main',
                border: '1px solid',
                borderColor: (t) => alpha(t.palette.primary.main, 0.5),
                fontSize: '0.6rem',
                fontWeight: 700,
                lineHeight: 1.25,
                fontVariantNumeric: 'tabular-nums',
                boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
              }}
            >
              {item.doneEditions}/{item.totalEditions} ✓
            </Box>
          ) : item.planned ? (
            <Box
              sx={{
                position: 'absolute',
                top: 6,
                right: 6,
                px: 0.65,
                py: 0.12,
                borderRadius: '6px',
                bgcolor: 'rgba(23, 20, 18, 0.86)',
                backdropFilter: 'blur(6px)',
                color: '#E2B164',
                border: '1px solid rgba(226, 177, 100, 0.5)',
                fontSize: '0.58rem',
                fontWeight: 700,
                letterSpacing: '0.03em',
                lineHeight: 1.25,
                boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
              }}
            >
              SUB
            </Box>
          ) : null}

          {/* Language badge in bottom-left corner */}
          <LanguageCoverBadge languages={item.languages} />

          {item.isLent && (
            <Box
              sx={{
                position: 'absolute',
                bottom: item.languages.length > 0 ? 28 : 6,
                left: 6,
                px: 0.6,
                py: 0.1,
                borderRadius: '6px',
                bgcolor: 'rgba(20, 16, 13, 0.9)',
                border: '1px solid rgba(226, 177, 100, 0.55)',
                color: '#E2B164',
                fontSize: '0.58rem',
                fontWeight: 700,
                lineHeight: 1.25,
                boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
              }}
            >
              Verliehen
            </Box>
          )}

          {/* Subtle gold rating badge in bottom-right corner */}
          {item.rating && (
            <Box
              sx={{
                position: 'absolute',
                bottom: 6,
                right: 6,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.25,
                px: 0.65,
                py: 0.15,
                borderRadius: '6px',
                bgcolor: 'rgba(23, 20, 18, 0.88)',
                backdropFilter: 'blur(6px)',
                color: '#E2B164',
                fontSize: '0.64rem',
                fontWeight: 700,
                lineHeight: 1.3,
                fontVariantNumeric: 'tabular-nums',
                boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
              }}
            >
              <StarIcon sx={{ fontSize: 11 }} />
              {item.rating}
            </Box>
          )}
        </Box>
      </Box>

      {!flushOnShelf && (
        <Typography
          variant="caption"
          fontWeight={600}
          sx={{
            fontSize: '0.76rem',
            lineHeight: 1.25,
            width: isStacked ? 104 : 96,
            color: item.completed ? 'text.secondary' : 'text.primary',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            px: 0.25,
          }}
        >
          {book.name}
        </Typography>
      )}
    </Box>
  );
};

const BookUniverseMap = ({ onStartReading }) => {
  const { books, designStyle } = useTaskContext();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const isMdUp = useMediaQuery(theme.breakpoints.up('md'));
  const isSmUp = useMediaQuery(theme.breakpoints.up('sm'));
  const shelfCols = isMdUp ? 5 : (isSmUp ? 4 : 3);
  const currentDesign = designStyle || 'katalog';

  const [viewMode, setViewMode] = useState('explorer'); // 'explorer' | '2d'
  const [selectedFilter, setSelectedFilter] = useState('all'); // 'all' | 'uni:<name>' | 'series' | 'standalone'
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState('all'); // 'all' | 'bilingual' | 'de' | 'en' | ...
  const [categoryFilter, setCategoryFilter] = useState('all'); // 'all' | '<categoryName>'
  const [tagFilter, setTagFilter] = useState('all'); // 'all' | '<tagName>'
  const [ownershipFilter, setOwnershipFilter] = useState('all'); // 'all' | 'physical' | 'lent'
  const [categoryMenuAnchor, setCategoryMenuAnchor] = useState(null);
  const [collapsedNodes, setCollapsedNodes] = useState({});
  const [infoBookIds, setInfoBookIds] = useState([]);
  const [editModalState, setEditModalState] = useState({ open: false, book: null, focusLangCode: null });
  const [lendingDialogState, setLendingDialogState] = useState({ open: false, initialTab: 0, preselectedBookIds: null });

  const openItemModal = (item) => {
    setInfoBookIds(item ? item.editions.map((b) => b.id) : []);
  };

  const toggleNode = (key) => {
    setCollapsedNodes(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // Detect which languages, categories & tags are actually in use across all books
  const availableLanguages = useMemo(() => {
    const langSet = new Set();
    books.forEach((b) => normalizeLanguages(b).forEach((c) => langSet.add(c)));
    return normalizeLanguages(Array.from(langSet));
  }, [books]);

  const availableCategories = useMemo(() => {
    const catSet = new Set();
    books.forEach((b) => normalizeCategories(b).forEach((c) => catSet.add(c)));
    return Array.from(catSet).sort((a, b) => a.localeCompare(b));
  }, [books]);

  const availableTags = useMemo(() => {
    const tagSet = new Set();
    books.forEach((b) => normalizeTags(b).forEach((t) => tagSet.add(t)));
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b));
  }, [books]);

  const hierarchy = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const data = {
      universes: {},
      standaloneSeries: {},
      standaloneBooks: []
    };

    const sortedBooks = [...books].sort((a, b) => {
      const numA = parseInt(a.seriesNumber, 10);
      const numB = parseInt(b.seriesNumber, 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return (a.name || '').localeCompare(b.name || '');
    });

    sortedBooks.forEach(book => {
      const uni = book.universe ? book.universe.trim() : null;
      const ser = book.series ? book.series.trim() : null;

      if (uni) {
        if (!data.universes[uni]) {
          data.universes[uni] = { series: {}, standaloneBooks: [] };
        }
        if (ser) {
          if (!data.universes[uni].series[ser]) data.universes[uni].series[ser] = [];
          data.universes[uni].series[ser].push(book);
        } else {
          data.universes[uni].standaloneBooks.push(book);
        }
      } else if (ser) {
        if (!data.standaloneSeries[ser]) data.standaloneSeries[ser] = [];
        data.standaloneSeries[ser].push(book);
      } else {
        data.standaloneBooks.push(book);
      }
    });

    // Apply searchQuery, languageFilter, categoryFilter, tagFilter, and ownershipFilter cleanly
    const matchesFilters = (item) => {
      if (ownershipFilter === 'physical' && !item.ownedPhysical) return false;
      if (ownershipFilter === 'lent' && !item.isLent) return false;
      if (languageFilter === 'bilingual' && !item.bilingual) return false;
      if (languageFilter !== 'all' && languageFilter !== 'bilingual' && !item.languages.includes(languageFilter)) return false;
      if (categoryFilter !== 'all' && !item.categories.includes(categoryFilter)) return false;
      if (tagFilter !== 'all' && !item.tags.includes(tagFilter)) return false;
      if (q) {
        const b = item.primaryBook;
        const haystack = [
          b.name,
          b.author,
          b.series,
          b.universe,
          ...item.editions.map((ed) => ed.lentTo).filter(Boolean),
          ...item.categories,
          ...item.tags,
        ].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    };

    const filtered = {
      universes: {},
      standaloneSeries: {},
      standaloneBooks: buildShelfItems(data.standaloneBooks, false).filter(matchesFilters),
    };

    Object.entries(data.universes).forEach(([uniName, uniData]) => {
      const seriesMap = {};
      Object.entries(uniData.series).forEach(([serName, list]) => {
        const items = buildShelfItems(list, true).filter(matchesFilters);
        if (items.length > 0) seriesMap[serName] = items;
      });
      const soloItems = buildShelfItems(uniData.standaloneBooks, false).filter(matchesFilters);
      if (Object.keys(seriesMap).length > 0 || soloItems.length > 0) {
        filtered.universes[uniName] = { series: seriesMap, standaloneBooks: soloItems };
      }
    });

    Object.entries(data.standaloneSeries).forEach(([serName, list]) => {
      const items = buildShelfItems(list, true).filter(matchesFilters);
      if (items.length > 0) filtered.standaloneSeries[serName] = items;
    });

    return filtered;
  }, [books, languageFilter, categoryFilter, tagFilter, ownershipFilter, searchQuery]);

  const universeNames = useMemo(() => Object.keys(hierarchy.universes).sort((a, b) => a.localeCompare(b)), [hierarchy]);
  const standaloneSeriesNames = useMemo(() => Object.keys(hierarchy.standaloneSeries).sort((a, b) => a.localeCompare(b)), [hierarchy]);

  // 2D ReactFlow layout (only computed when 2D-Map is active)
  const { nodes, edges } = useMemo(() => {
    if (viewMode !== '2d') return { nodes: [], edges: [] };
    const newNodes = [];
    const newEdges = [];
    let currentY = 0;

    const X_UNI = 40;
    const X_SER = 380;
    const X_BOK = 720;
    const Y_SPACING = 115;

    const edgeColorSubtle = isDark ? 'rgba(244,234,221,0.22)' : 'rgba(42,33,26,0.22)';
    const edgeColorPrimary = alpha(theme.palette.primary.main, 0.75);

    universeNames.forEach(uniName => {
      const uniData = hierarchy.universes[uniName];
      const startY = currentY;
      const uniId = `uni-${uniName}`;

      Object.entries(uniData.series).sort((a, b) => a[0].localeCompare(b[0])).forEach(([serName, serItems]) => {
        const serId = `ser-${uniName}-${serName}`;
        const serStartY = currentY;
        serItems.forEach(item => {
          const nodeId = `book-${item.key}`;
          newNodes.push({ id: nodeId, type: 'bookNode', position: { x: X_BOK, y: currentY }, data: { item } });
          newEdges.push({ id: `e-${serId}-${nodeId}`, source: serId, target: nodeId, style: { stroke: edgeColorSubtle, strokeWidth: 1.75 } });
          currentY += Y_SPACING;
        });
        const serMidY = serStartY + ((currentY - Y_SPACING - serStartY) / 2);
        newNodes.push({ id: serId, type: 'seriesNode', position: { x: X_SER, y: Math.max(serStartY, serMidY) }, data: { label: serName } });
        newEdges.push({ id: `e-${uniId}-${serId}`, source: uniId, target: serId, animated: true, style: { stroke: edgeColorPrimary, strokeWidth: 2 } });
        currentY += 45;
      });

      uniData.standaloneBooks.forEach(item => {
        const nodeId = `book-${item.key}`;
        newNodes.push({ id: nodeId, type: 'bookNode', position: { x: X_SER, y: currentY }, data: { item } });
        newEdges.push({ id: `e-${uniId}-${nodeId}`, source: uniId, target: nodeId, style: { stroke: edgeColorSubtle, strokeWidth: 1.75 } });
        currentY += Y_SPACING;
      });

      const uniMidY = startY + ((currentY - 45 - startY) / 2);
      newNodes.push({ id: uniId, type: 'universeNode', position: { x: X_UNI, y: Math.max(startY, uniMidY) }, data: { label: uniName } });
      currentY += 90;
    });

    standaloneSeriesNames.forEach(serName => {
      const serItems = hierarchy.standaloneSeries[serName];
      const serId = `st-ser-${serName}`;
      const serStartY = currentY;
      serItems.forEach(item => {
        const nodeId = `book-${item.key}`;
        newNodes.push({ id: nodeId, type: 'bookNode', position: { x: X_BOK, y: currentY }, data: { item } });
        newEdges.push({ id: `e-${serId}-${nodeId}`, source: serId, target: nodeId, style: { stroke: edgeColorSubtle, strokeWidth: 1.75 } });
        currentY += Y_SPACING;
      });
      const serMidY = serStartY + ((currentY - Y_SPACING - serStartY) / 2);
      newNodes.push({ id: serId, type: 'seriesNode', position: { x: X_SER, y: Math.max(serStartY, serMidY) }, data: { label: serName } });
      currentY += 90;
    });

    hierarchy.standaloneBooks.forEach(item => {
      const nodeId = `book-${item.key}`;
      newNodes.push({ id: nodeId, type: 'bookNode', position: { x: X_BOK, y: currentY }, data: { item } });
      currentY += Y_SPACING;
    });

    return { nodes: newNodes, edges: newEdges };
  }, [viewMode, hierarchy, universeNames, standaloneSeriesNames, isDark, theme.palette.primary.main]);

  const renderWoodItemShelf = (items, keyPrefix) => {
    if (!items || items.length === 0) return null;

    if (currentDesign === 'buchhandlung') {
      return (
        <Box sx={{ overflowX: 'auto', pb: 0.5, scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
          <Box sx={{ display: 'inline-flex', flexDirection: 'column', minWidth: '100%' }}>
            <Box
              sx={{
                ...getShelfRecessSx(isDark),
                display: 'flex',
                gap: 1.5,
                px: 1.5,
                pt: 1.5,
                pb: 0,
                alignItems: 'flex-end',
              }}
            >
              {items.map((item) => (
                <CoverShelfTile key={item.key} item={item} onSelect={openItemModal} isDark={isDark} flushOnShelf />
              ))}
            </Box>
            <Box sx={getWoodLedgeSx(isDark)} />
            <Box sx={{ display: 'flex', gap: 1.5, px: 1.5, mt: 0.65 }}>
              {items.map((item) => {
                const isStacked = item.visualEditions.length > 1;
                return (
                  <Typography
                    key={`cap-${keyPrefix}-${item.key}`}
                    onClick={() => openItemModal(item)}
                    variant="caption"
                    fontWeight={600}
                    sx={{
                      width: isStacked ? 122 : 96,
                      flexShrink: 0,
                      fontSize: '0.74rem',
                      lineHeight: 1.25,
                      color: item.completed ? 'text.secondary' : 'text.primary',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      cursor: 'pointer',
                    }}
                  >
                    {item.primaryBook.name}
                  </Typography>
                );
              })}
            </Box>
          </Box>
        </Box>
      );
    }

    // Default: katalog (3/4/5-col front-cover wooden shelves)
    const rows = chunkItems(items, shelfCols);
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
        {rows.map((row, rowIdx) => (
          <Box key={`${keyPrefix}-row-${rowIdx}-${row[0]?.key || rowIdx}`}>
            <Box
              sx={{
                ...getShelfRecessSx(isDark),
                display: 'grid',
                gridTemplateColumns: `repeat(${shelfCols}, minmax(0, 1fr))`,
                gap: { xs: 1.25, sm: 1.75 },
                px: { xs: 1.25, sm: 1.5 },
                pt: 1.5,
                pb: 0,
                alignItems: 'end',
              }}
            >
              {row.map((item) => (
                <CoverShelfTile key={item.key} item={item} onSelect={openItemModal} isDark={isDark} compactGrid />
              ))}
            </Box>
            <Box sx={getWoodLedgeSx(isDark)} />
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: `repeat(${shelfCols}, minmax(0, 1fr))`,
                gap: { xs: 1.25, sm: 1.75 },
                px: { xs: 1.25, sm: 1.5 },
                mt: 0.65,
              }}
            >
              {row.map((item) => (
                <Typography
                  key={`kcap-${keyPrefix}-${item.key}`}
                  onClick={() => openItemModal(item)}
                  noWrap
                  sx={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    lineHeight: 1.25,
                    textAlign: 'center',
                    color: item.completed ? 'text.secondary' : 'text.primary',
                    cursor: 'pointer',
                  }}
                >
                  {item.primaryBook.name}
                </Typography>
              ))}
            </Box>
          </Box>
        ))}
      </Box>
    );
  };

  const renderSeriesShelf = (serName, serItems, key) => {
    const doneCount = serItems.filter(it => it.completed).length;
    const seriesPct = serItems.length ? Math.round((doneCount / serItems.length) * 100) : 0;
    return (
      <Box key={key} sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
            <CollectionsBookmarkIcon sx={{ fontSize: 16, color: 'secondary.main', flexShrink: 0 }} />
            <Typography variant="subtitle2" fontWeight={700} sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {serName}
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
            {doneCount}/{serItems.length}
          </Typography>
        </Box>

        {currentDesign === 'buchhandlung' && (
          <LinearProgress variant="determinate" value={seriesPct} sx={{ height: 3, borderRadius: 9999 }} />
        )}

        {currentDesign === 'classic' ? (
          <Box sx={{ display: 'flex', gap: 1.5, overflowX: 'auto', pb: 0.5, pt: 0.25 }}>
            {serItems.map(item => (
              <CoverShelfTile key={item.key} item={item} onSelect={openItemModal} isDark={isDark} />
            ))}
          </Box>
        ) : (
          renderWoodItemShelf(serItems, key)
        )}
      </Box>
    );
  };

  if (books.length === 0) {
    return (
      <Card sx={{ p: 4, textAlign: 'center', borderRadius: '18px' }}>
        <Typography variant="h5" fontWeight={600} gutterBottom>
          Noch keine Bücher vorhanden
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Füge zuerst Bücher unter „Bücher“ hinzu, um deine Universen & Reihen zu sehen.
        </Typography>
      </Card>
    );
  }

  const hasFilteredResults =
    universeNames.length > 0 ||
    standaloneSeriesNames.length > 0 ||
    hierarchy.standaloneBooks.length > 0;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Slim Top Controls: Filter Pills + Compact View Switch */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.25 }}>
        <Box
          sx={{
            display: 'flex',
            gap: 0.75,
            overflowX: 'auto',
            flex: 1,
            py: 0.25,
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {viewMode === 'explorer' && [
            { id: 'all', label: 'Alle' },
            ...universeNames.map(u => ({ id: `uni:${u}`, label: u })),
            ...(standaloneSeriesNames.length > 0 ? [{ id: 'series', label: 'Reihen' }] : []),
            ...(hierarchy.standaloneBooks.length > 0 ? [{ id: 'standalone', label: 'Einzeln' }] : []),
          ].map(pill => {
            const active = selectedFilter === pill.id;
            return (
              <Box
                key={pill.id}
                onClick={() => setSelectedFilter(pill.id)}
                sx={{
                  px: 1.35,
                  py: 0.5,
                  borderRadius: '10px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  flexShrink: 0,
                  fontSize: '0.78rem',
                  fontWeight: active ? 700 : 500,
                  bgcolor: active
                    ? alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12)
                    : 'background.paper',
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

        {/* Compact Right Controls: Search + Filter + Verleihen & Teilen + Shelf/2D Switch */}
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
          <IconButton
            size="small"
            title="Regal durchsuchen"
            onClick={() => {
              if (searchOpen) {
                setSearchOpen(false);
                setSearchQuery('');
              } else {
                setSearchOpen(true);
              }
            }}
            sx={{
              width: 34,
              height: 34,
              borderRadius: '10px',
              bgcolor: (searchOpen || searchQuery.trim())
                ? alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12)
                : 'background.paper',
              border: '1px solid',
              borderColor: (searchOpen || searchQuery.trim()) ? 'primary.main' : 'divider',
              color: (searchOpen || searchQuery.trim()) ? 'primary.main' : 'text.secondary',
            }}
          >
            <SearchIcon sx={{ fontSize: 16 }} />
          </IconButton>

          <IconButton
            size="small"
            title={
              ownershipFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all'
                ? `Filter: ${[
                    ownershipFilter === 'physical' ? 'Physisch' : ownershipFilter === 'lent' ? 'Verliehen' : null,
                    categoryFilter !== 'all' ? categoryFilter : null,
                    tagFilter !== 'all' ? `#${tagFilter}` : null,
                  ].filter(Boolean).join(' · ')}`
                : 'Nach Besitz, Kategorie oder Tag filtern'
            }
            onClick={(e) => setCategoryMenuAnchor(e.currentTarget)}
            sx={{
              position: 'relative',
              width: 34,
              height: 34,
              borderRadius: '10px',
              bgcolor: (ownershipFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all')
                ? alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12)
                : 'background.paper',
              border: '1px solid',
              borderColor: (ownershipFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all') ? 'primary.main' : 'divider',
              color: (ownershipFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all') ? 'primary.main' : 'text.secondary',
            }}
          >
            <TuneIcon sx={{ fontSize: 16 }} />
          </IconButton>
          <Menu
            anchorEl={categoryMenuAnchor}
            open={Boolean(categoryMenuAnchor)}
            onClose={() => setCategoryMenuAnchor(null)}
            slotProps={{ paper: { sx: { borderRadius: '16px', minWidth: 205, maxHeight: 420 } } }}
          >
            <Typography
              variant="caption"
              color="text.secondary"
              fontWeight={700}
              sx={{ px: 2, py: 0.55, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.66rem' }}
            >
              Besitz &amp; Verleih
            </Typography>
            {[
              { id: 'all', label: 'Alle Bücher' },
              { id: 'physical', label: 'Physisch im Regal' },
              { id: 'lent', label: 'Gerade verliehen' },
            ].map((opt) => (
              <MenuItem
                key={`regal-own-${opt.id}`}
                selected={ownershipFilter === opt.id}
                onClick={() => {
                  setOwnershipFilter(opt.id);
                  setSelectedFilter('all');
                  setCategoryMenuAnchor(null);
                }}
                sx={{ fontSize: '0.84rem' }}
              >
                {opt.label}
              </MenuItem>
            ))}
            {availableCategories.length > 0 && [
              <Divider key="map-cat-div" sx={{ my: 0.75 }} />,
              <Typography
                key="map-cat-head"
                variant="caption"
                color="text.secondary"
                fontWeight={700}
                sx={{ px: 2, py: 0.55, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.66rem' }}
              >
                Kategorie
              </Typography>,
              <MenuItem
                key="map-cat-all"
                selected={categoryFilter === 'all'}
                onClick={() => {
                  setCategoryFilter('all');
                  setSelectedFilter('all');
                  setCategoryMenuAnchor(null);
                }}
                sx={{ fontSize: '0.84rem' }}
              >
                Alle Kategorien
              </MenuItem>,
              ...availableCategories.map((cat) => (
                <MenuItem
                  key={`map-cat-${cat}`}
                  selected={categoryFilter === cat}
                  onClick={() => {
                    setCategoryFilter(cat);
                    setSelectedFilter('all');
                    setCategoryMenuAnchor(null);
                  }}
                  sx={{ fontSize: '0.84rem' }}
                >
                  {cat}
                </MenuItem>
              )),
            ]}
            {availableTags.length > 0 && [
              <Divider key="map-tag-div" sx={{ my: 0.75 }} />,
              <Typography
                key="map-tag-head"
                variant="caption"
                color="text.secondary"
                fontWeight={700}
                sx={{ px: 2, py: 0.55, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '0.66rem' }}
              >
                Tags
              </Typography>,
              <MenuItem
                key="map-tag-all"
                selected={tagFilter === 'all'}
                onClick={() => {
                  setTagFilter('all');
                  setSelectedFilter('all');
                  setCategoryMenuAnchor(null);
                }}
                sx={{ fontSize: '0.84rem' }}
              >
                Alle Tags
              </MenuItem>,
              ...availableTags.map((t) => (
                <MenuItem
                  key={`map-tag-${t}`}
                  selected={tagFilter === t}
                  onClick={() => {
                    setTagFilter(t);
                    setSelectedFilter('all');
                    setCategoryMenuAnchor(null);
                  }}
                  sx={{ fontSize: '0.84rem' }}
                >
                  #{t}
                </MenuItem>
              )),
            ]}
          </Menu>

          <IconButton
            size="small"
            title="Verleihen & Regal-Link teilen"
            onClick={() => setLendingDialogState({ open: true, initialTab: 0, preselectedBookIds: null })}
            sx={{
              width: 34,
              height: 34,
              borderRadius: '10px',
              bgcolor: books.some((b) => typeof b.lentTo === 'string' && b.lentTo.trim())
                ? alpha(theme.palette.warning.main, isDark ? 0.18 : 0.12)
                : 'background.paper',
              border: '1px solid',
              borderColor: books.some((b) => typeof b.lentTo === 'string' && b.lentTo.trim())
                ? alpha(theme.palette.warning.main, 0.5)
                : 'divider',
              color: books.some((b) => typeof b.lentTo === 'string' && b.lentTo.trim())
                ? (isDark ? '#E2B164' : '#B57B20')
                : 'text.secondary',
            }}
          >
            <HandshakeIcon sx={{ fontSize: 16 }} />
          </IconButton>

          <Box
            sx={{
              display: 'inline-flex',
              p: 0.35,
              borderRadius: '10px',
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              flexShrink: 0,
            }}
          >
            {[
              { id: 'explorer', icon: AccountTreeIcon, title: 'Regal-Ansicht' },
              { id: '2d', icon: MapIcon, title: '2D-Übersicht' },
            ].map(({ id, icon: IconComp, title }) => {
              const active = viewMode === id;
              return (
                <IconButton
                  key={id}
                  size="small"
                  title={title}
                  onClick={() => setViewMode(id)}
                  sx={{
                    width: 30,
                    height: 30,
                    borderRadius: '8px',
                    bgcolor: active ? alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12) : 'transparent',
                    color: active ? 'primary.main' : 'text.secondary',
                  }}
                >
                  <IconComp sx={{ fontSize: 16 }} />
                </IconButton>
              );
            })}
          </Box>
        </Box>
      </Box>

      <Collapse in={searchOpen} timeout={180}>
        <TextField
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setSelectedFilter('all');
          }}
          placeholder="Regal durchsuchen (Titel, Autor, Reihe...)"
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
      </Collapse>

      {/* Compact Language Filter Row */}
      {(availableLanguages.length > 0 || ownershipFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all') && (
        <Box
          sx={{
            display: 'flex',
            gap: 0.75,
            overflowX: 'auto',
            py: 0.15,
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
                onClick={() => {
                  setLanguageFilter(opt.id);
                  setSelectedFilter('all');
                }}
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
                    ? alpha(theme.palette.secondary.main, isDark ? 0.18 : 0.12)
                    : 'background.paper',
                  border: '1px solid',
                  borderColor: active ? 'secondary.main' : 'divider',
                  color: active ? 'secondary.main' : 'text.secondary',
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
                flexShrink: 0,
                fontSize: '0.72rem',
                fontWeight: 600,
                bgcolor: alpha(theme.palette.warning.main, isDark ? 0.18 : 0.12),
                color: isDark ? '#E2B164' : '#B57B20',
              }}
            >
              <span>{ownershipFilter === 'physical' ? 'Physisch im Regal' : 'Gerade verliehen'}</span>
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
                flexShrink: 0,
                fontSize: '0.72rem',
                fontWeight: 600,
                bgcolor: alpha(theme.palette.primary.main, isDark ? 0.16 : 0.1),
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
                borderRadius: 9999,
                cursor: 'pointer',
                flexShrink: 0,
                fontSize: '0.72rem',
                fontWeight: 600,
                bgcolor: alpha(theme.palette.secondary.main, isDark ? 0.2 : 0.12),
                color: 'secondary.main',
              }}
            >
              <span>#{tagFilter}</span>
              <CloseIcon sx={{ fontSize: 12 }} />
            </Box>
          )}
        </Box>
      )}

      {!hasFilteredResults ? (
        <Card sx={{ p: 4, textAlign: 'center', borderRadius: '18px' }}>
          <Typography variant="subtitle1" fontWeight={600} gutterBottom>
            Keine Bücher für diesen Filter
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Setze Suche, Sprach-, Kategorie- oder Tag-Filter zurück, um alle Bücher wieder zu sehen.
          </Typography>
          <Button
            size="small"
            variant="outlined"
            onClick={() => {
              setSearchQuery('');
              setLanguageFilter('all');
              setCategoryFilter('all');
              setTagFilter('all');
            }}
            sx={{ borderRadius: '10px' }}
          >
            Filter zurücksetzen
          </Button>
        </Card>
      ) : viewMode === 'explorer' ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {/* Universes */}
          {universeNames
            .filter(u => selectedFilter === 'all' || selectedFilter === `uni:${u}`)
            .map(uniName => {
              const uniData = hierarchy.universes[uniName];
              const uniSeriesEntries = Object.entries(uniData.series).sort((a, b) => a[0].localeCompare(b[0]));
              const allUniItems = [
                ...uniSeriesEntries.flatMap(([, list]) => list),
                ...uniData.standaloneBooks,
              ];
              const doneCount = allUniItems.filter(it => it.completed).length;
              const uniKey = `uni-${uniName}`;
              const isCollapsed = !!collapsedNodes[uniKey];

              return (
                <Card key={uniKey} sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: '18px' }}>
                  <Box
                    onClick={() => toggleNode(uniKey)}
                    sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, cursor: 'pointer', userSelect: 'none' }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1, minWidth: 0 }}>
                      <PublicIcon sx={{ fontSize: 20, color: 'primary.main', flexShrink: 0 }} />
                      <Typography
                        variant="h6"
                        fontWeight={600}
                        sx={{ fontFamily: (t) => t.typography.h5.fontFamily, fontSize: '1.08rem', lineHeight: 1.2 }}
                      >
                        {uniName}
                      </Typography>
                      <Box
                        sx={{
                          px: 0.95,
                          py: 0.15,
                          borderRadius: '8px',
                          bgcolor: alpha(theme.palette.primary.main, isDark ? 0.18 : 0.12),
                          color: 'primary.main',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {doneCount}/{allUniItems.length}
                      </Box>
                    </Box>
                    <ExpandMoreIcon
                      fontSize="small"
                      sx={{
                        color: 'text.secondary',
                        transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s ease',
                      }}
                    />
                  </Box>

                  <Collapse in={!isCollapsed} timeout={200}>
                    <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2.25 }}>
                      {uniSeriesEntries.map(([serName, serItems]) =>
                        renderSeriesShelf(serName, serItems, `uni-${uniName}-ser-${serName}`)
                      )}

                      {uniData.standaloneBooks.length > 0 && (
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                          <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Einzelwerke
                          </Typography>
                          {currentDesign === 'classic' ? (
                            <Box sx={{ display: 'flex', gap: 1.5, overflowX: 'auto', pb: 0.5, pt: 0.25 }}>
                              {uniData.standaloneBooks.map(item => (
                                <CoverShelfTile key={item.key} item={item} onSelect={openItemModal} isDark={isDark} />
                              ))}
                            </Box>
                          ) : (
                            renderWoodItemShelf(uniData.standaloneBooks, `uni-${uniName}-solo`)
                          )}
                        </Box>
                      )}
                    </Box>
                  </Collapse>
                </Card>
              );
            })}

          {/* Standalone Series */}
          {(selectedFilter === 'all' || selectedFilter === 'series') && standaloneSeriesNames.length > 0 && (
            <Card sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: '18px' }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
                {standaloneSeriesNames.map(serName =>
                  renderSeriesShelf(serName, hierarchy.standaloneSeries[serName], `st-ser-${serName}`)
                )}
              </Box>
            </Card>
          )}

          {/* Standalone Books */}
          {(selectedFilter === 'all' || selectedFilter === 'standalone') && hierarchy.standaloneBooks.length > 0 && (
            <Card sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: '18px' }}>
              <Typography variant="subtitle2" fontWeight={600} sx={{ fontFamily: (t) => t.typography.h5.fontFamily, fontSize: '1rem', mb: 1.5 }}>
                Einzelbücher
              </Typography>
              {currentDesign === 'classic' ? (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, pt: 0.25 }}>
                  {hierarchy.standaloneBooks.map(item => (
                    <CoverShelfTile key={item.key} item={item} onSelect={openItemModal} isDark={isDark} />
                  ))}
                </Box>
              ) : (
                renderWoodItemShelf(hierarchy.standaloneBooks, 'standalone-all')
              )}
            </Card>
          )}
        </Box>
      ) : (
        /* Optional Classic 2D ReactFlow Map */
        <Card sx={{ p: 0, borderRadius: '18px', overflow: 'hidden', height: '65vh', minHeight: 480, display: 'flex', flexDirection: 'column' }}>
          <Box
            sx={{
              flexGrow: 1,
              width: '100%',
              position: 'relative',
              bgcolor: isDark ? '#171412' : '#FAF6F0',
              '& .react-flow__controls': {
                borderRadius: '14px',
                overflow: 'hidden',
                border: '1px solid',
                borderColor: 'divider',
                boxShadow: 'none',
              },
              '& .react-flow__controls-button': {
                bgcolor: 'background.paper',
                color: 'text.primary',
                borderBottomColor: 'divider',
                fill: 'currentColor',
              },
              '& .react-flow__attribution': { opacity: 0.35, bgcolor: 'transparent' },
            }}
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodeClick={(_, node) => {
                if (node?.type === 'bookNode' && node.data?.item) {
                  openItemModal(node.data.item);
                }
              }}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              minZoom={0.15}
              maxZoom={1.5}
              attributionPosition="bottom-right"
            >
              <Background gap={22} size={1.2} color={isDark ? 'rgba(244,234,221,0.09)' : 'rgba(42,33,26,0.09)'} />
              <Controls showInteractive={false} />
            </ReactFlow>
          </Box>
        </Card>
      )}

      {/* Unified Book Info & Reading Progress Dialog */}
      <BookInfoDialog
        open={infoBookIds.length > 0}
        onClose={() => openItemModal(null)}
        bookIds={infoBookIds}
        showMapFrontToggle
        onStartReading={onStartReading}
        onShareBook={(bookId) => {
          setInfoBookIds([]);
          setLendingDialogState({ open: true, initialTab: 1, preselectedBookIds: [bookId] });
        }}
        onEditBook={(book, langCode) => {
          setInfoBookIds([]);
          setEditModalState({ open: true, book, focusLangCode: langCode });
        }}
      />

      {/* Redesigned Book Edit Dialog */}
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
    </Box>
  );
};

export default BookUniverseMap;
