import { useMemo } from 'react';
import { Box, Button, Dialog, DialogContent, Typography } from '@mui/material';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { computeYearWrapped } from '../utils/yearWrapped';
import { getScoreBadge } from '../utils/routineScore';

const Tile = ({ label, value, detail }) => (
  <Box sx={{ p: 1.5, borderRadius: '16px', bgcolor: 'background.surfaceVariant', textAlign: 'center', minWidth: 0 }}>
    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>
      {label}
    </Typography>
    <Typography variant="h5" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
      {value}
    </Typography>
    {detail && (
      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
        {detail}
      </Typography>
    )}
  </Box>
);

const YearWrapped = ({ year, tasks, today, vacationPeriods, onClose }) => {
  const data = useMemo(
    () => computeYearWrapped(tasks, year, today, vacationPeriods),
    [tasks, year, today, vacationPeriods]
  );
  const badge = data.score === null ? null : getScoreBadge(data.score);

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogContent sx={{ p: 3 }}>
        <Box sx={{ textAlign: 'center', mb: 2.5 }}>
          <Typography variant="h5" fontWeight={700}>
            Dein Jahr {year}
          </Typography>
          {badge && (
            <>
              <Typography variant="h2" fontWeight={700} color="primary.main" sx={{ mt: 1.5 }}>
                {data.score}%
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {badge.icon} {badge.label} · alle Routinen im Schnitt
              </Typography>
            </>
          )}
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.25 }}>
          <Tile label="Erledigt" value={data.completions} detail="Haken insgesamt" />
          <Tile label="Perfekte Tage" value={data.perfectDays} />
          {data.bestMonth && (
            <Tile
              label="Bester Monat"
              value={`${data.bestMonth.score}%`}
              detail={format(new Date(year, data.bestMonth.month, 1), 'MMMM', { locale: de })}
            />
          )}
          {data.longestStreak && (
            <Tile
              label="Längste Serie"
              value={`${data.longestStreak.days} ${data.longestStreak.days === 1 ? 'Tag' : 'Tage'}`}
              detail={data.longestStreak.title}
            />
          )}
        </Box>

        {data.topRoutines.length > 0 && (
          <Box sx={{ mt: 2.5 }}>
            <Typography variant="subtitle2" fontWeight={700} gutterBottom>
              Am zuverlässigsten
            </Typography>
            {data.topRoutines.map((routine, index) => (
              <Box key={routine.id} sx={{ display: 'flex', gap: 1, py: 0.4 }}>
                <Typography variant="body2" color="text.secondary">{index + 1}.</Typography>
                <Typography variant="body2" noWrap sx={{ flex: 1 }}>{routine.title}</Typography>
                <Typography variant="body2" fontWeight={700}>{routine.score}%</Typography>
              </Box>
            ))}
          </Box>
        )}

        <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ mt: 2.5 }}>
          Die Prozente starten für {year + 1} neu. Deine Serien laufen weiter.
        </Typography>
        <Button fullWidth variant="contained" sx={{ mt: 2, borderRadius: 9999 }} onClick={onClose}>
          Weiter
        </Button>
      </DialogContent>
    </Dialog>
  );
};

export default YearWrapped;
