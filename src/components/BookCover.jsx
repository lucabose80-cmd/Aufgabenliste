import { useState, useEffect } from 'react';
import { Box } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import { isNativeAndroid, resolveCachedCoverSrc } from '../utils/nativeBridge';

const BookCoverInner = ({ coverUrl, title, width, height, borderRadius, sx }) => {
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

  return (
    <Box
      sx={{
        width,
        height,
        borderRadius,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: alpha(theme.palette.primary.main, isDark ? 0.14 : 0.08),
        border: '1px solid',
        borderColor: alpha(theme.palette.primary.main, isDark ? 0.22 : 0.14),
        color: 'primary.main',
        ...sx,
      }}
    >
      <MenuBookIcon sx={{ fontSize: Math.max(16, Math.round(width * 0.42)), opacity: 0.7 }} />
    </Box>
  );
};

const BookCover = ({ coverUrl, title, width = 48, height = 70, borderRadius = '10px', sx = {} }) => (
  <BookCoverInner
    key={coverUrl || 'empty'}
    coverUrl={coverUrl}
    title={title}
    width={width}
    height={height}
    borderRadius={borderRadius}
    sx={sx}
  />
);

export default BookCover;
