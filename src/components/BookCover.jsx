import { useState, useEffect } from 'react';
import { Box, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import { isNativeAndroid, resolveCachedCoverSrc } from '../utils/nativeBridge';

const BookCoverInner = ({ coverUrl, title, width, height, borderRadius, showTitleFallback, sx }) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const [cachedSrc, setCachedSrc] = useState(null);
  const [localError, setLocalError] = useState(false);
  const [remoteError, setRemoteError] = useState(false);

  useEffect(() => {
    if (!coverUrl || !isNativeAndroid()) return undefined;
    let cancelled = false;
    resolveCachedCoverSrc(coverUrl).then((uri) => {
      if (!cancelled && uri) {
        setCachedSrc(uri);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [coverUrl]);

  const effectiveSrc = (cachedSrc && !localError)
    ? cachedSrc
    : (coverUrl && !remoteError ? coverUrl : null);

  if (effectiveSrc) {
    return (
      <Box
        component="img"
        src={effectiveSrc}
        alt={title || 'Buchcover'}
        loading="lazy"
        onError={() => {
          if (cachedSrc && effectiveSrc === cachedSrc) {
            setLocalError(true);
          } else {
            setRemoteError(true);
          }
        }}
        sx={{
          width,
          height,
          borderRadius,
          objectFit: 'cover',
          flexShrink: 0,
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: isDark ? '0 4px 12px rgba(0,0,0,0.4)' : '0 2px 8px rgba(0,0,0,0.1)',
          bgcolor: 'background.paper',
          display: 'block',
          ...sx,
        }}
      />
    );
  }

  const fallbackTint = alpha(theme.palette.primary.main, isDark ? 0.14 : 0.08);
  const fallbackIconSize = typeof width === 'number' ? Math.max(16, Math.round(width * 0.42)) : 22;
  const renderTitleText = Boolean(showTitleFallback && title && !(typeof width === 'number' && width < 64));
  // Small covers leave out the icon, so the title stays clear of the language badge at the bottom
  const isSmallWithTitle = renderTitleText && typeof height === 'number' && height <= 110;

  return (
    <Box
      sx={{
        position: 'relative',
        overflow: 'hidden',
        width,
        height,
        borderRadius,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.75,
        px: renderTitleText ? 0.85 : 0,
        pt: isSmallWithTitle ? 1.25 : 0,
        pb: isSmallWithTitle ? 2.5 : 0,
        background: showTitleFallback
          ? (isDark
            ? 'linear-gradient(165deg, #2D231D 0%, #1B1512 100%)'
            : 'linear-gradient(165deg, #F6EEE1 0%, #E7D9C4 100%)')
          : `linear-gradient(${fallbackTint}, ${fallbackTint}), ${theme.palette.background.paper}`,
        border: '1px solid',
        borderColor: alpha(theme.palette.primary.main, isDark ? 0.26 : 0.18),
        color: 'primary.main',
        ...sx,
      }}
    >
      {renderTitleText && (
        <Box
          sx={{
            position: 'absolute',
            top: 8,
            left: 10,
            right: 10,
            height: 3,
            borderRadius: '2px',
            bgcolor: 'primary.main',
            opacity: 0.85,
          }}
        />
      )}
      {!isSmallWithTitle && (
        <MenuBookIcon sx={{ fontSize: renderTitleText ? 20 : fallbackIconSize, opacity: 0.68, mt: renderTitleText ? 1.5 : 0 }} />
      )}
      {renderTitleText && (
        <Typography
          sx={{
            fontFamily: (t) => t.typography.h5.fontFamily,
            fontSize: '0.73rem',
            fontWeight: 700,
            lineHeight: 1.2,
            color: 'text.primary',
            textAlign: 'center',
            display: '-webkit-box',
            WebkitLineClamp: 3,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            overflowWrap: 'break-word',
          }}
        >
          {title}
        </Typography>
      )}
    </Box>
  );
};

const BookCover = ({ coverUrl, title, width = 48, height = 70, borderRadius = '10px', showTitleFallback = false, sx = {} }) => (
  <BookCoverInner
    key={coverUrl || 'empty'}
    coverUrl={coverUrl}
    title={title}
    width={width}
    height={height}
    borderRadius={borderRadius}
    showTitleFallback={showTitleFallback}
    sx={sx}
  />
);

export default BookCover;
