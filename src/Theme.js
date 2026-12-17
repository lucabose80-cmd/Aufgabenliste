import { createTheme, alpha } from '@mui/material/styles';

const SERIF_FONT = '"Newsreader", Georgia, "Iowan Old Style", "Times New Roman", serif';
const SANS_FONT = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

const getRelativeLuminance = (hex) => {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return 0;
  const rgb = [0, 2, 4].map((offset) => {
    const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
};

const EDITORIAL_ACCENT_PAIRS = {
  '#c4633b': { light: '#C4633B', dark: '#D9825B' },
  '#d9825b': { light: '#C4633B', dark: '#D9825B' },
  '#3e6e4f': { light: '#3E6E4F', dark: '#7FA98B' },
  '#7fa98b': { light: '#3E6E4F', dark: '#7FA98B' },
  '#b57b20': { light: '#B57B20', dark: '#E2B164' },
  '#e2b164': { light: '#B57B20', dark: '#E2B164' },
  '#4a6fa5': { light: '#4A6FA5', dark: '#89ABD9' },
  '#89abd9': { light: '#4A6FA5', dark: '#89ABD9' },
  '#9b3d4e': { light: '#9B3D4E', dark: '#DE8595' },
  '#de8595': { light: '#9B3D4E', dark: '#DE8595' },
  '#0e7490': { light: '#0E7490', dark: '#62B8CE' },
  '#62b8ce': { light: '#0E7490', dark: '#62B8CE' },
  '#6b7b3a': { light: '#6B7B3A', dark: '#A8B972' },
  '#a8b972': { light: '#6B7B3A', dark: '#A8B972' },
  '#5c5855': { light: '#5C5855', dark: '#ADA49D' },
  '#ada49d': { light: '#5C5855', dark: '#ADA49D' },
};

const getDesignTokens = (mode, accentColor) => {
  const isDark = mode === 'dark';

  const normalizedAccent = (accentColor || '').toLowerCase();
  const mappedPair = EDITORIAL_ACCENT_PAIRS[normalizedAccent];
  const primaryMain = mappedPair
    ? (isDark ? mappedPair.dark : mappedPair.light)
    : (accentColor || (isDark ? '#D9825B' : '#C4633B'));

  const primaryContrast = getRelativeLuminance(primaryMain) > 0.18 ? '#1D120C' : '#FFFFFF';
  const bgDefault = isDark ? '#171412' : '#FAF6F0';
  const bgPaper = isDark ? '#211D1A' : '#FFFDF9';
  const surfaceVariant = isDark ? '#2B2521' : '#F2ECE2';
  const textPrimary = isDark ? '#F3ECE4' : '#261F1A';
  const textSecondary = isDark ? '#A89D93' : '#74685E';
  const dividerColor = isDark ? 'rgba(244, 234, 221, 0.10)' : 'rgba(42, 33, 26, 0.10)';
  const navBg = isDark ? '#1C1815' : '#FFFDF9';

  return {
    palette: {
      mode,
      primary: {
        main: primaryMain,
        contrastText: primaryContrast,
      },
      secondary: {
        main: isDark ? '#7FA98B' : '#3E6E4F',
      },
      success: {
        main: isDark ? '#7FA98B' : '#3E6E4F',
      },
      warning: {
        main: isDark ? '#E2B164' : '#B57B20',
      },
      error: {
        main: isDark ? '#E07A70' : '#C6473D',
      },
      background: {
        default: bgDefault,
        paper: bgPaper,
        surfaceVariant,
      },
      text: {
        primary: textPrimary,
        secondary: textSecondary,
      },
      divider: dividerColor,
    },
    shape: {
      borderRadius: 14,
    },
    typography: {
      fontFamily: SANS_FONT,
      h1: {
        fontFamily: SERIF_FONT,
        fontSize: '2.25rem',
        fontWeight: 700,
        letterSpacing: '-0.025em',
      },
      h2: {
        fontFamily: SERIF_FONT,
        fontSize: '1.75rem',
        fontWeight: 700,
        letterSpacing: '-0.02em',
      },
      h3: {
        fontFamily: SERIF_FONT,
        fontSize: '1.4rem',
        fontWeight: 700,
        letterSpacing: '-0.02em',
      },
      h4: {
        fontFamily: SERIF_FONT,
        fontSize: '1.28rem',
        fontWeight: 700,
        letterSpacing: '-0.015em',
      },
      h5: {
        fontFamily: SERIF_FONT,
        fontSize: '1.14rem',
        fontWeight: 700,
        letterSpacing: '-0.01em',
      },
      h6: {
        fontFamily: SANS_FONT,
        fontSize: '1rem',
        fontWeight: 600,
        letterSpacing: '-0.01em',
      },
      body1: {
        fontSize: '0.95rem',
        lineHeight: 1.55,
      },
      body2: {
        fontSize: '0.875rem',
        lineHeight: 1.5,
      },
      button: {
        textTransform: 'none',
        fontWeight: 600,
        letterSpacing: '-0.005em',
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: bgDefault,
            color: textPrimary,
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
        },
        styleOverrides: {
          root: {
            borderRadius: 10,
            padding: '8px 18px',
            transition: 'background-color 0.2s ease, transform 0.15s ease, border-color 0.2s ease',
            '&:active': {
              transform: 'scale(0.98)',
            },
          },
          containedPrimary: {
            color: primaryContrast,
          },
          outlined: {
            borderColor: dividerColor,
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            transition: 'background-color 0.2s ease, transform 0.15s ease',
          },
        },
      },
      MuiCard: {
        defaultProps: {
          elevation: 0,
        },
        styleOverrides: {
          root: {
            borderRadius: 18,
            backgroundColor: bgPaper,
            border: `1px solid ${dividerColor}`,
            boxShadow: isDark
              ? 'none'
              : '0 2px 8px rgba(38, 31, 26, 0.04)',
            transition: 'box-shadow 0.2s ease, border-color 0.2s ease, transform 0.2s ease',
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: 22,
            border: `1px solid ${dividerColor}`,
            boxShadow: isDark
              ? '0 24px 48px rgba(0, 0, 0, 0.6)'
              : '0 20px 40px rgba(38, 31, 26, 0.14)',
          },
        },
      },
      MuiTextField: {
        styleOverrides: {
          root: {
            '& .MuiOutlinedInput-root': {
              borderRadius: 12,
              transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
              '& fieldset': {
                borderColor: dividerColor,
              },
            },
          },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: {
            borderRadius: 9999,
            backgroundColor: isDark ? 'rgba(244, 234, 221, 0.09)' : 'rgba(42, 33, 26, 0.08)',
          },
          bar: {
            borderRadius: 9999,
            transition: 'transform 0.5s cubic-bezier(0.4, 0, 0.2, 1)',
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            fontWeight: 500,
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            borderRadius: 10,
            fontSize: '0.78rem',
            padding: '6px 12px',
            backgroundColor: isDark ? '#2B2521' : '#261F1A',
            color: '#F3ECE4',
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          indicator: {
            height: 3,
            borderRadius: '3px 3px 0 0',
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: 600,
            fontSize: '0.88rem',
            minHeight: 46,
            borderRadius: '10px 10px 0 0',
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 14,
            border: `1px solid ${dividerColor}`,
            boxShadow: isDark
              ? '0 12px 32px rgba(0, 0, 0, 0.55)'
              : '0 8px 24px rgba(38, 31, 26, 0.1)',
          },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: 14,
          },
        },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: {
            fontFamily: SERIF_FONT,
            fontWeight: 700,
            fontSize: '1.22rem',
            padding: '20px 24px 12px',
          },
        },
      },
      MuiDialogActions: {
        styleOverrides: {
          root: {
            padding: '12px 24px 20px',
            gap: 8,
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            '& fieldset': {
              borderColor: dividerColor,
            },
          },
        },
      },
      MuiSnackbarContent: {
        styleOverrides: {
          root: {
            backgroundColor: isDark ? '#2B2521' : '#261F1A',
            color: '#F3ECE4',
            borderRadius: 14,
            border: isDark ? '1px solid rgba(244, 234, 221, 0.12)' : 'none',
            boxShadow: isDark
              ? '0 8px 28px rgba(0, 0, 0, 0.55)'
              : '0 8px 24px rgba(38, 31, 26, 0.2)',
            padding: '6px 16px',
            fontSize: '0.88rem',
            fontWeight: 500,
          },
        },
      },
      MuiBottomNavigation: {
        styleOverrides: {
          root: {
            backgroundColor: navBg,
            height: 'auto',
            minHeight: 68,
            paddingTop: 6,
            paddingBottom: 'calc(8px + env(safe-area-inset-bottom, 0px))',
            borderTop: `1px solid ${dividerColor}`,
          },
        },
      },
      MuiBottomNavigationAction: {
        defaultProps: {
          disableRipple: true,
        },
        styleOverrides: {
          root: {
            padding: '6px 0',
            minWidth: 'auto',
            color: textSecondary,
            backgroundColor: 'transparent',
            WebkitTapHighlightColor: 'transparent',
            outline: 'none',
            transition: 'color 0.2s ease',
            '&:hover, &:active, &:focus, &:focus-visible, &.Mui-focusVisible': {
              backgroundColor: 'transparent',
              outline: 'none',
            },
            '& .MuiTouchRipple-root': {
              display: 'none',
            },
            '&.Mui-selected': {
              color: textPrimary,
            },
            '& .MuiBottomNavigationAction-label': {
              marginTop: 4,
              fontSize: '0.72rem',
              fontWeight: 500,
              '&.Mui-selected': {
                fontSize: '0.72rem',
                fontWeight: 600,
              },
            },
            '& .MuiSvgIcon-root': {
              fontSize: '1.35rem',
              padding: '4px 16px',
              borderRadius: 12,
              boxSizing: 'content-box',
              transition: 'background-color 0.2s ease, color 0.2s ease, transform 0.16s ease',
            },
            '&:active .MuiSvgIcon-root': {
              transform: 'scale(0.94)',
            },
            '&:not(.Mui-selected):active .MuiSvgIcon-root': {
              backgroundColor: isDark ? 'rgba(244, 234, 221, 0.08)' : 'rgba(42, 33, 26, 0.06)',
            },
            '&:focus-visible .MuiSvgIcon-root': {
              boxShadow: `0 0 0 2px ${alpha(primaryMain, 0.55)}`,
            },
            '&.Mui-selected .MuiSvgIcon-root': {
              backgroundColor: alpha(primaryMain, isDark ? 0.2 : 0.13),
              color: primaryMain,
              transform: 'scale(1.04)',
            },
            '&.Mui-selected:active .MuiSvgIcon-root': {
              transform: 'scale(0.98)',
            },
          },
        },
      },
    },
  };
};

export const createAppTheme = (mode, accentColor) => createTheme(getDesignTokens(mode, accentColor));
