import { useEffect, useState } from 'react';
import { Box, Button, Card, Typography } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorRoundedIcon from '@mui/icons-material/ErrorRounded';
import { getAlarmScreenAccess, openAlarmScreenSettings, startTestAlarm } from '../utils/nativeBridge';

const ROWS = [
  { key: 'notifications', label: 'Benachrichtigungen' },
  { key: 'whenLocked', label: 'Vollbild bei gesperrtem Handy' },
  { key: 'whenInUse', label: 'Über anderen Apps einblenden' },
];

// These makers have an extra lock screen switch that apps cannot read
const EXTRA_LOCKSCREEN_SWITCH = /xiaomi|redmi|poco|oppo|realme|vivo|oneplus|huawei|honor/i;

/** Android only: permissions of the full-screen alarm and a test run. */
export default function AlarmSettingsCard() {
  const [access, setAccess] = useState(null);
  const [testStarted, setTestStarted] = useState(null);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (document.hidden) return;
      getAlarmScreenAccess().then((next) => {
        if (active) setAccess(next);
      });
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  if (!access) return null;

  return (
    <Card sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: '18px' }}>
      <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
        Wecker
      </Typography>
      {ROWS.filter((row) => row.key in access).map((row) => (
        <Box key={row.key} sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 36 }}>
          {access[row.key] ? (
            <CheckCircleRoundedIcon fontSize="small" color="success" />
          ) : (
            <ErrorRoundedIcon fontSize="small" color="warning" />
          )}
          <Typography variant="body2" sx={{ flex: 1 }}>
            {row.label}
          </Typography>
          {!access[row.key] && (
            <Button size="small" color="warning" onClick={() => openAlarmScreenSettings(row.key)}>
              Erlauben
            </Button>
          )}
        </Box>
      ))}
      {EXTRA_LOCKSCREEN_SWITCH.test(access.device || '') && (
        <Box sx={{ mt: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            Dein Handy hat zusätzlich eigene Schalter wie „Auf dem Sperrbildschirm anzeigen“. Bitte auch diese erlauben.
          </Typography>
          <Button size="small" onClick={() => openAlarmScreenSettings('app')}>
            App-Info öffnen
          </Button>
        </Box>
      )}
      <Button
        variant="outlined"
        fullWidth
        sx={{ mt: 1.5 }}
        onClick={async () => setTestStarted(await startTestAlarm())}
      >
        Wecker in 10 Sekunden testen
      </Button>
      {testStarted !== null && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          {testStarted
            ? 'Sperre jetzt das Handy. Für den zweiten Test lass es entsperrt.'
            : 'Dafür brauchst du die neueste App-Version.'}
        </Typography>
      )}
      {access.device && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          {access.device} · Android {access.android}
        </Typography>
      )}
    </Card>
  );
}
