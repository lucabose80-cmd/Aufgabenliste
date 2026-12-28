import { useState, useMemo } from 'react';
import { useTaskContext } from '../context/TaskContext';
import { Box, Card, Typography, Grid, ToggleButtonGroup, ToggleButton, Select, MenuItem, FormControl, InputLabel } from '@mui/material';
import { startOfMonth, endOfMonth, subMonths, startOfYear, endOfYear, isWithinInterval, parseISO, startOfWeek, format, eachDayOfInterval, addMonths, min } from 'date-fns';
import { de } from 'date-fns/locale';
import { isPerfectDay } from '../utils/routineScore';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import RemoveIcon from '@mui/icons-material/Remove';
import { DndContext, closestCenter, PointerSensor, TouchSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';

const SortableCard = ({ id, children, md }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 999 : 1,
    position: 'relative'
  };

  return (
    <Grid size={{ xs: 12, md }} ref={setNodeRef} style={style}>
      <Box sx={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column' }}>
        <Box 
          {...attributes} 
          {...listeners} 
          sx={{ position: 'absolute', top: 12, left: 12, cursor: 'grab', zIndex: 10, color: 'text.disabled', p: 0.5, touchAction: 'none', display: 'flex', alignItems: 'center', '&:hover': { color: 'text.primary' } }}
        >
          <DragIndicatorIcon />
        </Box>
        {children}
      </Box>
    </Grid>
  );
};

const PastReview = () => {
  const { tasks, readingSessions, calorieLogs, pastReviewOrder, saveSettings, theme, accentColor, shoppingListId, pinnedNavItems, dashboardOrder, getTodayDateString, vacationPeriods, enableReadingFeature } = useTaskContext();
  const [timeframe, setTimeframe] = useState('month');

  const todayStr = getTodayDateString();
  const today = useMemo(() => parseISO(todayStr), [todayStr]);

  const firstDate = useMemo(() => {
    const recorded = [
      ...tasks.map(t => new Date(t.createdAt)),
      ...tasks.flatMap(t => t.completedDates).map(d => parseISO(d)),
      ...[...readingSessions, ...calorieLogs].map(entry => parseISO(entry.date || '')),
    ].filter(d => !Number.isNaN(d.getTime()));
    return min([today, ...recorded]);
  }, [tasks, readingSessions, calorieLogs, today]);

  const availableMonths = useMemo(() => {
    const m = [];
    // The previous month is always there to compare with
    let curr = min([startOfMonth(firstDate), startOfMonth(subMonths(today, 1))]);
    const e = startOfMonth(today);
    while (curr <= e) {
      m.push(curr);
      curr = addMonths(curr, 1);
    }
    return m.reverse();
  }, [firstDate, today]);

  const availableYears = useMemo(() => {
    const eY = today.getFullYear();
    const minY = Math.min(firstDate.getFullYear(), eY - 1);
    const y = [];
    for (let i = eY; i >= minY; i--) y.push(i);
    return y;
  }, [firstDate, today]);

  const [selMonth1, setSelMonth1] = useState(format(startOfMonth(today), 'yyyy-MM-dd'));
  const [selMonth2, setSelMonth2] = useState(format(startOfMonth(subMonths(today, 1)), 'yyyy-MM-dd'));
  const [selYear1, setSelYear1] = useState(today.getFullYear());
  const [selYear2, setSelYear2] = useState(today.getFullYear() - 1);

  const stats = useMemo(() => {
    let currentStart, currentEnd, pastStart, pastEnd;

    if (timeframe === 'month') {
      const d1 = parseISO(selMonth1);
      const d2 = parseISO(selMonth2);
      currentStart = startOfMonth(d1);
      currentEnd = endOfMonth(d1);
      pastStart = startOfMonth(d2);
      pastEnd = endOfMonth(d2);
    } else {
      currentStart = startOfYear(new Date(selYear1, 0, 1));
      currentEnd = endOfYear(new Date(selYear1, 0, 1));
      pastStart = startOfYear(new Date(selYear2, 0, 1));
      pastEnd = endOfYear(new Date(selYear2, 0, 1));
    }

    const isCurrent = (dateStr) => {
      try {
        const d = parseISO(dateStr);
        return isWithinInterval(d, { start: currentStart, end: currentEnd });
      } catch { return false; }
    };

    const isPast = (dateStr) => {
      try {
        const d = parseISO(dateStr);
        return isWithinInterval(d, { start: pastStart, end: pastEnd });
      } catch { return false; }
    };

    let currentTasks = 0;
    let pastTasks = 0;
    tasks.forEach(task => {
      (task.completedDates || []).forEach(d => {
        if (isCurrent(d)) currentTasks++;
        if (isPast(d)) pastTasks++;
      });
    });

    let currentReading = 0;
    let pastReading = 0;
    let currentReadingSeconds = 0;
    let pastReadingSeconds = 0;
    readingSessions.forEach(session => {
      if (isCurrent(session.date)) {
        currentReading += session.amount;
        currentReadingSeconds += session.timeSpent;
      }
      if (isPast(session.date)) {
        pastReading += session.amount;
        pastReadingSeconds += session.timeSpent;
      }
    });

    const currentSpeed = currentReadingSeconds > 0 ? Math.round(currentReading / (currentReadingSeconds / 3600)) : 0;
    const pastSpeed = pastReadingSeconds > 0 ? Math.round(pastReading / (pastReadingSeconds / 3600)) : 0;

    const countPerfectDays = (start, end) => {
      if (start > today) return 0;
      return eachDayOfInterval({ start, end: min([end, today]) })
        .filter(day => isPerfectDay(tasks, day, todayStr, vacationPeriods))
        .length;
    };

    const currentPerfectDays = countPerfectDays(currentStart, currentEnd);
    const pastPerfectDays = countPerfectDays(pastStart, pastEnd);

    const calcSuccessfulWeeks = (start, end, logs) => {
      const weeklySums = {};
      logs.forEach(log => {
        try {
          const d = parseISO(log.date);
          if (isWithinInterval(d, { start, end })) {
            const wStart = format(startOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd');
            if (!weeklySums[wStart]) weeklySums[wStart] = 0;
            weeklySums[wStart] += log.difference;
          }
        } catch {
          /* ignore invalid date */
        }
      });
      return Object.values(weeklySums).filter(sum => sum <= 0).length;
    };

    const currentCalories = calcSuccessfulWeeks(currentStart, currentEnd, calorieLogs);
    const pastCalories = calcSuccessfulWeeks(pastStart, pastEnd, calorieLogs);

    return {
      currentPeriodName: timeframe === 'month' ? format(currentStart, 'MMMM yyyy', { locale: de }) : format(currentStart, 'yyyy'),
      pastPeriodName: timeframe === 'month' ? format(pastStart, 'MMMM yyyy', { locale: de }) : format(pastStart, 'yyyy'),
      tasks: { current: currentTasks, past: pastTasks },
      reading: { current: currentReading, past: pastReading },
      calories: { current: currentCalories, past: pastCalories },
      speed: { current: currentSpeed, past: pastSpeed },
      perfectDays: { current: currentPerfectDays, past: pastPerfectDays }
    };
  }, [tasks, readingSessions, calorieLogs, timeframe, selMonth1, selMonth2, selYear1, selYear2, today, todayStr, vacationPeriods]);

  const renderTrend = (current, past, unit = '') => {
    let diff = current - past;
    let percent = past === 0 ? (current > 0 ? 100 : 0) : Math.round((diff / past) * 100);
    
    if (diff === 0) {
      return (
        <Box sx={{ display: 'flex', alignItems: 'center', color: 'text.secondary', gap: 0.5 }}>
          <RemoveIcon fontSize="small" />
          <Typography variant="body2" fontWeight="bold">Gleichbleibend</Typography>
        </Box>
      );
    }

    const isPositive = diff > 0;
    const color = isPositive ? 'success.main' : 'error.main';
    const Icon = isPositive ? TrendingUpIcon : TrendingDownIcon;

    return (
      <Box sx={{ display: 'flex', alignItems: 'center', color, gap: 0.5 }}>
        <Icon fontSize="small" />
        <Typography variant="body2" fontWeight="bold">
          {isPositive ? '+' : ''}{diff} {unit} ({isPositive ? '+' : ''}{percent}%)
        </Typography>
      </Box>
    );
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (active && over && active.id !== over.id) {
      const oldIndex = pastReviewOrder.indexOf(active.id);
      const newIndex = pastReviewOrder.indexOf(over.id);
      const newOrder = [...pastReviewOrder];
      newOrder.splice(oldIndex, 1);
      newOrder.splice(newIndex, 0, active.id);
      saveSettings(theme, accentColor, shoppingListId, pinnedNavItems, dashboardOrder, newOrder);
    }
  };

  const isCardVisible = (id) => {
    if (id === 'reading' || id === 'speed') return enableReadingFeature;
    if (id === 'calories') return calorieLogs.length > 0;
    return true;
  };

  const renderCard = (id) => {
    switch (id) {
      case 'tasks':
        return (
          <SortableCard key="tasks" id="tasks" md={4}>
            <Card sx={{ p: 4, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', borderRadius: '18px' }}>
              <Typography variant="subtitle1" color="text.secondary" gutterBottom>Aufgaben erledigt</Typography>
              <Typography variant="h2" fontWeight="bold" color="primary.main" sx={{ mb: 1 }}>
                {stats.tasks.current}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {stats.pastPeriodName}: {stats.tasks.past}
              </Typography>
              {renderTrend(stats.tasks.current, stats.tasks.past)}
            </Card>
          </SortableCard>
        );
      case 'perfectDays':
        return (
          <SortableCard key="perfectDays" id="perfectDays" md={4}>
            <Card sx={{ p: 4, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', borderRadius: '18px' }}>
              <Typography variant="subtitle1" color="text.secondary" gutterBottom>Perfekte Tage</Typography>
              <Typography variant="h2" fontWeight="bold" color="success.main" sx={{ mb: 1 }}>
                {stats.perfectDays.current}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {stats.pastPeriodName}: {stats.perfectDays.past}
              </Typography>
              {renderTrend(stats.perfectDays.current, stats.perfectDays.past, Math.abs(stats.perfectDays.current - stats.perfectDays.past) === 1 ? 'Tag' : 'Tage')}
            </Card>
          </SortableCard>
        );
      case 'reading':
        return (
          <SortableCard key="reading" id="reading" md={4}>
            <Card sx={{ p: 4, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', borderRadius: '18px' }}>
              <Typography variant="subtitle1" color="text.secondary" gutterBottom>Seiten gelesen</Typography>
              <Typography variant="h2" fontWeight="bold" color="secondary.main" sx={{ mb: 1 }}>
                {stats.reading.current}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {stats.pastPeriodName}: {stats.reading.past}
              </Typography>
              {renderTrend(stats.reading.current, stats.reading.past, 'Seiten')}
            </Card>
          </SortableCard>
        );
      case 'speed':
        return (
          <SortableCard key="speed" id="speed" md={6}>
            <Card sx={{ p: 4, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', borderRadius: '18px' }}>
              <Typography variant="subtitle1" color="text.secondary" gutterBottom>Lesegeschwindigkeit (Ø)</Typography>
              <Typography variant="h2" fontWeight="bold" color="info.main" sx={{ mb: 1 }}>
                {stats.speed.current} <Typography component="span" variant="h5" color="text.secondary">S./h</Typography>
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {stats.pastPeriodName}: {stats.speed.past} S./h
              </Typography>
              {renderTrend(stats.speed.current, stats.speed.past, 'S./h')}
            </Card>
          </SortableCard>
        );
      case 'calories':
        return (
          <SortableCard key="calories" id="calories" md={6}>
            <Card sx={{ p: 4, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', borderRadius: '18px' }}>
              <Typography variant="subtitle1" color="text.secondary" gutterBottom>Wochen im Kalorienziel</Typography>
              <Typography variant="h2" fontWeight="bold" color="error.main" sx={{ mb: 1 }}>
                {stats.calories.current}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {stats.pastPeriodName}: {stats.calories.past}
              </Typography>
              {renderTrend(stats.calories.current, stats.calories.past, 'Wochen')}
            </Card>
          </SortableCard>
        );
      default:
        return null;
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4, pb: 10, maxWidth: 1000, mx: 'auto' }}>
      
      <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
        <ToggleButtonGroup
          color="primary"
          value={timeframe}
          exclusive
          onChange={(e, newV) => { if (newV) setTimeframe(newV); }}
          sx={{ bgcolor: 'background.paper', borderRadius: 3, p: 0.5 }}
        >
          <ToggleButton value="month" sx={{ px: { xs: 2, sm: 4 }, py: 1, borderRadius: 2, border: 'none', '&.Mui-selected': { bgcolor: 'primary.light', color: 'primary.contrastText', '&:hover': { bgcolor: 'primary.main' } } }}>Monatsvergleich</ToggleButton>
          <ToggleButton value="year" sx={{ px: { xs: 2, sm: 4 }, py: 1, borderRadius: 2, border: 'none', '&.Mui-selected': { bgcolor: 'primary.light', color: 'primary.contrastText', '&:hover': { bgcolor: 'primary.main' } } }}>Jahresvergleich</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 2, mb: 1, flexWrap: 'wrap' }}>
        {timeframe === 'month' ? (
          <>
            <FormControl size="small" sx={{ minWidth: 150, bgcolor: 'background.paper', borderRadius: 2 }}>
              <InputLabel>Zeitraum 1</InputLabel>
              <Select value={selMonth1} label="Zeitraum 1" onChange={e => setSelMonth1(e.target.value)} sx={{ borderRadius: 2 }}>
                {availableMonths.map(m => (
                  <MenuItem key={format(m, 'yyyy-MM-dd')} value={format(m, 'yyyy-MM-dd')}>{format(m, 'MMMM yyyy', { locale: de })}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <Typography variant="body1" color="text.secondary" fontWeight="bold">vs.</Typography>
            <FormControl size="small" sx={{ minWidth: 150, bgcolor: 'background.paper', borderRadius: 2 }}>
              <InputLabel>Zeitraum 2</InputLabel>
              <Select value={selMonth2} label="Zeitraum 2" onChange={e => setSelMonth2(e.target.value)} sx={{ borderRadius: 2 }}>
                {availableMonths.map(m => (
                  <MenuItem key={format(m, 'yyyy-MM-dd')} value={format(m, 'yyyy-MM-dd')}>{format(m, 'MMMM yyyy', { locale: de })}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </>
        ) : (
          <>
            <FormControl size="small" sx={{ minWidth: 150, bgcolor: 'background.paper', borderRadius: 2 }}>
              <InputLabel>Jahr 1</InputLabel>
              <Select value={selYear1} label="Jahr 1" onChange={e => setSelYear1(e.target.value)} sx={{ borderRadius: 2 }}>
                {availableYears.map(y => (
                  <MenuItem key={y} value={y}>{y}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <Typography variant="body1" color="text.secondary" fontWeight="bold">vs.</Typography>
            <FormControl size="small" sx={{ minWidth: 150, bgcolor: 'background.paper', borderRadius: 2 }}>
              <InputLabel>Jahr 2</InputLabel>
              <Select value={selYear2} label="Jahr 2" onChange={e => setSelYear2(e.target.value)} sx={{ borderRadius: 2 }}>
                {availableYears.map(y => (
                  <MenuItem key={y} value={y}>{y}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </>
        )}
      </Box>

      <Typography variant="h5" color="text.secondary" gutterBottom sx={{ fontWeight: 700, textAlign: 'center' }}>
        {stats.currentPeriodName} vs. {stats.pastPeriodName}
      </Typography>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={pastReviewOrder} strategy={rectSortingStrategy}>
          <Grid container spacing={3} sx={{ alignItems: 'stretch' }}>
            {pastReviewOrder.filter(isCardVisible).map(id => renderCard(id))}
          </Grid>
        </SortableContext>
      </DndContext>
    </Box>
  );
};

export default PastReview;
