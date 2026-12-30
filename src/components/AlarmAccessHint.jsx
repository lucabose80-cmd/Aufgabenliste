import { useEffect, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import AlarmRoundedIcon from '@mui/icons-material/AlarmRounded';
import { getAlarmScreenAccess, openAlarmScreenSettings } from '../utils/nativeBridge';

const DISMISSED_KEY = 'aufgabenliste_alarm_hint_dismissed';

const HINTS = {
  whenLocked: {
    title: 'Vollbild-Wecker ist von Android gesperrt',
    text: 'Bei gesperrtem Handy klingelt es nur. Erlaube der App Vollbild-Benachrichtigungen.',
  },
  whenInUse: {
    title: 'Wecker auch über anderen Apps zeigen',
    text: 'Benutzt du das Handy gerade, erscheint sonst nur ein Banner. Erlaube „Über anderen Apps einblenden“. Ist der Schalter ausgegraut: App-Info, Menü oben rechts, „Eingeschränkte Einstellungen zulassen“.',
  },
};

const readDismissed = () => {
  try {
    return localStorage.getItem(DISMISSED_KEY) || '';
  } catch {
    return '';
  }
};

/** Shows the Android permission that keeps the full-screen alarm from filling the screen, if any. */
export default function AlarmAccessHint({ dismissable = false, sx = {} }) {
  const [access, setAccess] = useState(null);
  const [dismissed, setDismissed] = useState(readDismissed);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (document.hidden) return;
      getAlarmScreenAccess().then((next) => {
        if (active) setAccess(next);
      });
    };
    refresh();
    // Coming back from the Android settings
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const missing = access && ['whenLocked', 'whenInUse'].find((key) => access[key] === false);
  if (!missing || (dismissable && dismissed === missing)) return null;

  const dismiss = () => {
    setDismissed(missing);
    try {
      localStorage.setItem(DISMISSED_KEY, missing);
    } catch {
      // stays hidden until the next start
    }
  };

  return (
    <Box
      sx={{
        px: 1.5,
        py: 1.1,
        borderRadius: '12px',
        border: '1px solid',
        borderColor: (t) => alpha(t.palette.warning.main, 0.4),
        bgcolor: (t) => alpha(t.palette.warning.main, 0.1),
        ...sx,
      }}
    >
      <Box sx={{ display: 'flex', gap: 1 }}>
        <AlarmRoundedIcon sx={{ fontSize: 19, mt: 0.15, flexShrink: 0, color: 'warning.main' }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" fontWeight={700} sx={{ display: 'block', fontSize: '0.78rem' }}>
            {HINTS[missing].title}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.72rem', lineHeight: 1.35 }}>
            {HINTS[missing].text}
          </Typography>
        </Box>
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.5, mt: 0.5 }}>
        {dismissable && (
          <Button size="small" color="inherit" onClick={dismiss}>
            Ausblenden
          </Button>
        )}
        <Button size="small" color="warning" onClick={() => openAlarmScreenSettings(missing)}>
          Erlauben
        </Button>
      </Box>
    </Box>
  );
}
