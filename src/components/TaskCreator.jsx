import { useState, useMemo } from 'react';
import { useTaskContext } from '../context/TaskContext';
import { useAuth } from '../context/AuthContext';
import {
  Box, Card, Typography, TextField, MenuItem, Button,
  IconButton, Stack, Select, FormControl, InputLabel, OutlinedInput, Chip,
  Collapse, Tooltip, Switch
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import SaveIcon from '@mui/icons-material/Save';
import ClearIcon from '@mui/icons-material/Clear';
import CloseIcon from '@mui/icons-material/Close';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import AlarmRoundedIcon from '@mui/icons-material/AlarmRounded';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import NotificationsOffOutlinedIcon from '@mui/icons-material/NotificationsOffOutlined';
import InviteByEmail from './InviteByEmail';
import AlarmAccessHint from './AlarmAccessHint';
import { isNativeAndroid, requestNativeNotificationPermission } from '../utils/nativeBridge';
import { getWeekdayRange } from '../utils/taskPeriod';
import {
  DEFAULT_REMINDER_OFFSETS,
  REMINDER_PRESETS,
  QUICK_TIME_PRESETS,
  normalizeDueTime,
  normalizeReminderOffsets,
  getReminderPresetId,
  computeReminderClockTimes,
  formatOffsetShort,
} from '../utils/taskReminders';

import {
  NIHONGO_SYNC_SOURCES,
  normalizeSyncSource,
  normalizeAutoSyncTargetMinutes,
  getSyncSourceMeta,
} from '../utils/nihongoSync';

const DAYS_OF_WEEK = [
  { id: 1, label: 'Mo' },
  { id: 2, label: 'Di' },
  { id: 3, label: 'Mi' },
  { id: 4, label: 'Do' },
  { id: 5, label: 'Fr' },
  { id: 6, label: 'Sa' },
  { id: 0, label: 'So' },
];

const normalizeSubTasksList = (rawList) => {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((st, idx) => ({
    id: st?.id || `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    title: st?.title || '',
    completed: Boolean(st?.completed),
    ...(st?.completedBy ? { completedBy: st.completedBy } : {}),
    dueTime: normalizeDueTime(st?.dueTime) || '',
  }));
};

const TaskCreatorInner = ({ initialTask = null, draft = null, onClose = null, isOverlay = false }) => {
  const { addTask, updateTask, deleteTask, tasks, categories, knownUsers, showSnackbar, nihongoSyncCode, readingGoalMinutesPerDay } = useTaskContext();
  const { user } = useAuth();
  const muiTheme = useTheme();
  const isDark = muiTheme.palette.mode === 'dark';

  const [editingTaskId, setEditingTaskId] = useState(initialTask?.id || null);
  const [title, setTitle] = useState(initialTask?.title || draft?.title || '');
  const [categoryId, setCategoryId] = useState(initialTask?.categoryId || categories[0]?.id || '1');
  const [type, setType] = useState(initialTask?.type || 'daily');
  const [targetCount, setTargetCount] = useState(initialTask?.targetCount || 1);
  const [specificDays, setSpecificDays] = useState(() => initialTask?.specificDays || []);
  const [showDaysError, setShowDaysError] = useState(false);
  const initialRange = initialTask?.type === 'period' ? initialTask.specificDays || [] : [];
  const [periodFrom, setPeriodFrom] = useState(initialRange[0] ?? 5);
  const [periodTo, setPeriodTo] = useState(initialRange[initialRange.length - 1] ?? 0);
  const [dueTime, setDueTime] = useState(() => normalizeDueTime(initialTask?.dueTime || draft?.dueTime) || '');
  const [reminderOffsets, setReminderOffsets] = useState(() =>
    normalizeReminderOffsets(initialTask?.reminderOffsets)
  );
  const [alarmMode, setAlarmMode] = useState(Boolean(initialTask?.alarmMode || draft?.alarmMode));
  const [autoSyncSource, setAutoSyncSource] = useState(() => normalizeSyncSource(initialTask?.autoSyncSource));
  const [autoSyncTargetMinutes, setAutoSyncTargetMinutes] = useState(() =>
    initialTask?.autoSyncTargetMinutes ? String(initialTask.autoSyncTargetMinutes) : ''
  );
  const [subTasks, setSubTasks] = useState(() => normalizeSubTasksList(initialTask?.subTasks));
  const [currentSubTask, setCurrentSubTask] = useState('');
  const [currentSubTaskTime, setCurrentSubTaskTime] = useState('');
  const [showNewSubTime, setShowNewSubTime] = useState(false);
  const [editingSubTimeId, setEditingSubTimeId] = useState(null);

  const [isShared, setIsShared] = useState(Boolean(initialTask?.isShared));
  const [selectedMembers, setSelectedMembers] = useState(() => {
    if (!initialTask) return [];
    const allShared = [...(initialTask.members || []), ...(initialTask.pendingMembers || [])];
    return allShared.filter((m) => m !== user?.uid);
  });

  const allUsers = useMemo(
    () => (knownUsers || []).filter((u) => u.uid !== user?.uid),
    [knownUsers, user?.uid]
  );

  const cleanDueTime = normalizeDueTime(dueTime);
  const hasAnySubTime = subTasks.some((st) => Boolean(normalizeDueTime(st.dueTime)));
  const activePresetId = getReminderPresetId(reminderOffsets);
  const reminderClockTimes = useMemo(
    () => (cleanDueTime ? computeReminderClockTimes(cleanDueTime, reminderOffsets) : []),
    [cleanDueTime, reminderOffsets]
  );

  const sectionCardSx = {
    p: { xs: 1.75, sm: 2 },
    borderRadius: '18px',
    bgcolor: 'background.surfaceVariant',
    border: '1px solid',
    borderColor: 'divider',
    display: 'flex',
    flexDirection: 'column',
    gap: 1.5,
  };

  const resetForm = () => {
    setEditingTaskId(null);
    setTitle('');
    setCategoryId(categories[0]?.id || '1');
    setType('daily');
    setTargetCount(1);
    setSpecificDays([]);
    setShowDaysError(false);
    setDueTime('');
    setReminderOffsets([...DEFAULT_REMINDER_OFFSETS]);
    setAlarmMode(false);
    setAutoSyncSource(null);
    setAutoSyncTargetMinutes('');
    setSubTasks([]);
    setCurrentSubTask('');
    setCurrentSubTaskTime('');
    setShowNewSubTime(false);
    setEditingSubTimeId(null);
    setIsShared(false);
    setSelectedMembers([]);
  };

  const handleToggleDay = (dayId) => {
    setShowDaysError(false);
    setSpecificDays((prev) =>
      prev.includes(dayId) ? prev.filter((d) => d !== dayId) : [...prev, dayId]
    );
  };

  // The subtask in the input field, or null when nothing was typed
  const buildTypedSubTask = () => {
    const trimmed = currentSubTask.trim();
    if (!trimmed) return null;
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: trimmed,
      completed: false,
      dueTime: normalizeDueTime(currentSubTaskTime) || '',
    };
  };

  const handleAddSubTask = () => {
    const typedSubTask = buildTypedSubTask();
    if (!typedSubTask) return;
    setSubTasks((prev) => [...prev, typedSubTask]);
    setCurrentSubTask('');
    setCurrentSubTaskTime('');
    setShowNewSubTime(false);
  };

  const ensureReminderPermission = () => {
    const needsNotifications = (Boolean(cleanDueTime) || hasAnySubTime) && reminderOffsets.length > 0;
    if (!needsNotifications) return;
    if (isNativeAndroid()) {
      requestNativeNotificationPermission();
    } else if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (type === 'specific-days' && specificDays.length === 0) {
      setShowDaysError(true);
      return;
    }

    const typedSubTask = buildTypedSubTask();
    const formattedSubTasks = [...subTasks, ...(typedSubTask ? [typedSubTask] : [])]
      .map((st) => ({
        id: st.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: (st.title || '').trim(),
        completed: Boolean(st.completed),
        ...(st.completedBy ? { completedBy: st.completedBy } : {}),
        dueTime: normalizeDueTime(st.dueTime),
      }))
      .filter((st) => st.title.length > 0);

    let newMembers = isShared && user ? [user.uid] : [];
    let newPendingMembers = [];

    if (editingTaskId && isShared) {
      const existingTask = tasks.find((t) => t.id === editingTaskId);
      if (existingTask) {
        newMembers = (existingTask.members || []).filter((m) => m === user?.uid || selectedMembers.includes(m));
        if (user && !newMembers.includes(user.uid)) newMembers.push(user.uid);
        newPendingMembers = selectedMembers.filter((m) => !(existingTask.members || []).includes(m));
      }
    } else if (isShared) {
      newPendingMembers = selectedMembers;
    }

    const taskPayload = {
      title: title.trim(),
      categoryId,
      type,
      targetCount: type === 'x-times' ? (parseInt(targetCount, 10) || 1) : (type === 'weekly' ? 1 : 0),
      specificDays: type === 'period' ? getWeekdayRange(periodFrom, periodTo) : specificDays,
      dueTime: cleanDueTime,
      reminderOffsets: normalizeReminderOffsets(reminderOffsets),
      alarmMode: Boolean(alarmMode),
      autoSyncSource: type !== 'general' ? normalizeSyncSource(autoSyncSource) : null,
      autoSyncTargetMinutes: type !== 'general' && autoSyncSource === 'reading' ? normalizeAutoSyncTargetMinutes(autoSyncTargetMinutes) : null,
      subTasks: formattedSubTasks,
      isShared,
      members: newMembers,
      pendingMembers: newPendingMembers,
    };

    ensureReminderPermission();

    if (editingTaskId) {
      updateTask(editingTaskId, taskPayload);
      if (typeof showSnackbar === 'function') showSnackbar('Aufgabe aktualisiert!');
    } else {
      addTask(taskPayload);
      if (typeof showSnackbar === 'function') showSnackbar('Aufgabe erstellt!');
    }

    resetForm();
    if (onClose) onClose();
  };

  const handleEdit = (task) => {
    setEditingTaskId(task.id);
    setTitle(task.title || '');
    setCategoryId(task.categoryId || categories[0]?.id || '1');
    setType(task.type || 'daily');
    setTargetCount(task.targetCount || 1);
    setSpecificDays(task.specificDays || []);
    if (task.type === 'period' && task.specificDays?.length) {
      setPeriodFrom(task.specificDays[0]);
      setPeriodTo(task.specificDays[task.specificDays.length - 1]);
    }
    setDueTime(normalizeDueTime(task.dueTime) || '');
    setReminderOffsets(normalizeReminderOffsets(task.reminderOffsets));
    setAlarmMode(Boolean(task.alarmMode));
    setAutoSyncSource(normalizeSyncSource(task.autoSyncSource));
    setAutoSyncTargetMinutes(task.autoSyncTargetMinutes ? String(task.autoSyncTargetMinutes) : '');
    setSubTasks(normalizeSubTasksList(task.subTasks));
    setCurrentSubTask('');
    setCurrentSubTaskTime('');
    setShowNewSubTime(false);
    setEditingSubTimeId(null);
    setIsShared(Boolean(task.isShared));
    const allShared = [...(task.members || []), ...(task.pendingMembers || [])];
    setSelectedMembers(allShared.filter((m) => m !== user?.uid));
    if (!isOverlay) window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    resetForm();
    if (onClose) onClose();
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, maxWidth: 800, mx: 'auto' }}>
      <Card
        sx={{
          p: { xs: 2.25, sm: 3 },
          borderRadius: isOverlay ? 0 : '24px',
          ...(isOverlay && {
            border: 'none',
            boxShadow: 'none',
            bgcolor: 'transparent',
          }),
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2.25 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, fontSize: { xs: '1.15rem', sm: '1.25rem' } }}>
            {editingTaskId ? 'Aufgabe bearbeiten' : 'Neue Aufgabe erstellen'}
          </Typography>
          {isOverlay && onClose && (
            <IconButton size="small" onClick={onClose} sx={{ color: 'text.secondary' }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          )}
        </Box>

        <form onSubmit={handleSubmit}>
          <Stack spacing={2}>
            {/* Basis-Section */}
            <Box sx={sectionCardSx}>
              <TextField
                label="Titel der Aufgabe"
                variant="outlined"
                fullWidth
                required
                size="small"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="z.B. Gym, Japanisch lernen..."
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '14px' } }}
              />

              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
                <TextField
                  select
                  label="Kategorie"
                  size="small"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  fullWidth
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '14px' } }}
                >
                  {categories.map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: c.color }} />
                        {c.name}
                      </Box>
                    </MenuItem>
                  ))}
                </TextField>

                <TextField
                  select
                  label="Aufgabentyp"
                  size="small"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  fullWidth
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '14px' } }}
                >
                  <MenuItem value="daily">Täglich</MenuItem>
                  <MenuItem value="weekly">Einmal pro Woche (Weekly)</MenuItem>
                  <MenuItem value="x-times">X-Mal pro Woche</MenuItem>
                  <MenuItem value="specific-days">An bestimmten Tagen</MenuItem>
                  <MenuItem value="period">Zeitraum (z. B. Fr bis So)</MenuItem>
                  <MenuItem value="general">Allgemeines To-Do</MenuItem>
                </TextField>
              </Box>

              {type === 'x-times' && (
                <TextField
                  label="Wie oft pro Woche?"
                  type="number"
                  size="small"
                  fullWidth
                  slotProps={{ htmlInput: { min: 1, max: 7 } }}
                  value={targetCount}
                  onChange={(e) => setTargetCount(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '14px' } }}
                />
              )}

              {type === 'period' && (
                <Box>
                  <Box sx={{ display: 'flex', gap: 1.25 }}>
                    {[['Von', periodFrom, setPeriodFrom], ['Bis', periodTo, setPeriodTo]].map(([label, value, setValue]) => (
                      <TextField
                        key={label}
                        select
                        label={label}
                        size="small"
                        fullWidth
                        value={value}
                        onChange={(e) => setValue(Number(e.target.value))}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '14px' } }}
                      >
                        {DAYS_OF_WEEK.map((day) => (
                          <MenuItem key={day.id} value={day.id}>{day.label}</MenuItem>
                        ))}
                      </TextField>
                    ))}
                  </Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.85 }}>
                    Häkchen bleiben über den Zeitraum stehen. Fertig sein muss die Aufgabe erst am letzten Tag.
                  </Typography>
                </Box>
              )}

              {type === 'specific-days' && (
                <Box>
                  <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ display: 'block', mb: 0.85 }}>
                    An welchen Tagen?
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                    {DAYS_OF_WEEK.map((day) => {
                      const active = specificDays.includes(day.id);
                      return (
                        <Box
                          key={day.id}
                          onClick={() => handleToggleDay(day.id)}
                          sx={{
                            px: 1.5,
                            py: 0.55,
                            borderRadius: 9999,
                            cursor: 'pointer',
                            userSelect: 'none',
                            fontSize: '0.78rem',
                            fontWeight: active ? 700 : 500,
                            bgcolor: active ? 'primary.main' : 'background.paper',
                            color: active ? 'primary.contrastText' : 'text.secondary',
                            border: '1px solid',
                            borderColor: active ? 'primary.main' : 'divider',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {day.label}
                        </Box>
                      );
                    })}
                  </Box>
                  {showDaysError && (
                    <Typography variant="caption" color="error" role="alert" sx={{ display: 'block', mt: 0.85, fontWeight: 600 }}>
                      Wähle mindestens einen Tag aus.
                    </Typography>
                  )}
                </Box>
              )}
            </Box>

            {type !== 'general' && (
              <Box sx={sectionCardSx}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                  <Typography variant="subtitle2" fontWeight={700} sx={{ fontSize: '0.88rem' }}>
                    Auto-Sync mit App
                  </Typography>
                  <Box
                    sx={{
                      px: 0.9,
                      py: 0.15,
                      borderRadius: 9999,
                      bgcolor: 'background.paper',
                      border: '1px solid',
                      borderColor: 'divider',
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      color: 'text.secondary',
                    }}
                  >
                    Optional
                  </Box>
                </Box>
                <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                  {[{ id: null, label: 'Aus' }, ...NIHONGO_SYNC_SOURCES].map((opt) => {
                    const active = (autoSyncSource || null) === opt.id;
                    return (
                      <Box
                        key={opt.id || 'none'}
                        onClick={() => {
                          setAutoSyncSource(opt.id);
                          if (!title.trim() && opt.id) {
                            const meta = getSyncSourceMeta(opt.id);
                            if (meta?.defaultTitle) setTitle(meta.defaultTitle);
                          }
                        }}
                        sx={{
                          px: 1.4,
                          py: 0.55,
                          borderRadius: 9999,
                          cursor: 'pointer',
                          userSelect: 'none',
                          fontSize: '0.78rem',
                          fontWeight: active ? 700 : 500,
                          bgcolor: active ? 'primary.main' : 'background.paper',
                          color: active ? 'primary.contrastText' : 'text.secondary',
                          border: '1px solid',
                          borderColor: active ? 'primary.main' : 'divider',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {opt.label}
                      </Box>
                    );
                  })}
                </Box>
                {autoSyncSource && autoSyncSource !== 'reading' && !nihongoSyncCode && (
                  <Typography variant="caption" color="warning.main" sx={{ fontSize: '0.74rem' }}>
                    Hinweis: Hinterlege noch deinen Sync-Code in den Einstellungen unter „App-Verknüpfungen“.
                  </Typography>
                )}
                {autoSyncSource === 'reading' && (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, mt: 0.5 }}>
                    <TextField
                      size="small"
                      type="number"
                      label="Minuten-Ziel (optional)"
                      placeholder={readingGoalMinutesPerDay ? `Standard: ${readingGoalMinutesPerDay} Min` : 'z. B. 20'}
                      inputProps={{ min: 1, max: 1440 }}
                      value={autoSyncTargetMinutes}
                      onChange={(e) => setAutoSyncTargetMinutes(e.target.value)}
                      sx={{ maxWidth: 240, '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '12px' } }}
                    />
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.74rem' }}>
                      {readingGoalMinutesPerDay
                        ? `Leer lassen = nutzt dein globales Lese-Tagesziel (${readingGoalMinutesPerDay} Min).`
                        : 'Leer lassen = erledigt sich nach jeder heute gespeicherten Lese-Session.'}
                    </Typography>
                  </Box>
                )}
              </Box>
            )}

            {/* Optional Time & 2x Reminder Section */}
            <Box sx={sectionCardSx}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <AccessTimeRoundedIcon sx={{ fontSize: 19, color: cleanDueTime ? 'primary.main' : 'text.secondary' }} />
                  <Typography variant="subtitle2" fontWeight={700} sx={{ fontSize: '0.88rem' }}>
                    Uhrzeit &amp; Erinnerung
                  </Typography>
                  <Box
                    sx={{
                      px: 0.9,
                      py: 0.15,
                      borderRadius: 9999,
                      bgcolor: 'background.paper',
                      border: '1px solid',
                      borderColor: 'divider',
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      color: 'text.secondary',
                    }}
                  >
                    Optional
                  </Box>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <TextField
                    type="time"
                    size="small"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                    slotProps={{ htmlInput: { 'aria-label': 'Fällig bis Uhrzeit' } }}
                    sx={{
                      width: 128,
                      '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '12px', fontSize: '0.84rem' },
                    }}
                  />
                  {dueTime && (
                    <Tooltip title="Uhrzeit entfernen">
                      <IconButton
                        size="small"
                        onClick={() => setDueTime('')}
                        sx={{ color: 'text.secondary', bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider' }}
                      >
                        <ClearIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    </Tooltip>
                  )}
                </Box>
              </Box>

              {/* Quick Time Presets */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                {QUICK_TIME_PRESETS.map((presetTime) => {
                  const selected = cleanDueTime === presetTime;
                  return (
                    <Box
                      key={presetTime}
                      onClick={() => setDueTime(selected ? '' : presetTime)}
                      sx={{
                        px: 1.25,
                        py: 0.4,
                        borderRadius: 9999,
                        cursor: 'pointer',
                        userSelect: 'none',
                        fontSize: '0.75rem',
                        fontWeight: selected ? 700 : 500,
                        fontVariantNumeric: 'tabular-nums',
                        bgcolor: selected
                          ? alpha(muiTheme.palette.primary.main, isDark ? 0.22 : 0.14)
                          : 'background.paper',
                        color: selected ? 'primary.main' : 'text.secondary',
                        border: '1px solid',
                        borderColor: selected ? 'primary.main' : 'divider',
                        transition: 'all 0.15s ease',
                        '&:hover': { borderColor: 'primary.main' },
                      }}
                    >
                      bis {presetTime}
                    </Box>
                  );
                })}
              </Box>

              {/* Reminder Preview & Spacing Presets */}
              <Collapse in={Boolean(cleanDueTime) || hasAnySubTime} timeout={180}>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, pt: 0.5 }}>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      px: 1.5,
                      py: 0.9,
                      borderRadius: '12px',
                      bgcolor: reminderOffsets.length > 0
                        ? alpha(muiTheme.palette.primary.main, isDark ? 0.14 : 0.08)
                        : 'background.paper',
                      border: '1px solid',
                      borderColor: reminderOffsets.length > 0
                        ? alpha(muiTheme.palette.primary.main, 0.28)
                        : 'divider',
                      color: reminderOffsets.length > 0 ? 'primary.main' : 'text.secondary',
                    }}
                  >
                    {reminderOffsets.length > 0 ? (
                      <NotificationsActiveOutlinedIcon sx={{ fontSize: 17, flexShrink: 0 }} />
                    ) : (
                      <NotificationsOffOutlinedIcon sx={{ fontSize: 17, flexShrink: 0 }} />
                    )}
                    <Typography variant="caption" fontWeight={600} sx={{ fontSize: '0.76rem', lineHeight: 1.35 }}>
                      {reminderOffsets.length === 0
                        ? 'Erinnerungen aus – nur Zeitanzeige'
                        : cleanDueTime
                          ? `${reminderClockTimes.length}× Erinnerung vorher: um ${reminderClockTimes.join(' & ')}`
                          : `Unteraufgaben erinnern je ${reminderOffsets.length}× vorher (${reminderOffsets.map(formatOffsetShort).join(' & ')})`}
                    </Typography>
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.65, flexWrap: 'wrap' }}>
                    {REMINDER_PRESETS.map((preset) => {
                      const active = activePresetId === preset.id;
                      return (
                        <Box
                          key={preset.id}
                          onClick={() => setReminderOffsets([...preset.offsets])}
                          sx={{
                            px: 1.2,
                            py: 0.4,
                            borderRadius: 9999,
                            cursor: 'pointer',
                            userSelect: 'none',
                            fontSize: '0.72rem',
                            fontWeight: active ? 700 : 500,
                            bgcolor: active
                              ? (preset.id === 'off'
                                ? 'background.paper'
                                : alpha(muiTheme.palette.primary.main, isDark ? 0.22 : 0.14))
                              : 'background.paper',
                            color: active
                              ? (preset.id === 'off' ? 'text.primary' : 'primary.main')
                              : 'text.secondary',
                            border: '1px solid',
                            borderColor: active
                              ? (preset.id === 'off' ? 'text.secondary' : 'primary.main')
                              : 'divider',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {preset.label}
                        </Box>
                      );
                    })}
                  </Box>

                  {reminderOffsets.length > 0 && (
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.5,
                        px: 1.5,
                        py: 0.9,
                        borderRadius: '12px',
                        bgcolor: alarmMode
                          ? alpha(muiTheme.palette.error.main, isDark ? 0.16 : 0.08)
                          : 'background.paper',
                        border: '1px solid',
                        borderColor: alarmMode
                          ? alpha(muiTheme.palette.error.main, 0.35)
                          : 'divider',
                        transition: 'all 0.18s ease',
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, minWidth: 0 }}>
                        <AlarmRoundedIcon
                          sx={{
                            fontSize: 19,
                            mt: 0.15,
                            flexShrink: 0,
                            color: alarmMode ? 'error.main' : 'text.secondary',
                          }}
                        />
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="caption" fontWeight={700} sx={{ display: 'block', fontSize: '0.78rem', color: alarmMode ? 'error.main' : 'text.primary' }}>
                            Wecker-Modus (Vollbild-Alarm)
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.69rem', lineHeight: 1.3 }}>
                            1. Erinnerung normal · letzte Erinnerung weckt auf Android als Vollbild-Wecker (mit Abhaken &amp; +10 Min).
                          </Typography>
                        </Box>
                      </Box>
                      <Switch
                        size="small"
                        color="error"
                        checked={alarmMode}
                        onChange={(e) => setAlarmMode(e.target.checked)}
                      />
                    </Box>
                  )}
                  {reminderOffsets.length > 0 && alarmMode && <AlarmAccessHint />}
                </Box>
              </Collapse>
            </Box>

            {/* Subtasks Section with optional per-subtask deadline */}
            <Box sx={sectionCardSx}>
              <Typography variant="subtitle2" fontWeight={700} sx={{ fontSize: '0.88rem' }}>
                Unteraufgaben (optional)
              </Typography>

              <Box sx={{ display: 'flex', gap: 0.85, alignItems: 'center', flexWrap: { xs: 'wrap', sm: 'nowrap' } }}>
                <TextField
                  variant="outlined"
                  size="small"
                  fullWidth
                  value={currentSubTask}
                  onChange={(e) => setCurrentSubTask(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSubTask();
                    }
                  }}
                  placeholder="Neuer Unterpunkt..."
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '14px' } }}
                />

                {showNewSubTime || currentSubTaskTime ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                    <TextField
                      type="time"
                      size="small"
                      value={currentSubTaskTime}
                      onChange={(e) => setCurrentSubTaskTime(e.target.value)}
                      slotProps={{ htmlInput: { 'aria-label': 'Unteraufgabe bis Uhrzeit' } }}
                      sx={{
                        width: 120,
                        '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '12px', fontSize: '0.82rem' },
                      }}
                    />
                    <IconButton
                      size="small"
                      onClick={() => {
                        setCurrentSubTaskTime('');
                        setShowNewSubTime(false);
                      }}
                      sx={{ color: 'text.secondary' }}
                    >
                      <ClearIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Box>
                ) : (
                  <Tooltip title="Optionale Uhrzeit für diesen Unterpunkt">
                    <IconButton
                      onClick={() => setShowNewSubTime(true)}
                      sx={{
                        bgcolor: 'background.paper',
                        border: '1px solid',
                        borderColor: 'divider',
                        color: 'text.secondary',
                        '&:hover': { color: 'primary.main', borderColor: 'primary.main' },
                      }}
                    >
                      <AccessTimeRoundedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                )}

                <Button
                  variant="contained"
                  onClick={handleAddSubTask}
                  sx={{ borderRadius: 9999, minWidth: 42, px: 1.5, height: 40, flexShrink: 0 }}
                >
                  <AddIcon fontSize="small" />
                </Button>
              </Box>

              {subTasks.length > 0 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.85 }}>
                  {subTasks.map((st) => {
                    const subTime = normalizeDueTime(st.dueTime);
                    const subReminderTimes = subTime ? computeReminderClockTimes(subTime, reminderOffsets) : [];
                    const isEditingTime = editingSubTimeId === st.id;

                    return (
                      <Box
                        key={st.id}
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1,
                          px: 1.35,
                          py: 0.75,
                          borderRadius: '12px',
                          bgcolor: 'background.paper',
                          border: '1px solid',
                          borderColor: 'divider',
                        }}
                      >
                        <Typography variant="body2" fontWeight={500} sx={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>
                          {st.title}
                        </Typography>

                        {isEditingTime ? (
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.35, flexShrink: 0 }}>
                            <TextField
                              type="time"
                              size="small"
                              autoFocus
                              value={st.dueTime || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSubTasks((prev) =>
                                  prev.map((item) => (item.id === st.id ? { ...item, dueTime: val } : item))
                                );
                              }}
                              onBlur={() => setEditingSubTimeId(null)}
                              sx={{
                                width: 112,
                                '& .MuiOutlinedInput-root': { borderRadius: '10px', fontSize: '0.78rem' },
                              }}
                            />
                          </Box>
                        ) : subTime ? (
                          <Tooltip
                            title={
                              subReminderTimes.length > 0
                                ? `Fällig bis ${subTime} · Erinnerung um ${subReminderTimes.join(' & ')}`
                                : `Fällig bis ${subTime} (Erinnerungen aus)`
                            }
                          >
                            <Box
                              onClick={() => setEditingSubTimeId(st.id)}
                              sx={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 0.45,
                                px: 0.9,
                                py: 0.25,
                                borderRadius: 9999,
                                cursor: 'pointer',
                                bgcolor: alpha(muiTheme.palette.primary.main, isDark ? 0.18 : 0.1),
                                color: 'primary.main',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                fontVariantNumeric: 'tabular-nums',
                                flexShrink: 0,
                              }}
                            >
                              <AccessTimeRoundedIcon sx={{ fontSize: 13 }} />
                              <span>bis {subTime}</span>
                              <ClearIcon
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSubTasks((prev) =>
                                    prev.map((item) => (item.id === st.id ? { ...item, dueTime: '' } : item))
                                  );
                                }}
                                sx={{ fontSize: 13, ml: 0.15, opacity: 0.75, '&:hover': { opacity: 1 } }}
                              />
                            </Box>
                          </Tooltip>
                        ) : (
                          <Tooltip title="Uhrzeit für Unterpunkt setzen">
                            <IconButton
                              size="small"
                              onClick={() => setEditingSubTimeId(st.id)}
                              sx={{ color: 'text.secondary', p: 0.5 }}
                            >
                              <AccessTimeRoundedIcon sx={{ fontSize: 17 }} />
                            </IconButton>
                          </Tooltip>
                        )}

                        <IconButton
                          size="small"
                          color="error"
                          onClick={() => setSubTasks((prev) => prev.filter((item) => item.id !== st.id))}
                          sx={{ p: 0.5 }}
                        >
                          <ClearIcon sx={{ fontSize: 17 }} />
                        </IconButton>
                      </Box>
                    );
                  })}
                </Box>
              )}
            </Box>

            {/* Shared Task Section */}
            {user && (
              <Box sx={sectionCardSx}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <PersonAddIcon fontSize="small" color="action" />
                    <Typography variant="subtitle2" fontWeight={700} sx={{ fontSize: '0.88rem' }}>
                      Aufgabe teilen
                    </Typography>
                  </Box>
                  <TextField
                    select
                    value={isShared ? 'shared' : 'private'}
                    onChange={(e) => {
                      setIsShared(e.target.value === 'shared');
                      if (e.target.value === 'private') setSelectedMembers([]);
                    }}
                    size="small"
                    sx={{
                      width: 150,
                      '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: '12px' },
                    }}
                  >
                    <MenuItem value="private">Privat</MenuItem>
                    <MenuItem value="shared">Geteilt</MenuItem>
                  </TextField>
                </Box>

                {isShared && (
                  <Stack spacing={1.25}>
                    {allUsers.length > 0 && (
                      <FormControl fullWidth size="small" sx={{ bgcolor: 'background.paper', borderRadius: '12px' }}>
                        <InputLabel>Nutzer auswählen</InputLabel>
                        <Select
                          multiple
                          value={selectedMembers}
                          onChange={(e) =>
                            setSelectedMembers(
                              typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value
                            )
                          }
                          input={<OutlinedInput label="Nutzer auswählen" />}
                          renderValue={(selected) => (
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                              {selected.map((value) => {
                                const usr = allUsers.find((u) => u.uid === value);
                                return <Chip key={value} label={usr ? usr.displayName : 'Unbekannter Nutzer'} size="small" />;
                              })}
                            </Box>
                          )}
                        >
                          {allUsers.map((u) => (
                            <MenuItem key={u.uid} value={u.uid}>
                              {u.displayName}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    )}
                    <InviteByEmail
                      buttonLabel="Hinzufügen"
                      onFound={(uid) => setSelectedMembers((prev) => (prev.includes(uid) ? prev : [...prev, uid]))}
                    />
                  </Stack>
                )}
              </Box>
            )}

            <Box sx={{ display: 'flex', gap: 1.5, pt: 0.5 }}>
              {editingTaskId && (
                <Button
                  variant="outlined"
                  size="large"
                  onClick={handleCancelEdit}
                  sx={{ borderRadius: '10px', px: 3 }}
                  fullWidth
                >
                  Abbrechen
                </Button>
              )}
              <Button
                type="submit"
                variant="contained"
                size="large"
                startIcon={editingTaskId ? <SaveIcon /> : <AddIcon />}
                sx={{ borderRadius: '10px', py: 1.25 }}
                fullWidth
              >
                {editingTaskId ? 'Aktualisieren' : 'Aufgabe erstellen'}
              </Button>
            </Box>
          </Stack>
        </form>
      </Card>

      {!isOverlay && (
        <Card sx={{ p: { xs: 2.25, sm: 3.5 }, borderRadius: '18px' }}>
          <Typography variant="h5" sx={{ mb: 2.5, fontWeight: 600 }}>
            Alle Aufgaben verwalten
          </Typography>
          {tasks.length === 0 ? (
            <Typography color="text.secondary">Keine Aufgaben vorhanden.</Typography>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {categories.map((cat) => {
                const catTasks = tasks.filter((t) => t.categoryId === cat.id);
                if (catTasks.length === 0) return null;

                return (
                  <Box key={cat.id}>
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 700, mb: 1.25, color: cat.color, display: 'flex', alignItems: 'center', gap: 1 }}
                    >
                      <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: cat.color }} />
                      {cat.name}
                    </Typography>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                      {catTasks.map((task) => {
                        const taskTime = normalizeDueTime(task.dueTime);
                        return (
                          <Box
                            key={task.id}
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 1.5,
                              px: 2,
                              py: 1.25,
                              bgcolor: 'background.surfaceVariant',
                              borderRadius: '14px',
                              borderLeft: `4px solid ${cat.color}`,
                            }}
                          >
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Typography fontWeight={700} variant="body2" sx={{ wordBreak: 'break-word' }}>
                                {task.title}
                              </Typography>
                              <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.75, mt: 0.35 }}>
                                <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                                  {task.type}
                                </Typography>
                                {taskTime && (
                                  <Box
                                    sx={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 0.35,
                                      px: 0.8,
                                      py: 0.1,
                                      borderRadius: 9999,
                                      bgcolor: alpha(muiTheme.palette.primary.main, isDark ? 0.18 : 0.1),
                                      color: 'primary.main',
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      fontVariantNumeric: 'tabular-nums',
                                    }}
                                  >
                                    <AccessTimeRoundedIcon sx={{ fontSize: 11 }} />
                                    bis {taskTime}
                                  </Box>
                                )}
                              </Box>
                            </Box>
                            <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0 }}>
                              <IconButton size="small" color="primary" onClick={() => handleEdit(task)}>
                                <EditIcon fontSize="small" />
                              </IconButton>
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => {
                                  if (window.confirm('Aufgabe wirklich endgültig löschen?')) {
                                    deleteTask(task.id);
                                    if (editingTaskId === task.id) handleCancelEdit();
                                  }
                                }}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </Box>
                          </Box>
                        );
                      })}
                    </Box>
                  </Box>
                );
              })}

              {(() => {
                const missingTasks = tasks.filter((t) => !categories.find((c) => c.id === t.categoryId));
                if (missingTasks.length === 0) return null;

                return (
                  <Box>
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 700, mb: 1.25, color: 'text.secondary', display: 'flex', alignItems: 'center', gap: 1 }}
                    >
                      <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: 'text.secondary' }} />
                      Ohne Kategorie
                    </Typography>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                      {missingTasks.map((task) => {
                        const taskTime = normalizeDueTime(task.dueTime);
                        return (
                          <Box
                            key={task.id}
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 1.5,
                              px: 2,
                              py: 1.25,
                              bgcolor: 'background.surfaceVariant',
                              borderRadius: '14px',
                              borderLeft: '4px solid gray',
                            }}
                          >
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Typography fontWeight={700} variant="body2" sx={{ wordBreak: 'break-word' }}>
                                {task.title}
                              </Typography>
                              <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.75, mt: 0.35 }}>
                                <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                                  {task.type}
                                </Typography>
                                {taskTime && (
                                  <Box
                                    sx={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 0.35,
                                      px: 0.8,
                                      py: 0.1,
                                      borderRadius: 9999,
                                      bgcolor: alpha(muiTheme.palette.primary.main, isDark ? 0.18 : 0.1),
                                      color: 'primary.main',
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      fontVariantNumeric: 'tabular-nums',
                                    }}
                                  >
                                    <AccessTimeRoundedIcon sx={{ fontSize: 11 }} />
                                    bis {taskTime}
                                  </Box>
                                )}
                              </Box>
                            </Box>
                            <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0 }}>
                              <IconButton size="small" color="primary" onClick={() => handleEdit(task)}>
                                <EditIcon fontSize="small" />
                              </IconButton>
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => {
                                  if (window.confirm('Aufgabe wirklich endgültig löschen?')) {
                                    deleteTask(task.id);
                                    if (editingTaskId === task.id) handleCancelEdit();
                                  }
                                }}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </Box>
                          </Box>
                        );
                      })}
                    </Box>
                  </Box>
                );
              })()}
            </Box>
          )}
        </Card>
      )}
    </Box>
  );
};

const TaskCreator = ({ initialEditTaskId = null, draft = null, onClose = null, isOverlay = false }) => {
  const { tasks } = useTaskContext();
  const initialTask = useMemo(
    () => (initialEditTaskId ? tasks.find((t) => t.id === initialEditTaskId) || null : null),
    [initialEditTaskId, tasks]
  );

  return (
    <TaskCreatorInner
      key={`${initialEditTaskId || 'create'}-${initialTask ? 'loaded' : 'new'}`}
      initialTask={initialTask}
      draft={draft}
      onClose={onClose}
      isOverlay={isOverlay}
    />
  );
};

export default TaskCreator;
