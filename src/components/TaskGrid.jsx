import { memo, useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useTaskContext } from '../context/TaskContext';
import { format, subDays, subHours, isSameWeek } from 'date-fns';
import { de } from 'date-fns/locale';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Box, Card, Typography, LinearProgress, IconButton, Button, Checkbox, Tooltip as MuiTooltip, Collapse, Select, MenuItem, Dialog, DialogContent, InputBase, Chip, Popover, TextField } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import LocalFireDepartmentIcon from '@mui/icons-material/LocalFireDepartment';
import CheckIcon from '@mui/icons-material/Check';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import GroupIcon from '@mui/icons-material/Group';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import AddIcon from '@mui/icons-material/Add';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import WifiOffIcon from '@mui/icons-material/WifiOff';
import CloseIcon from '@mui/icons-material/Close';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import AlarmRoundedIcon from '@mui/icons-material/AlarmRounded';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import ViewAgendaOutlinedIcon from '@mui/icons-material/ViewAgendaOutlined';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import ClearIcon from '@mui/icons-material/Clear';
import TaskCreator from './TaskCreator';
import { isNativeAndroid, requestNativeNotificationPermission, openExternalUrl } from '../utils/nativeBridge';
import {
  DEFAULT_REMINDER_OFFSETS,
  QUICK_TIME_PRESETS,
  normalizeDueTime,
  normalizeReminderOffsets,
  getTimeStatusForToday,
  getNextOpenSubTaskTime,
  computeReminderClockTimes,
} from '../utils/taskReminders';
import { getTaskCompletionRatioForDate, computeTaskConsistencyScore, computeSubTaskConsistencyScore } from '../utils/taskScoring';
import { normalizeSyncSource, evaluateSyncStatusForDate, evaluateReadingSyncForDate, getSyncSourceMeta } from '../utils/nihongoSync';

const formatLocalYmd = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const SortableTaskItem = memo(({ task, today, nowMs, isWrongDay, isEditMode, onEdit, onDelete, setGlobalEditMode, isCompact = false, designStyle = 'katalog', isLastInGroup = false }) => {
  const timerRef = useRef(null);
  const touchStartRef = useRef(null);
  const longPressedRef = useRef(false);
  const [swipeOffset, setSwipeOffset] = useState(0);

  const clearLongPress = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const resetTouchGesture = useCallback(() => {
    clearLongPress();
    touchStartRef.current = null;
    longPressedRef.current = false;
    setSwipeOffset(0);
  }, [clearLongPress]);

  useEffect(() => {
    const handleVisibilityReset = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        resetTouchGesture();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityReset);
    window.addEventListener('blur', resetTouchGesture);
    return () => {
      clearLongPress();
      document.removeEventListener('visibilitychange', handleVisibilityReset);
      window.removeEventListener('blur', resetTouchGesture);
    };
  }, [clearLongPress, resetTouchGesture]);

  const handlePointerDown = (e) => {
    if (isEditMode) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    longPressedRef.current = false;
    clearLongPress();
    timerRef.current = setTimeout(() => {
      longPressedRef.current = true;
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(40);
      setGlobalEditMode(true);
    }, 550);
  };

  const handlePointerUp = () => {
    clearLongPress();
  };

  const handlePointerLeave = (e) => {
    if (e.pointerType === 'mouse') {
      clearLongPress();
    }
  };

  const handleTouchStart = (e) => {
    if (isEditMode) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchMove = (e) => {
    if (!touchStartRef.current || isEditMode) return;
    const deltaX = e.touches[0].clientX - touchStartRef.current.x;
    const deltaY = e.touches[0].clientY - touchStartRef.current.y;
    if (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10) {
      clearLongPress();
    }
    // only if horizontal swipe is dominant
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 20) {
      setSwipeOffset(deltaX);
    }
  };

  const { toggleTaskCompletion, toggleSubTask, updateTask, categories, resetHour, nihongoDailyStatus, nihongoSyncCode, readingSessions, readingGoalMinutesPerDay, openAppTab } = useTaskContext();

  const handleTouchEnd = () => {
    clearLongPress();
    if (!touchStartRef.current || isEditMode) return;
    if (swipeOffset > 80) {
      // Swipe Right -> Complete
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([60, 40, 60]);
      toggleTaskCompletion(task.id);
    } else if (swipeOffset < -80) {
      // Swipe Left -> Edit
      onEdit(task);
    }
    setSwipeOffset(0);
    touchStartRef.current = null;
  };

  const [expanded, setExpanded] = useState(false);
  const hasValidCategory = categories.some(c => c.id === task.categoryId);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: !isEditMode });

  const dndTransform = CSS.Transform.toString(transform) || '';
  const style = {
    transform: dndTransform + (swipeOffset ? ` translateX(${swipeOffset}px)` : ''),
    transition: isDragging ? transition : (swipeOffset ? 'none' : 'transform 0.2s'),
    opacity: isDragging ? 0.5 : ((task.isCompleted || isWrongDay) ? 0.5 : 1),
    position: 'relative',
    zIndex: isDragging ? 999 : 1,
  };

  const isCompleted = task.type === 'general' ? (task.completedDates || []).length > 0 : (task.completedDates || []).includes(today);

  const totalSubTasksCount = task.subTasks.length;
  const completedSubTasksCount = task.subTasks.filter(st => st.completed).length;
  const allSubTasksCompleted = totalSubTasksCount === 0 || completedSubTasksCount === totalSubTasksCount;
  const progressPercentage = totalSubTasksCount > 0 ? Math.round((completedSubTasksCount / totalSubTasksCount) * 100) : 0;

  const daysMap = { 1: 'Mo', 2: 'Di', 3: 'Mi', 4: 'Do', 5: 'Fr', 6: 'Sa', 0: 'So' };
  const specificDaysString = task.type === 'specific-days' && task.specificDays
    ? task.specificDays.map(d => daysMap[d]).join(', ')
    : '';

  const completedByToday = task.isShared && task.completedByMap && task.completedByMap[today];

  const getXTimesCompletionsThisWeek = () => {
    if (task.type !== 'x-times' || !task.completedDates) return 0;
    const now = subHours(new Date(), resetHour || 3);
    return task.completedDates.filter(dateStr => {
      const [year, month, day] = dateStr.split('-');
      const date = new Date(year, month - 1, day);
      return isSameWeek(date, now, { weekStartsOn: 1 });
    }).length;
  };

  const getTypeLabel = () => {
    switch (task.type) {
      case 'daily': return 'Täglich';
      case 'weekly': return 'Einmal pro Woche';
      case 'x-times': {
        const count = getXTimesCompletionsThisWeek();
        return `${count}/${task.targetCount}x pro Woche`;
      }
      case 'specific-days': return 'Bestimmte Tage';
      case 'general': return 'Allgemeines To-Do';
      default: return task.type;
    }
  };

  const streak = useMemo(() => {
    if (task.type === 'general') return 0;
    const completedDates = task.completedDates || [];
    if (completedDates.length === 0) return 0;

    const completedSet = new Set(completedDates);
    let count = 0;
    const parts = String(today || '').split('-').map(Number);
    const now = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
    const todayStr = formatLocalYmd(now);
    const createdStr = task.createdAt ? formatLocalYmd(new Date(task.createdAt)) : null;

    if (task.type === 'daily' || task.type === 'specific-days') {
      let checkDate = now;
      const specificDays = Array.isArray(task.specificDays) ? task.specificDays : [];
      const isScheduled = (d) => {
        if (task.type === 'daily') return true;
        if (task.type === 'specific-days') return specificDays.includes(d.getDay());
        return false;
      };

      while (true) {
        const dateStr = formatLocalYmd(checkDate);
        const completed = completedSet.has(dateStr);
        const scheduled = isScheduled(checkDate);

        if (scheduled) {
          if (completed) {
            count++;
          } else {
            if (dateStr === todayStr) {
              // Grace period
            } else {
              break;
            }
          }
        } else {
          if (completed) {
            count++;
          }
        }

        checkDate = subDays(checkDate, 1);

        if (createdStr && formatLocalYmd(checkDate) < createdStr) {
          break;
        } else if (count > 3650) {
          break;
        }
      }
    } else if (task.type === 'weekly' || task.type === 'x-times') {
      const target = task.type === 'weekly' ? 1 : (task.targetCount || 1);
      const day = now.getDay();
      const diff = now.getDate() - day + (day === 0 ? -6 : 1);
      let currentMonday = new Date(now.getFullYear(), now.getMonth(), diff);
      currentMonday.setHours(0, 0, 0, 0);

      let isCurrentWeek = true;

      while (true) {
        let weekCount = 0;
        for (let i = 0; i < 7; i++) {
          const dStr = formatLocalYmd(
            new Date(currentMonday.getFullYear(), currentMonday.getMonth(), currentMonday.getDate() + i)
          );
          if (completedSet.has(dStr)) weekCount++;
        }

        if (weekCount >= target) {
          count++;
        } else {
          if (isCurrentWeek) {
            // Grace period: week is not over yet
          } else {
            break;
          }
        }

        isCurrentWeek = false;
        currentMonday = new Date(currentMonday.getFullYear(), currentMonday.getMonth(), currentMonday.getDate() - 7);

        if (createdStr) {
          const sundayStr = formatLocalYmd(
            new Date(currentMonday.getFullYear(), currentMonday.getMonth(), currentMonday.getDate() + 6)
          );
          if (sundayStr < createdStr) break;
        } else if (count > 520) {
          break;
        }
      }
    }
    return count;
  }, [task.type, task.completedDates, task.createdAt, task.specificDays, task.targetCount, today]);

  const { consistencyScore, tooltipDays } = useMemo(
    () => computeTaskConsistencyScore(task, today),
    [task, today]
  );

  const muiTheme = useTheme();
  const isDark = muiTheme.palette.mode === 'dark';

  const getTimeBadgeStyle = (state) => {
    if (state === 'overdue') {
      return {
        bgcolor: alpha(muiTheme.palette.error.main, isDark ? 0.18 : 0.1),
        color: 'error.main',
        borderColor: alpha(muiTheme.palette.error.main, 0.35),
      };
    }
    if (state === 'soon') {
      return {
        bgcolor: alpha(muiTheme.palette.warning.main, isDark ? 0.2 : 0.14),
        color: 'warning.main',
        borderColor: alpha(muiTheme.palette.warning.main, 0.38),
      };
    }
    if (state === 'done') {
      return {
        bgcolor: 'background.surfaceVariant',
        color: 'text.secondary',
        borderColor: 'divider',
      };
    }
    return {
      bgcolor: alpha(muiTheme.palette.primary.main, isDark ? 0.18 : 0.1),
      color: 'primary.main',
      borderColor: alpha(muiTheme.palette.primary.main, 0.3),
    };
  };

  const nowDate = new Date(nowMs);
  const reminderOffsets = normalizeReminderOffsets(task.reminderOffsets);
  const mainTimeStatus = getTimeStatusForToday(task.dueTime, isCompleted, nowDate, resetHour);
  const nextSubTime = !mainTimeStatus ? getNextOpenSubTaskTime(task, resetHour) : null;
  const subSummaryStatus = nextSubTime
    ? getTimeStatusForToday(nextSubTime.earliestDueTime, isCompleted, nowDate, resetHour)
    : null;

  const activeTimeDisplay = mainTimeStatus
    ? { time: mainTimeStatus.dueTime, status: mainTimeStatus, suffix: '' }
    : nextSubTime
      ? {
          time: nextSubTime.earliestDueTime,
          status: subSummaryStatus,
          suffix: nextSubTime.count > 1 ? ` · +${nextSubTime.count - 1}` : '',
        }
      : null;

  const headerTimePill = activeTimeDisplay ? (() => {
    const colors = getTimeBadgeStyle(activeTimeDisplay.status?.state);
    const remClockTimes = computeReminderClockTimes(activeTimeDisplay.time, reminderOffsets);
    const hasReminders = remClockTimes.length > 0 && activeTimeDisplay.status?.state !== 'done';
    const tooltipText = remClockTimes.length > 0
      ? `Fällig bis ${activeTimeDisplay.time} · Erinnerung um ${remClockTimes.join(' & ')}`
      : `Fällig bis ${activeTimeDisplay.time} (Erinnerungen aus)`;
    return (
      <MuiTooltip title={tooltipText}>
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.35,
            px: 0.85,
            py: 0.2,
            borderRadius: '8px',
            border: '1px solid',
            fontSize: '0.7rem',
            fontWeight: 600,
            lineHeight: 1.4,
            fontVariantNumeric: 'tabular-nums',
            flexShrink: 0,
            ...colors,
          }}
        >
          {hasReminders ? (
            <NotificationsActiveOutlinedIcon sx={{ fontSize: 12 }} />
          ) : (
            <AccessTimeRoundedIcon sx={{ fontSize: 12 }} />
          )}
          <span>bis {activeTimeDisplay.time}{activeTimeDisplay.suffix}</span>
        </Box>
      </MuiTooltip>
    );
  })() : null;

  const renderSubTaskScore = (st) => {
    const { consistencyScore: subScore, tooltipDays: subDays } = computeSubTaskConsistencyScore(task, st, today);
    if (subScore === null) return null;
    return (
      <MuiTooltip title={`Zuverlässigkeit dieses Unterpunkts (${subDays === 1 ? 'letzter Tag' : `letzte ${subDays} Tage`})`}>
        <Box
          component="span"
          sx={{
            flexShrink: 0,
            fontSize: '0.67rem',
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
            color: subScore >= 80 ? 'success.main' : (subScore >= 50 ? 'warning.main' : 'error.main'),
          }}
        >
          {subScore}%
        </Box>
      </MuiTooltip>
    );
  };

  const renderSubTimePill = (st) => {
    const subTime = normalizeDueTime(st?.dueTime);
    if (!subTime) return null;
    const subStatus = getTimeStatusForToday(subTime, st.completed || isCompleted, nowDate, resetHour);
    const colors = getTimeBadgeStyle(subStatus?.state);
    const remClockTimes = computeReminderClockTimes(subTime, reminderOffsets);
    const tooltipText = remClockTimes.length > 0
      ? `Fällig bis ${subTime} · Erinnerung um ${remClockTimes.join(' & ')}`
      : `Fällig bis ${subTime} (Erinnerungen aus)`;
    return (
      <MuiTooltip title={tooltipText}>
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.3,
            px: 0.75,
            py: 0.12,
            borderRadius: '8px',
            border: '1px solid',
            fontSize: '0.67rem',
            fontWeight: 600,
            lineHeight: 1.35,
            fontVariantNumeric: 'tabular-nums',
            flexShrink: 0,
            ...colors,
          }}
        >
          <AccessTimeRoundedIcon sx={{ fontSize: 11 }} />
          <span>bis {subTime}</span>
        </Box>
      </MuiTooltip>
    );
  };

  const swipeTint =
    swipeOffset > 30
      ? alpha(muiTheme.palette.success.main, isDark ? 0.16 : 0.08)
      : swipeOffset < -30
      ? alpha(muiTheme.palette.primary.main, isDark ? 0.16 : 0.08)
      : undefined;

  const isKatalog = !isCompact && designStyle === 'katalog';
  const isBuchhandlung = !isCompact && designStyle === 'buchhandlung';

  return (
    <Card 
      ref={setNodeRef} 
      className={isEditMode ? 'jiggle-mode' : ''}
      style={style} 
      elevation={0}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={resetTouchGesture}
      onContextMenu={(e) => e.preventDefault()}
      sx={{ 
        display: 'flex',
        flexDirection: 'column',
        overflow: 'visible',
        borderRadius: (isCompact || isDragging || isBuchhandlung) ? '14px' : 0,
        mb: isBuchhandlung ? 1 : 0,
        bgcolor: swipeTint || (isCompact || isDragging || isBuchhandlung ? 'background.paper' : 'transparent'),
        border: (isCompact || isDragging || isBuchhandlung) ? '1px solid' : 'none',
        borderBottom: (isCompact || isDragging || isBuchhandlung)
          ? undefined
          : ((isKatalog && isLastInGroup) ? 'none' : '1px solid'),
        borderColor: isDragging
          ? 'primary.main'
          : (swipeOffset > 30
            ? alpha(muiTheme.palette.success.main, 0.45)
            : (swipeOffset < -30
              ? alpha(muiTheme.palette.primary.main, 0.45)
              : 'divider')),
        borderLeft: isBuchhandlung && task.categoryColor && !isDragging ? '3.5px solid' : undefined,
        borderLeftColor: isBuchhandlung && task.categoryColor && !isDragging ? task.categoryColor : undefined,
        boxShadow: isDragging
          ? (isDark ? '0 12px 32px rgba(0,0,0,0.5)' : '0 12px 28px rgba(38,31,26,0.12)')
          : 'none',
        position: 'relative',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        WebkitTapHighlightColor: 'transparent',
        '& *': {
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          WebkitTapHighlightColor: 'transparent',
        },
        transition: isDragging
          ? undefined
          : 'box-shadow 0.2s ease, border-color 0.2s ease, transform 0.2s ease, background-color 0.2s ease',
        '&:hover': (!isEditMode && isCompact) ? {
          borderColor: alpha(muiTheme.palette.primary.main, 0.35),
        } : (!isEditMode ? {
          bgcolor: swipeTint || (isDark ? 'rgba(244,234,221,0.025)' : 'rgba(42,33,26,0.02)'),
        } : {}),
      }}
    >
      {/* Subtle category indicator dot/edge only in compact 2-column card mode */}
      {isCompact && task.categoryColor && (
        <Box
          sx={{
            position: 'absolute',
            left: 0,
            top: 12,
            bottom: 12,
            width: 3,
            borderRadius: '0 4px 4px 0',
            bgcolor: task.categoryColor,
            opacity: isCompleted ? 0.35 : 0.85,
            pointerEvents: 'none',
          }}
        />
      )}

      {isEditMode && (
        <Box 
          {...attributes} 
          {...listeners} 
          sx={{ position: 'absolute', inset: 0, zIndex: 5, cursor: 'grab', touchAction: 'none', borderRadius: '14px' }}
        />
      )}
      {isEditMode && (
        <IconButton 
          size="small" 
          color="error" 
          onClick={(e) => { e.stopPropagation(); onDelete(task); }} 
          sx={{
            position: 'absolute',
            top: -10,
            right: -10,
            width: 30,
            height: 30,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: isDark ? '0 4px 12px rgba(0,0,0,0.45)' : '0 2px 8px rgba(0,0,0,0.12)',
            '&:hover': { bgcolor: 'error.main', color: 'white', borderColor: 'error.main' },
            zIndex: 10,
          }}
        >
          <DeleteIcon sx={{ fontSize: 16 }} />
        </IconButton>
      )}
      {isEditMode && (
        <IconButton 
          size="small" 
          color="primary" 
          onClick={(e) => { e.stopPropagation(); onEdit(task); }} 
          sx={{
            position: 'absolute',
            top: -10,
            left: -10,
            width: 30,
            height: 30,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: isDark ? '0 4px 12px rgba(0,0,0,0.45)' : '0 2px 8px rgba(0,0,0,0.12)',
            '&:hover': { bgcolor: 'primary.main', color: 'white', borderColor: 'primary.main' },
            zIndex: 10,
          }}
        >
          <EditIcon sx={{ fontSize: 16 }} />
        </IconButton>
      )}

      <Box
        sx={{
          flexGrow: 1,
          px: isCompact ? { xs: 1.35, sm: 1.75 } : (isBuchhandlung ? 1.5 : (isKatalog ? 1.35 : 0.75)),
          py: isCompact ? { xs: 1.35, sm: 1.65 } : (isBuchhandlung ? 1.25 : (isKatalog ? 1.05 : 1.5)),
          display: 'flex',
          flexDirection: 'column',
          pointerEvents: isEditMode ? 'none' : 'auto',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: isCompact ? { xs: 0.75, sm: 1.15 } : 1.35 }}>
          {!isEditMode && (
            <Checkbox
              checked={isCompleted}
              onChange={() => {
                if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([60, 40, 60]);
                toggleTaskCompletion(task.id);
              }}
              disabled={!allSubTasksCompleted && task.subTasks.length > 0}
              icon={
                <Box
                  sx={{
                    width: isCompact ? 19 : 20,
                    height: isCompact ? 19 : 20,
                    borderRadius: isBuchhandlung ? '9999px' : (isKatalog ? '5px' : '6px'),
                    border: '1.5px solid',
                    borderColor: (!allSubTasksCompleted && task.subTasks.length > 0)
                      ? 'text.disabled'
                      : ((isKatalog || isBuchhandlung) && task.categoryColor ? task.categoryColor : 'primary.main'),
                    opacity: (!allSubTasksCompleted && task.subTasks.length > 0) ? 0.45 : 1,
                    transition: 'border-color 0.15s ease',
                  }}
                />
              }
              checkedIcon={
                <Box
                  sx={{
                    width: isCompact ? 19 : 20,
                    height: isCompact ? 19 : 20,
                    borderRadius: isBuchhandlung ? '9999px' : (isKatalog ? '5px' : '6px'),
                    border: '1.5px solid',
                    borderColor: 'success.main',
                    bgcolor: 'success.main',
                    color: isDark ? '#171412' : '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CheckIcon sx={{ fontSize: 14, strokeWidth: 2 }} />
                </Box>
              }
              sx={{
                p: 0.25,
                mt: 0.1,
                transition: 'transform 0.15s ease',
                '&:active': { transform: 'scale(0.88)' },
              }}
            />
          )}
          
          <Box
            sx={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
            onClick={() => {
              if (longPressedRef.current) {
                longPressedRef.current = false;
                return;
              }
              setExpanded(!expanded);
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1, flexWrap: isCompact ? 'wrap' : 'nowrap' }}>
              <Typography 
                variant="subtitle1" 
                sx={{ 
                  fontWeight: 600, 
                  fontSize: isCompact ? { xs: '0.84rem', sm: '0.95rem' } : '0.96rem',
                  lineHeight: 1.35,
                  textDecoration: isCompleted ? 'line-through' : 'none',
                  color: isCompleted ? 'text.secondary' : 'text.primary',
                  wordBreak: 'break-word',
                  flex: 1,
                  minWidth: 0,
                }}
              >
                {task.title}
              </Typography>
              {!isCompact && headerTimePill}
            </Box>

            {/* Editorial typographic metadata line */}
            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.65, mt: 0.55, fontSize: '0.76rem', color: 'text.secondary', lineHeight: 1.4 }}>
              {task.categoryColor && (
                <Box
                  component="span"
                  sx={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    bgcolor: task.categoryColor,
                    flexShrink: 0,
                    opacity: isCompleted ? 0.45 : 0.9,
                  }}
                />
              )}
              <Box component="span" sx={{ fontWeight: 500 }}>
                {getTypeLabel()}{specificDaysString ? ` · ${specificDaysString}` : ''}
              </Box>

              {streak > 0 && (
                <MuiTooltip title={`${streak} ${(task.type === 'weekly' || task.type === 'x-times') ? 'Wochen' : 'Tage'} in Folge!`}>
                  <Box
                    component="span"
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.25,
                      color: 'warning.main',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    · {streak} {(task.type === 'weekly' || task.type === 'x-times') ? 'Wo.' : 'Tage'}
                  </Box>
                </MuiTooltip>
              )}

              {consistencyScore !== null && (
                <MuiTooltip title={`Zuverlässigkeit der letzten ${tooltipDays} Tage${totalSubTasksCount > 0 ? ' (inkl. Unterpunkte)' : ''}`}>
                  <Box
                    component="span"
                    sx={{
                      color:
                        consistencyScore >= 80
                          ? 'success.main'
                          : (consistencyScore >= 50 ? 'warning.main' : 'error.main'),
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    · {consistencyScore}%
                  </Box>
                </MuiTooltip>
              )}

              {task.isShared && (
                <MuiTooltip title="Geteilte Aufgabe">
                  <Box
                    component="span"
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.35,
                      color: 'primary.main',
                      fontWeight: 500,
                    }}
                  >
                    · <GroupIcon sx={{ fontSize: 13 }} />
                    {completedByToday && isCompleted ? completedByToday : 'Geteilt'}
                  </Box>
                </MuiTooltip>
              )}

              {(() => {
                const autoSyncSource = task.type !== 'general' ? normalizeSyncSource(task.autoSyncSource) : null;
                if (!autoSyncSource) return null;
                if (autoSyncSource === 'reading') {
                  const readingStatus = evaluateReadingSyncForDate(readingSessions, today, {
                    targetMinutes: task.autoSyncTargetMinutes,
                    globalGoalMinutes: readingGoalMinutesPerDay,
                  });
                  const paletteKey = readingStatus.completed ? 'success' : 'primary';
                  return (
                    <MuiTooltip title={`${readingStatus.label} — tippen zum Lesen`}>
                      <Box
                        component="span"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAppTab('reading-speed');
                        }}
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          px: 0.9,
                          py: 0.15,
                          borderRadius: 9999,
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                          cursor: 'pointer',
                          color: `${paletteKey}.main`,
                          bgcolor: (t) => alpha(t.palette[paletteKey].main, t.palette.mode === 'dark' ? 0.18 : 0.12),
                          border: '1px solid',
                          borderColor: (t) => alpha(t.palette[paletteKey].main, 0.3),
                        }}
                      >
                        {readingStatus.shortLabel}
                      </Box>
                    </MuiTooltip>
                  );
                }
                const autoSyncMeta = getSyncSourceMeta(autoSyncSource);
                const autoSyncStatus = nihongoSyncCode
                  ? evaluateSyncStatusForDate(nihongoDailyStatus, autoSyncSource, today)
                  : null;
                const pillLabel = autoSyncStatus ? autoSyncStatus.shortLabel : 'Sync-Code fehlt';
                const tooltipTitle = autoSyncStatus
                  ? `${autoSyncStatus.label}${autoSyncMeta?.url ? ' — tippen zum Öffnen' : ''}`
                  : 'Bitte Sync-Code in den Einstellungen hinterlegen';
                const paletteKey = autoSyncStatus?.completed
                  ? 'success'
                  : (!nihongoSyncCode ? 'warning' : 'primary');
                return (
                  <MuiTooltip title={tooltipTitle}>
                    <Box
                      component="span"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (autoSyncMeta?.url) openExternalUrl(autoSyncMeta.url);
                      }}
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        px: 0.9,
                        py: 0.15,
                        borderRadius: 9999,
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        cursor: autoSyncMeta?.url ? 'pointer' : 'default',
                        color: `${paletteKey}.main`,
                        bgcolor: (t) => alpha(t.palette[paletteKey].main, t.palette.mode === 'dark' ? 0.18 : 0.12),
                        border: '1px solid',
                        borderColor: (t) => alpha(t.palette[paletteKey].main, 0.3),
                      }}
                    >
                      {pillLabel}
                    </Box>
                  </MuiTooltip>
                );
              })()}

              {isCompact && headerTimePill}
            </Box>

            {!hasValidCategory && categories.length > 0 && (
              <Box sx={{ mt: 1 }}>
                <Select
                  value=""
                  displayEmpty
                  size="small"
                  onChange={(e) => {
                    if (e.target.value) {
                      updateTask(task.id, { categoryId: e.target.value });
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                  sx={{ 
                    minWidth: 150, 
                    fontSize: '0.75rem', 
                    height: 28,
                    bgcolor: 'background.surfaceVariant',
                    borderRadius: '8px',
                    '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
                    '&:hover .MuiOutlinedInput-notchedOutline': { border: 'none' }
                  }}
                >
                  <MenuItem value="" disabled sx={{ fontSize: '0.75rem' }}>Kategorie zuweisen...</MenuItem>
                  {categories.map(c => (
                    <MenuItem key={c.id} value={c.id} sx={{ fontSize: '0.75rem' }}>{c.name}</MenuItem>
                  ))}
                </Select>
              </Box>
            )}

            {totalSubTasksCount > 0 && (
              <Box sx={{ mt: 1.15 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.45 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.72rem', fontWeight: 500 }}>
                    Teilaufgaben
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.72rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                    {completedSubTasksCount}/{totalSubTasksCount} · {progressPercentage}%
                  </Typography>
                </Box>
                <LinearProgress variant="determinate" value={progressPercentage} sx={{ height: 4, borderRadius: 9999 }} />
              </Box>
            )}
          </Box>
          
          {(task.subTasks.length > 0 || task.type !== 'general') && (
            <IconButton
              onClick={() => setExpanded(!expanded)}
              size="small"
              sx={{
                mt: -0.25,
                p: isCompact ? { xs: 0.25, sm: 0.5 } : 0.5,
                color: 'text.secondary',
                transform: (!isCompact && expanded) ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.22s ease, background-color 0.2s ease',
              }}
            >
              <ExpandMoreIcon fontSize="small" />
            </IconButton>
          )}
        </Box>

        {!isCompact && (task.subTasks.length > 0 || task.type !== 'general') && (
          <Collapse in={expanded} timeout={220}>
            <Box
              sx={{
                mt: 1.5,
                p: 1.5,
                borderRadius: '12px',
                bgcolor: 'background.surfaceVariant',
                display: 'flex',
                flexDirection: 'column',
                gap: 1.5,
              }}
            >
              {task.subTasks.length > 0 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                  {[...task.subTasks].sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1)).map(st => (
                    <Box
                      key={st.id}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        py: 0.35,
                        px: 0.5,
                        borderRadius: '8px',
                        '&:hover': {
                          bgcolor: isDark ? 'rgba(244,234,221,0.04)' : 'rgba(42,33,26,0.03)',
                        },
                      }}
                    >
                      <Checkbox
                        checked={st.completed}
                        onChange={() => {
                          if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([60, 40, 60]);
                          toggleSubTask(task.id, st.id);
                        }}
                        size="small"
                        icon={
                          <Box
                            sx={{
                              width: 17,
                              height: 17,
                              borderRadius: '5px',
                              border: '1.5px solid',
                              borderColor: 'primary.main',
                            }}
                          />
                        }
                        checkedIcon={
                          <Box
                            sx={{
                              width: 17,
                              height: 17,
                              borderRadius: '5px',
                              border: '1.5px solid',
                              borderColor: 'success.main',
                              bgcolor: 'success.main',
                              color: isDark ? '#171412' : '#FFFFFF',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <CheckIcon sx={{ fontSize: 12, strokeWidth: 2 }} />
                          </Box>
                        }
                        sx={{ p: 0.25 }}
                      />
                      <Typography 
                        variant="body2"
                        sx={{ 
                          flex: 1,
                          minWidth: 0,
                          fontSize: '0.84rem',
                          textDecoration: st.completed ? 'line-through' : 'none',
                          color: st.completed ? 'text.secondary' : 'text.primary',
                        }}
                      >
                        {st.title}
                        {st.completed && task.isShared && st.completedBy && (
                          <Typography component="span" variant="caption" sx={{ ml: 1, fontStyle: 'italic', color: 'text.secondary' }}>
                            (von {st.completedBy})
                          </Typography>
                        )}
                      </Typography>
                      {renderSubTimePill(st)}
                      {renderSubTaskScore(st)}
                    </Box>
                  ))}
                </Box>
              )}

              {task.type !== 'general' && (
                <Box>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: 'block', mb: 1, fontWeight: 600, fontSize: '0.7rem', letterSpacing: '0.04em', textTransform: 'uppercase' }}
                  >
                    Letzte 7 Tage
                  </Typography>
                  <Box 
                    sx={{ display: 'flex', justifyContent: 'space-between', gap: 0.5, overflowX: 'auto' }}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                  >
                    {[6, 5, 4, 3, 2, 1, 0].map(daysAgo => {
                      const baseDate = subHours(new Date(), resetHour || 3);
                      const d = subDays(baseDate, daysAgo);
                      const dateStr = format(d, 'yyyy-MM-dd');
                      const isDone = (task.completedDates || []).includes(dateStr);
                      const isScheduled = task.type !== 'specific-days' || (task.specificDays || []).includes(d.getDay());
                      const shortDay = format(d, 'EE', { locale: de });
                      const shortDate = format(d, 'dd.MM');
                      const isToday = daysAgo === 0;
                      return (
                        <Box 
                          key={dateStr}
                          onClick={() => {
                            if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([60, 40, 60]);
                            toggleTaskCompletion(task.id, dateStr);
                          }}
                          sx={{ 
                            display: 'flex', 
                            flexDirection: 'column', 
                            alignItems: 'center', 
                            minWidth: 36,
                            cursor: 'pointer',
                            '&:hover .day-circle': {
                              transform: 'scale(1.1)',
                            },
                          }}
                        >
                          <Typography
                            variant="caption"
                            sx={{
                              fontSize: '0.65rem',
                              fontWeight: isToday ? 700 : 500,
                              color: isToday ? 'primary.main' : 'text.secondary',
                            }}
                          >
                            {shortDay}
                          </Typography>
                          <Box 
                            className="day-circle"
                            sx={{ 
                              width: 30,
                              height: 30,
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              bgcolor: isDone
                                ? 'success.main'
                                : (!isScheduled ? 'transparent' : 'background.paper'),
                              color: isDone ? (isDark ? '#171412' : '#FFFFFF') : 'text.disabled',
                              border: (!isScheduled && !isDone) ? 'none' : '1.5px solid',
                              borderColor: isDone
                                ? 'success.main'
                                : (isToday ? 'primary.main' : 'divider'),
                              my: 0.5,
                              transition: 'transform 0.15s ease, background-color 0.2s ease',
                            }}
                          >
                            {isDone ? (
                              <CheckIcon sx={{ fontSize: 16, strokeWidth: 2 }} />
                            ) : (!isScheduled ? (
                              <Box sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: 'divider' }} />
                            ) : null)}
                          </Box>
                          <Typography variant="caption" sx={{ fontSize: '0.62rem', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                            {shortDate}
                          </Typography>
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
              )}
            </Box>
          </Collapse>
        )}

        {isCompact && (
          <Dialog
            open={expanded}
            onClose={() => setExpanded(false)}
            maxWidth="xs"
            fullWidth
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
          >
            <DialogContent sx={{ p: 2.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25, mb: 1.5 }}>
                <Checkbox
                  checked={isCompleted}
                  onChange={() => {
                    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([60, 40, 60]);
                    toggleTaskCompletion(task.id);
                  }}
                  disabled={!allSubTasksCompleted && task.subTasks.length > 0}
                  icon={
                    <Box
                      sx={{
                        width: 21,
                        height: 21,
                        borderRadius: '6px',
                        border: '1.5px solid',
                        borderColor: (!allSubTasksCompleted && task.subTasks.length > 0) ? 'text.disabled' : 'primary.main',
                        opacity: (!allSubTasksCompleted && task.subTasks.length > 0) ? 0.45 : 1,
                      }}
                    />
                  }
                  checkedIcon={
                    <Box
                      sx={{
                        width: 21,
                        height: 21,
                        borderRadius: '6px',
                        border: '1.5px solid',
                        borderColor: 'success.main',
                        bgcolor: 'success.main',
                        color: isDark ? '#171412' : '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <CheckIcon sx={{ fontSize: 15, strokeWidth: 2 }} />
                    </Box>
                  }
                  sx={{ p: 0.25, mt: 0.1 }}
                />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    {task.categoryColor && (
                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: task.categoryColor, flexShrink: 0 }} />
                    )}
                    <Typography
                      variant="subtitle1"
                      sx={{
                        fontWeight: 700,
                        fontSize: '1.05rem',
                        lineHeight: 1.3,
                        textDecoration: isCompleted ? 'line-through' : 'none',
                        color: isCompleted ? 'text.secondary' : 'text.primary',
                        wordBreak: 'break-word',
                      }}
                    >
                      {task.title}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
                    <Box
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        px: 1,
                        py: 0.2,
                        borderRadius: '8px',
                        bgcolor: 'background.surfaceVariant',
                        color: 'text.secondary',
                        fontSize: '0.72rem',
                        fontWeight: 500,
                      }}
                    >
                      {getTypeLabel()}{specificDaysString ? ` · ${specificDaysString}` : ''}
                    </Box>
                    {streak > 0 && (
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.25,
                          px: 0.9,
                          py: 0.2,
                          borderRadius: '8px',
                          bgcolor: alpha(muiTheme.palette.warning.main, isDark ? 0.18 : 0.14),
                          color: 'warning.main',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                        }}
                      >
                        <LocalFireDepartmentIcon sx={{ fontSize: 13 }} />
                        {streak}
                      </Box>
                    )}
                    {consistencyScore !== null && (
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          px: 0.9,
                          py: 0.2,
                          borderRadius: '8px',
                          bgcolor: alpha(
                            consistencyScore >= 80
                              ? muiTheme.palette.success.main
                              : (consistencyScore >= 50 ? muiTheme.palette.warning.main : muiTheme.palette.error.main),
                            isDark ? 0.16 : 0.12
                          ),
                          color:
                            consistencyScore >= 80
                              ? 'success.main'
                              : (consistencyScore >= 50 ? 'warning.main' : 'error.main'),
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {consistencyScore}%
                      </Box>
                    )}
                    {headerTimePill}
                  </Box>
                </Box>
                <IconButton size="small" onClick={() => setExpanded(false)} sx={{ color: 'text.secondary', mt: -0.5, mr: -0.5 }}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Box>

              {totalSubTasksCount > 0 && (
                <Box sx={{ mb: 1.5 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.74rem', fontWeight: 500 }}>
                      Teilaufgaben
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.74rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      {completedSubTasksCount}/{totalSubTasksCount} · {progressPercentage}%
                    </Typography>
                  </Box>
                  <LinearProgress variant="determinate" value={progressPercentage} sx={{ height: 4, borderRadius: 9999 }} />
                </Box>
              )}

              {(task.subTasks.length > 0 || task.type !== 'general') && (
                <Box
                  sx={{
                    p: 1.5,
                    borderRadius: '14px',
                    bgcolor: 'background.surfaceVariant',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1.5,
                  }}
                >
                  {task.subTasks.length > 0 && (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                      {[...task.subTasks].sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1)).map(st => (
                        <Box
                          key={st.id}
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1,
                            py: 0.35,
                            px: 0.5,
                            borderRadius: '8px',
                          }}
                        >
                          <Checkbox
                            checked={st.completed}
                            onChange={() => {
                              if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([60, 40, 60]);
                              toggleSubTask(task.id, st.id);
                            }}
                            size="small"
                            icon={
                              <Box
                                sx={{
                                  width: 17,
                                  height: 17,
                                  borderRadius: '5px',
                                  border: '1.5px solid',
                                  borderColor: 'primary.main',
                                }}
                              />
                            }
                            checkedIcon={
                              <Box
                                sx={{
                                  width: 17,
                                  height: 17,
                                  borderRadius: '5px',
                                  border: '1.5px solid',
                                  borderColor: 'success.main',
                                  bgcolor: 'success.main',
                                  color: isDark ? '#171412' : '#FFFFFF',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <CheckIcon sx={{ fontSize: 12, strokeWidth: 2 }} />
                              </Box>
                            }
                            sx={{ p: 0.25 }}
                          />
                          <Typography
                            variant="body2"
                            sx={{
                              flex: 1,
                              minWidth: 0,
                              fontSize: '0.86rem',
                              textDecoration: st.completed ? 'line-through' : 'none',
                              color: st.completed ? 'text.secondary' : 'text.primary',
                            }}
                          >
                            {st.title}
                            {st.completed && task.isShared && st.completedBy && (
                              <Typography component="span" variant="caption" sx={{ ml: 1, fontStyle: 'italic', color: 'text.secondary' }}>
                                (von {st.completedBy})
                              </Typography>
                            )}
                          </Typography>
                          {renderSubTimePill(st)}
                          {renderSubTaskScore(st)}
                        </Box>
                      ))}
                    </Box>
                  )}

                  {task.type !== 'general' && (
                    <Box>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: 'block', mb: 1, fontWeight: 600, fontSize: '0.7rem', letterSpacing: '0.04em', textTransform: 'uppercase' }}
                      >
                        Letzte 7 Tage
                      </Typography>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 0.5, overflowX: 'auto' }}>
                        {[6, 5, 4, 3, 2, 1, 0].map(daysAgo => {
                          const baseDate = subHours(new Date(), resetHour || 3);
                          const d = subDays(baseDate, daysAgo);
                          const dateStr = format(d, 'yyyy-MM-dd');
                          const isDone = (task.completedDates || []).includes(dateStr);
                          const isScheduled = task.type !== 'specific-days' || (task.specificDays || []).includes(d.getDay());
                          const shortDay = format(d, 'EE', { locale: de });
                          const shortDate = format(d, 'dd.MM');
                          const isToday = daysAgo === 0;
                          return (
                            <Box
                              key={dateStr}
                              onClick={() => {
                                if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([60, 40, 60]);
                                toggleTaskCompletion(task.id, dateStr);
                              }}
                              sx={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                minWidth: 36,
                                cursor: 'pointer',
                                '&:hover .day-circle': { transform: 'scale(1.1)' },
                              }}
                            >
                              <Typography
                                variant="caption"
                                sx={{
                                  fontSize: '0.65rem',
                                  fontWeight: isToday ? 700 : 500,
                                  color: isToday ? 'primary.main' : 'text.secondary',
                                }}
                              >
                                {shortDay}
                              </Typography>
                              <Box
                                className="day-circle"
                                sx={{
                                  width: 30,
                                  height: 30,
                                  borderRadius: '50%',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  bgcolor: isDone
                                    ? 'success.main'
                                    : (!isScheduled ? 'transparent' : 'background.paper'),
                                  color: isDone ? (isDark ? '#171412' : '#FFFFFF') : 'text.disabled',
                                  border: (!isScheduled && !isDone) ? 'none' : '1.5px solid',
                                  borderColor: isDone
                                    ? 'success.main'
                                    : (isToday ? 'primary.main' : 'divider'),
                                  my: 0.5,
                                  transition: 'transform 0.15s ease, background-color 0.2s ease',
                                }}
                              >
                                {isDone ? (
                                  <CheckIcon sx={{ fontSize: 16, strokeWidth: 2 }} />
                                ) : (!isScheduled ? (
                                  <Box sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: 'divider' }} />
                                ) : null)}
                              </Box>
                              <Typography variant="caption" sx={{ fontSize: '0.62rem', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                                {shortDate}
                              </Typography>
                            </Box>
                          );
                        })}
                      </Box>
                    </Box>
                  )}
                </Box>
              )}

              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, mt: 2 }}>
                <Button
                  size="small"
                  startIcon={<EditIcon fontSize="small" />}
                  onClick={() => {
                    setExpanded(false);
                    onEdit(task);
                  }}
                  sx={{ borderRadius: 9999, color: 'text.secondary', px: 1.5 }}
                >
                  Bearbeiten
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => setExpanded(false)}
                  sx={{ borderRadius: 9999, px: 2, borderColor: 'divider', color: 'text.primary' }}
                >
                  Schließen
                </Button>
              </Box>
            </DialogContent>
          </Dialog>
        )}
      </Box>
    </Card>
  );
});

const TaskGrid = () => {
  const { tasks, categories, getTodayDateString, reorderTasks, reorderCategories, resetHour, addTask, deleteTask, toggleTaskCompletion, toggleSubTask, vacationMode, taskColumns, designStyle } = useTaskContext();
  const currentDesign = designStyle || 'katalog';
  const [showCompleted, setShowCompleted] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [quickAddText, setQuickAddText] = useState('');
  const [quickAddTime, setQuickAddTime] = useState('');
  const [quickAddAlarmMode, setQuickAddAlarmMode] = useState(false);
  const [quickTimeAnchor, setQuickTimeAnchor] = useState(null);
  const lastNowSyncRef = useRef(nowMs);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const syncStateOnResume = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        setIsEditMode(false);
        setQuickTimeAnchor(null);
        return;
      }
      if (typeof navigator !== 'undefined') {
        const online = navigator.onLine;
        setIsOnline((prev) => (prev === online ? prev : online));
      }
      const now = Date.now();
      if (now - lastNowSyncRef.current >= 15000) {
        lastNowSyncRef.current = now;
        setNowMs(now);
      }
    };
    const intervalId = setInterval(() => {
      const now = Date.now();
      lastNowSyncRef.current = now;
      setNowMs(now);
    }, 60000);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', syncStateOnResume);
    document.addEventListener('visibilitychange', syncStateOnResume);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', syncStateOnResume);
      document.removeEventListener('visibilitychange', syncStateOnResume);
    };
  }, []);

  const displayGroups = categories.map(cat => ({
    id: cat.id,
    label: cat.name,
    color: cat.color
  }));

  displayGroups.push({ id: 'uncategorized', label: 'Ohne Kategorie', color: 'text.secondary' });

  const today = getTodayDateString();
  const dayOfWeek = subHours(new Date(), resetHour || 3).getDay();

  const [collapsedCategories, setCollapsedCategories] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('collapsedCategories')) || {};
    } catch {
      return {};
    }
  });

  const toggleCategory = (groupId) => {
    setCollapsedCategories(prev => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      localStorage.setItem('collapsedCategories', JSON.stringify(next));
      return next;
    });
  };

  const { activeTasks, doneTasks } = useMemo(() => {
    const mappedTasks = tasks.map(t => {
      const cat = categories.find(c => c.id === t.categoryId);
      const isWrongDay = t.type === 'specific-days' && !(t.specificDays || []).includes(dayOfWeek);
      const isCompletedToday = (t.completedDates || []).includes(today) || (t.isShared && t.completedByMap && t.completedByMap[today]);
      return { ...t, categoryColor: cat ? cat.color : undefined, isWrongDay, isCompletedToday };
    });

    const active = mappedTasks
      .filter(t => !t.isWrongDay && !t.isCompletedToday)
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    const done = mappedTasks
      .filter(t => !(t.type === 'general' && (t.completedDates || []).length > 0) && t.isCompletedToday)
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    return { activeTasks: active, doneTasks: done };
  }, [tasks, categories, today, dayOfWeek]);

  const [taskSortMode, setTaskSortMode] = useState(() => {
    try {
      const saved = localStorage.getItem('task_sort_mode');
      return saved === 'schedule' ? 'schedule' : 'groups';
    } catch {
      return 'groups';
    }
  });

  const handleSetTaskSortMode = useCallback((mode) => {
    const next = mode === 'schedule' ? 'schedule' : 'groups';
    setTaskSortMode(next);
    try {
      localStorage.setItem('task_sort_mode', next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const scheduleSections = useMemo(() => {
    const nowDate = new Date(nowMs);
    const overdue = [];
    const timed = [];
    const untimed = [];

    activeTasks.forEach((task) => {
      const candidates = [];
      if (task.dueTime) {
        const st = getTimeStatusForToday(task.dueTime, false, nowDate, resetHour || 3);
        if (st) candidates.push(st);
      }
      if (Array.isArray(task.subTasks)) {
        task.subTasks.forEach((sub) => {
          if (!sub || sub.completed || !sub.dueTime) return;
          const st = getTimeStatusForToday(sub.dueTime, false, nowDate, resetHour || 3);
          if (st) candidates.push(st);
        });
      }

      if (candidates.length === 0) {
        untimed.push({ task, status: null });
        return;
      }

      candidates.sort((a, b) => a.minutesLeft - b.minutesLeft);
      const earliest = candidates[0];
      if (earliest.state === 'overdue') {
        overdue.push({ task, status: earliest });
      } else {
        timed.push({ task, status: earliest });
      }
    });

    overdue.sort((a, b) => a.status.minutesLeft - b.status.minutesLeft);
    timed.sort((a, b) => a.status.minutesLeft - b.status.minutesLeft);
    untimed.sort((a, b) => (a.task.order || 0) - (b.task.order || 0));

    return [
      { id: 'schedule-overdue', label: 'Überfällig', color: '#E07A70', items: overdue },
      { id: 'schedule-timed', label: 'Nach Uhrzeit', color: '#D9825B', items: timed },
      { id: 'schedule-untimed', label: 'Ohne Uhrzeit', color: '#A89D93', items: untimed },
    ].filter((sec) => sec.items.length > 0);
  }, [activeTasks, nowMs, resetHour]);

  const { totalTasks, completedTasks, partialProgressSum, hasPartialCredit } = useMemo(() => {
    const allForToday = tasks.filter(
      t => (t.type !== 'general' || t.isShared) && t.type !== 'weekly' && t.type !== 'x-times' && (t.type !== 'specific-days' || (t.specificDays && t.specificDays.includes(dayOfWeek)))
    );
    let doneCount = 0;
    let progressSum = 0;
    allForToday.forEach((t) => {
      const ratio = getTaskCompletionRatioForDate(t, today, today);
      progressSum += ratio;
      if (ratio >= 1) doneCount += 1;
    });
    return {
      totalTasks: allForToday.length,
      completedTasks: doneCount,
      partialProgressSum: progressSum,
      hasPartialCredit: progressSum > doneCount,
    };
  }, [tasks, today, dayOfWeek]);

  const progressPercent = totalTasks === 0
    ? 0
    : (completedTasks === totalTasks ? 100 : Math.min(99, Math.round((partialProgressSum / totalTasks) * 100)));

  const { perfectDays, allPerfect } = useMemo(() => {
    const parts = String(today || '').split('-').map(Number);
    const baseDate = parts.length === 3
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
    const createdById = new Map();
    tasks.forEach(t => {
      if (t.createdAt) {
        const parsed = new Date(t.createdAt);
        if (!Number.isNaN(parsed.getTime())) {
          createdById.set(t.id, formatLocalYmd(parsed));
        }
      }
    });

    const days = [6, 5, 4, 3, 2, 1, 0].map(daysAgo => {
      const d = subDays(baseDate, daysAgo);
      const dateStr = formatLocalYmd(d);
      const dayLabel = format(d, 'EE', { locale: de }).replace('.', '');
      const dow = d.getDay();

      const trackable = tasks.filter(t => {
        if ((!t.isShared && t.type === 'general') || t.type === 'weekly' || t.type === 'x-times') return false;
        const createdStr = createdById.get(t.id);
        if (createdStr && dateStr < createdStr) return false;
        if (t.type === 'specific-days' && t.specificDays && !t.specificDays.includes(dow)) return false;
        return true;
      });

      if (trackable.length === 0) return { dateStr, dayLabel, perfect: false };
      const isPerfect = trackable.every(
        t => (t.completedDates || []).includes(dateStr) || (t.isShared && t.completedByMap && t.completedByMap[dateStr])
      );
      return { dateStr, dayLabel, perfect: isPerfect };
    });

    return { perfectDays: days, allPerfect: days.every(d => d.perfect) };
  }, [tasks, today]);

  const { monthScore, badgeInfo } = useMemo(() => {
    let possibleCompletions = 0;
    let actualCompletions = 0;
    const parts = String(today || '').split('-').map(Number);
    const baseDate = parts.length === 3
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();

    const trackableBase = tasks
      .filter(t => !(!t.isShared && t.type === 'general') && t.type !== 'weekly' && t.type !== 'x-times')
      .map(t => {
        let createdStr = null;
        if (t.createdAt) {
          const parsed = new Date(t.createdAt);
          if (!Number.isNaN(parsed.getTime())) {
            createdStr = formatLocalYmd(parsed);
          }
        }
        return {
          task: t,
          createdStr,
        };
      });

    for (let i = 0; i < 30; i++) {
      const d = subDays(baseDate, i);
      const dateStr = formatLocalYmd(d);
      const dow = d.getDay();

      trackableBase.forEach(({ task: t, createdStr }) => {
        if (createdStr && dateStr < createdStr) return;
        if (t.type === 'specific-days' && t.specificDays && !t.specificDays.includes(dow)) return;
        possibleCompletions++;
        actualCompletions += getTaskCompletionRatioForDate(t, dateStr, today);
      });
    }

    if (possibleCompletions === 0) {
      return { monthScore: null, badgeInfo: null };
    }
    const score = Math.round((actualCompletions / possibleCompletions) * 100);
    let badge;
    if (score >= 90) badge = { label: 'S-Tier', color: '#ffd700', icon: '🌟' };
    else if (score >= 75) badge = { label: 'Gold', color: '#ffb347', icon: '🏆' };
    else if (score >= 50) badge = { label: 'Silber', color: '#c0c0c0', icon: '🥈' };
    else badge = { label: 'Bronze', color: '#cd7f32', icon: '🥉' };

    return { monthScore: score, badgeInfo: badge };
  }, [tasks, today]);

  const handleEditTask = useCallback((t) => setTaskToEdit(t), []);
  const handleDeleteTask = useCallback((t) => {
    if (window.confirm(`Möchtest du die Aufgabe "${t.title}" wirklich löschen?`)) {
      deleteTask(t.id);
    }
  }, [deleteTask]);

  const [historyModalOpen, setHistoryModalOpen] = useState(false);

  const getHistoricalMonths = () => {
    const history = [];
    const baseDate = subHours(new Date(), resetHour || 3);
    const currentYear = baseDate.getFullYear();
    const currentMonth = baseDate.getMonth();

    for (let i = 0; i < 12; i++) {
      let m = currentMonth - i;
      let y = currentYear;
      if (m < 0) {
        m += 12;
        y -= 1;
      }

      const daysInMonth = new Date(y, m + 1, 0).getDate();
      let possibleCompletions = 0;
      let actualCompletions = 0;

      for (let day = 1; day <= daysInMonth; day++) {
        const d = new Date(y, m, day);
        if (d > baseDate) continue;

        const dateStr = formatLocalYmd(d);
        const dow = d.getDay();

        const trackable = tasks.filter(t => {
          if ((!t.isShared && t.type === 'general') || t.type === 'weekly' || t.type === 'x-times') return false;
          if (t.createdAt && dateStr < formatLocalYmd(new Date(t.createdAt))) return false;
          if (t.type === 'specific-days' && t.specificDays && !t.specificDays.includes(dow)) return false;
          return true;
        });

        possibleCompletions += trackable.length;
        trackable.forEach(t => {
          actualCompletions += getTaskCompletionRatioForDate(t, dateStr, today);
        });
      }

      if (possibleCompletions > 0) {
        const score = Math.round((actualCompletions / possibleCompletions) * 100);
        let badge = { label: 'Bronze', color: '#cd7f32', icon: '🥉' };
        if (score >= 90) badge = { label: 'S-Tier', color: '#ffd700', icon: '🌟' };
        else if (score >= 75) badge = { label: 'Gold', color: '#ffb347', icon: '🏆' };
        else if (score >= 50) badge = { label: 'Silber', color: '#c0c0c0', icon: '🥈' };

        history.push({
          id: `${y}-${m}`,
          monthName: format(new Date(y, m, 1), 'MMMM yyyy', { locale: de }),
          score,
          badge
        });
      }
    }
    return history;
  };
  const [dismissedFocusState, setDismissedFocusState] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('dismissed_focus_items') || 'null');
      if (saved && saved.date && Array.isArray(saved.keys)) {
        return { date: saved.date, keys: saved.keys };
      }
    } catch {
      // ignore storage errors
    }
    return { date: '', keys: [] };
  });

  const dismissedFocusKeys = useMemo(
    () => (dismissedFocusState.date === today ? dismissedFocusState.keys : []),
    [dismissedFocusState, today]
  );

  const dismissFocusItem = useCallback((key) => {
    setDismissedFocusState((prev) => {
      const currentKeys = prev.date === today ? prev.keys : [];
      if (currentKeys.includes(key)) return prev;
      const next = { date: today, keys: [...currentKeys, key] };
      try {
        localStorage.setItem('dismissed_focus_items', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [today]);

  const urgentFocusItems = useMemo(() => {
    if (vacationMode) return [];
    const nowDate = new Date(nowMs);
    const items = [];
    tasks.forEach((t) => {
      if (!t || t.isPaused) return;
      if (t.type === 'specific-days' && Array.isArray(t.specificDays) && !t.specificDays.includes(dayOfWeek)) {
        return;
      }
      const isMainDone = t.type === 'general'
        ? (t.completedDates || []).length > 0
        : ((t.completedDates || []).includes(today) || Boolean(t.isShared && t.completedByMap && t.completedByMap[today]));
      if (isMainDone) return;

      const mainStatus = getTimeStatusForToday(t.dueTime, false, nowDate, resetHour || 3);
      if (mainStatus && (mainStatus.state === 'overdue' || (mainStatus.state === 'soon' && mainStatus.minutesLeft <= 30))) {
        const key = `main-${t.id}`;
        if (!dismissedFocusKeys.includes(key)) {
          items.push({
            key,
            kind: 'main',
            taskId: t.id,
            subTaskId: null,
            title: t.title || 'Aufgabe',
            parentTitle: null,
            dueTime: mainStatus.dueTime,
            state: mainStatus.state,
            minutesLeft: mainStatus.minutesLeft,
            alarmMode: Boolean(t.alarmMode),
          });
        }
      }

      if (Array.isArray(t.subTasks)) {
        t.subTasks.forEach((st) => {
          if (!st || st.completed || !st.dueTime) return;
          const stStatus = getTimeStatusForToday(st.dueTime, false, nowDate, resetHour || 3);
          if (stStatus && (stStatus.state === 'overdue' || (stStatus.state === 'soon' && stStatus.minutesLeft <= 30))) {
            const key = `sub-${t.id}-${st.id}`;
            if (!dismissedFocusKeys.includes(key)) {
              items.push({
                key,
                kind: 'subtask',
                taskId: t.id,
                subTaskId: st.id,
                title: st.title || 'Unteraufgabe',
                parentTitle: t.title || 'Aufgabe',
                dueTime: stStatus.dueTime,
                state: stStatus.state,
                minutesLeft: stStatus.minutesLeft,
                alarmMode: Boolean(t.alarmMode),
              });
            }
          }
        });
      }
    });
    return items.sort((a, b) => a.minutesLeft - b.minutesLeft);
  }, [tasks, today, dayOfWeek, nowMs, resetHour, vacationMode, dismissedFocusKeys]);

  const dismissAllFocusItems = useCallback(() => {
    const keysToAdd = urgentFocusItems.map((it) => it.key);
    if (keysToAdd.length === 0) return;
    setDismissedFocusState((prev) => {
      const currentKeys = prev.date === today ? prev.keys : [];
      const merged = Array.from(new Set([...currentKeys, ...keysToAdd]));
      const next = { date: today, keys: merged };
      try {
        localStorage.setItem('dismissed_focus_items', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [today, urgentFocusItems]);

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    if (!quickAddText.trim()) return;
    const cleanTime = normalizeDueTime(quickAddTime);
    if (cleanTime) {
      if (isNativeAndroid()) {
        requestNativeNotificationPermission();
      } else if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    }
    await addTask({
      title: quickAddText.trim(),
      type: 'general',
      categoryId: categories[0]?.id || '1',
      targetCount: 1,
      specificDays: [],
      dueTime: cleanTime,
      reminderOffsets: cleanTime ? DEFAULT_REMINDER_OFFSETS : undefined,
      alarmMode: cleanTime ? quickAddAlarmMode : false,
    });
    setQuickAddText('');
    setQuickAddTime('');
    setQuickAddAlarmMode(false);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      reorderTasks(active.id, over.id);
    }
  };

  const muiTheme = useTheme();
  const isDark = muiTheme.palette.mode === 'dark';
  const formattedToday = format(subHours(new Date(), resetHour || 3), 'EEEE, d. MMMM', { locale: de });

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, position: 'relative' }}>
      {!isOnline && (
        <Box
          sx={{
            px: 2.25,
            py: 1.25,
            bgcolor: alpha(muiTheme.palette.warning.main, isDark ? 0.14 : 0.1),
            color: 'warning.main',
            border: '1px solid',
            borderColor: alpha(muiTheme.palette.warning.main, 0.35),
            borderRadius: '16px',
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
          }}
        >
          <WifiOffIcon fontSize="small" />
          <Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.84rem' }}>
            Offline-Modus aktiv — Änderungen werden lokal gespeichert und automatisch synchronisiert, sobald du wieder online bist.
          </Typography>
        </Box>
      )}

      {isEditMode && (
        <Box
          sx={{
            position: 'sticky',
            top: 8,
            zIndex: 1100,
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 1.25,
              px: 2,
              py: 1,
              borderRadius: '14px',
              bgcolor: isDark ? alpha('#211D1A', 0.94) : alpha('#FFFDF9', 0.94),
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              border: '1px solid',
              borderColor: 'divider',
              boxShadow: isDark ? '0 8px 28px rgba(0,0,0,0.45)' : '0 8px 24px rgba(38,31,26,0.1)',
            }}
          >
            <Typography variant="body2" fontWeight={600} color="text.secondary" sx={{ px: 0.75, display: { xs: 'none', sm: 'block' } }}>
              Bearbeitungsmodus
            </Typography>
            <Button
              variant="contained"
              color="primary"
              size="small"
              startIcon={<AddIcon fontSize="small" />}
              onClick={() => setIsCreatingNew(true)}
              sx={{ borderRadius: '10px' }}
            >
              Neue Aufgabe
            </Button>
            <Button
              variant="contained"
              color="success"
              size="small"
              onClick={() => setIsEditMode(false)}
              sx={{ borderRadius: '10px' }}
            >
              Fertig
            </Button>
          </Box>
        </Box>
      )}

      {/* Editorial Paper Daily Progress Header */}
      {!vacationMode && totalTasks > 0 && (
        <Box
          sx={{
            pb: 2.5,
            borderBottom: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            flexDirection: 'column',
            gap: 1.75,
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 2, flexWrap: 'wrap' }}>
            <Box>
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 700,
                  fontSize: '0.72rem',
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'primary.main',
                  display: 'block',
                  mb: 0.35,
                }}
              >
                {formattedToday}
              </Typography>
              <MuiTooltip title="Dein Tagesziel umfasst nur wiederkehrende Routinen (z.B. täglich oder an bestimmten Tagen). Allgemeine To-Dos werden hier nicht mitgezählt, damit sie deine tägliche Serie nicht blockieren.">
                <Typography
                  variant="h4"
                  sx={{
                    fontWeight: 700,
                    cursor: 'help',
                    display: 'inline-block',
                    fontSize: { xs: '1.5rem', sm: '1.75rem' },
                    lineHeight: 1.15,
                  }}
                >
                  Heute im Blick
                </Typography>
              </MuiTooltip>
            </Box>

            <Box sx={{ textAlign: 'right' }}>
              <Typography
                variant="h4"
                sx={{
                  fontWeight: 700,
                  color: progressPercent === 100 ? 'success.main' : 'primary.main',
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1.05,
                  fontSize: { xs: '1.5rem', sm: '1.75rem' },
                }}
              >
                {completedTasks}/{totalTasks}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500, fontVariantNumeric: 'tabular-nums', display: 'block', mt: 0.25 }}>
                Routinen erledigt · {progressPercent}%{hasPartialCredit ? ' (inkl. Unterpunkte)' : ''}
              </Typography>
            </Box>
          </Box>

          <LinearProgress
            variant="determinate"
            value={progressPercent}
            color={progressPercent === 100 ? 'success' : 'primary'}
            sx={{ height: 6, borderRadius: 9999 }}
          />

          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.25 }}>
            <MuiTooltip title={allPerfect ? 'Perfekte Woche!' : 'Perfekte Tage (Letzte 7 Tage)'}>
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, fontSize: '0.74rem' }}>
                  Wochen-Rhythmus
                </Typography>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                  {perfectDays.map((d) => (
                    <Box
                      key={d.dateStr}
                      sx={{
                        px: 0.8,
                        py: 0.3,
                        borderRadius: '7px',
                        fontSize: '0.69rem',
                        fontWeight: 700,
                        lineHeight: 1.25,
                        bgcolor: d.perfect
                          ? alpha(muiTheme.palette.primary.main, isDark ? 0.22 : 0.14)
                          : 'background.surfaceVariant',
                        color: d.perfect ? 'primary.main' : 'text.secondary',
                        border: '1px solid',
                        borderColor: d.perfect ? alpha(muiTheme.palette.primary.main, 0.35) : 'transparent',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      {d.dayLabel}
                    </Box>
                  ))}
                </Box>
              </Box>
            </MuiTooltip>

            {badgeInfo && (
              <MuiTooltip title={`Deine Konstanz der letzten 30 Tage liegt bei ${monthScore}% (inkl. erledigter Unterpunkte). Klicken für Trophäen-Wand.`}>
                <Chip
                  onClick={() => setHistoryModalOpen(true)}
                  size="small"
                  icon={<span style={{ fontSize: '13px', marginLeft: 8 }}>{badgeInfo.icon}</span>}
                  label={`${monthScore}% ${badgeInfo.label}`}
                  sx={{
                    height: 28,
                    px: 0.5,
                    borderRadius: '10px',
                    fontSize: '0.74rem',
                    bgcolor: alpha(badgeInfo.color, isDark ? 0.18 : 0.15),
                    color: isDark ? badgeInfo.color : 'text.primary',
                    border: '1px solid',
                    borderColor: alpha(badgeInfo.color, 0.35),
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'transform 0.15s ease, background-color 0.2s ease',
                    '&:hover': {
                      bgcolor: alpha(badgeInfo.color, isDark ? 0.28 : 0.24),
                      transform: 'translateY(-1px)',
                    },
                  }}
                />
              </MuiTooltip>
            )}
          </Box>
        </Box>
      )}

      {/* In-App Fokus-Banner for overdue or soon-due tasks (shows ALL urgent items) */}
      {!vacationMode && urgentFocusItems.length > 0 && (() => {
        const hasOverdue = urgentFocusItems.some((it) => it.state === 'overdue');
        const urgencyColor = hasOverdue ? muiTheme.palette.error.main : muiTheme.palette.warning.main;

        const formatStatus = (item) => (
          item.state === 'overdue'
            ? `Überfällig seit ${Math.abs(item.minutesLeft)} Min · bis ${item.dueTime}`
            : (item.minutesLeft <= 0
              ? `Jetzt fällig · bis ${item.dueTime}`
              : `Fällig in ${item.minutesLeft} Min · bis ${item.dueTime}`)
        );

        const handleCompleteFocus = (item) => {
          if (item.kind === 'subtask' && item.subTaskId) {
            toggleSubTask(item.taskId, item.subTaskId);
          } else {
            toggleTaskCompletion(item.taskId);
          }
        };

        if (urgentFocusItems.length === 1) {
          const topItem = urgentFocusItems[0];
          const itemColor = topItem.state === 'overdue' ? muiTheme.palette.error.main : muiTheme.palette.warning.main;
          return (
            <Box
              sx={{
                p: 1.75,
                borderRadius: '16px',
                bgcolor: alpha(itemColor, isDark ? 0.14 : 0.08),
                border: '1.5px solid',
                borderColor: alpha(itemColor, isDark ? 0.45 : 0.35),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1.5,
                flexWrap: 'wrap',
                '@keyframes focusPulse': {
                  '0%': { opacity: 1, transform: 'scale(1)' },
                  '50%': { opacity: 0.45, transform: 'scale(1.25)' },
                  '100%': { opacity: 1, transform: 'scale(1)' },
                },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25, flex: 1, minWidth: 180 }}>
                <Box
                  sx={{
                    width: 10,
                    height: 10,
                    mt: 0.65,
                    borderRadius: '50%',
                    bgcolor: itemColor,
                    flexShrink: 0,
                    animation: 'focusPulse 1.8s ease-in-out infinite',
                  }}
                />
                <Box sx={{ minWidth: 0 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', mb: 0.2 }}>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 800,
                        fontSize: '0.68rem',
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        color: itemColor,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatStatus(topItem)}
                    </Typography>
                    {topItem.alarmMode && (
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.3,
                          px: 0.65,
                          py: 0.05,
                          borderRadius: '6px',
                          bgcolor: alpha(itemColor, 0.2),
                          color: itemColor,
                          fontSize: '0.62rem',
                          fontWeight: 700,
                        }}
                      >
                        <AlarmRoundedIcon sx={{ fontSize: 11 }} />
                        Wecker
                      </Box>
                    )}
                  </Box>
                  <Typography
                    variant="subtitle2"
                    sx={{
                      fontFamily: (t) => t.typography.h5.fontFamily,
                      fontWeight: 700,
                      fontSize: '1rem',
                      lineHeight: 1.25,
                      color: 'text.primary',
                      wordBreak: 'break-word',
                    }}
                  >
                    {topItem.title}
                  </Typography>
                  {topItem.parentTitle && (
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.72rem' }}>
                      Teil von: {topItem.parentTitle}
                    </Typography>
                  )}
                </Box>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
                <Button
                  size="small"
                  variant="contained"
                  color="success"
                  startIcon={<CheckIcon sx={{ fontSize: 16 }} />}
                  onClick={() => handleCompleteFocus(topItem)}
                  sx={{
                    borderRadius: '10px',
                    px: 1.65,
                    py: 0.65,
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    flexShrink: 0,
                  }}
                >
                  Erledigt
                </Button>
                <MuiTooltip title="Für heute ausblenden (bleibt offen)">
                  <IconButton
                    size="small"
                    aria-label="Für heute ausblenden"
                    onClick={() => dismissFocusItem(topItem.key)}
                    sx={{
                      width: 34,
                      height: 34,
                      borderRadius: '10px',
                      color: 'text.secondary',
                      bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
                      border: '1px solid',
                      borderColor: 'divider',
                      '&:hover': {
                        color: 'text.primary',
                        bgcolor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.09)',
                      },
                    }}
                  >
                    <CloseIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </MuiTooltip>
              </Box>
            </Box>
          );
        }

        return (
          <Box
            sx={{
              p: 1.6,
              borderRadius: '16px',
              bgcolor: alpha(urgencyColor, isDark ? 0.13 : 0.07),
              border: '1.5px solid',
              borderColor: alpha(urgencyColor, isDark ? 0.45 : 0.35),
              display: 'flex',
              flexDirection: 'column',
              gap: 1.15,
              '@keyframes focusPulse': {
                '0%': { opacity: 1, transform: 'scale(1)' },
                '50%': { opacity: 0.45, transform: 'scale(1.25)' },
                '100%': { opacity: 1, transform: 'scale(1)' },
              },
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Box
                  sx={{
                    width: 9,
                    height: 9,
                    borderRadius: '50%',
                    bgcolor: urgencyColor,
                    flexShrink: 0,
                    animation: 'focusPulse 1.8s ease-in-out infinite',
                  }}
                />
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 800,
                    fontSize: '0.7rem',
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: urgencyColor,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {urgentFocusItems.length} dringende Aufgaben
                </Typography>
              </Box>
              <Button
                size="small"
                variant="text"
                onClick={dismissAllFocusItems}
                sx={{
                  py: 0.2,
                  px: 0.85,
                  minWidth: 'auto',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  color: 'text.secondary',
                  textTransform: 'none',
                  '&:hover': { color: 'text.primary' },
                }}
              >
                Ausblenden
              </Button>
            </Box>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.85 }}>
              {urgentFocusItems.map((item) => {
                const itemColor = item.state === 'overdue' ? muiTheme.palette.error.main : muiTheme.palette.warning.main;
                return (
                  <Box
                    key={item.key}
                    sx={{
                      px: 1.25,
                      py: 0.95,
                      borderRadius: '12px',
                      bgcolor: isDark ? 'rgba(23,20,18,0.58)' : 'rgba(255,255,255,0.72)',
                      border: '1px solid',
                      borderColor: alpha(itemColor, isDark ? 0.32 : 0.25),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1.0,
                    }}
                  >
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.65, flexWrap: 'wrap', mb: 0.15 }}>
                        <Typography
                          variant="caption"
                          sx={{
                            fontWeight: 700,
                            fontSize: '0.66rem',
                            letterSpacing: '0.05em',
                            textTransform: 'uppercase',
                            color: itemColor,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatStatus(item)}
                        </Typography>
                        {item.alarmMode && (
                          <Box
                            sx={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 0.25,
                              px: 0.55,
                              py: 0.02,
                              borderRadius: '5px',
                              bgcolor: alpha(itemColor, 0.18),
                              color: itemColor,
                              fontSize: '0.6rem',
                              fontWeight: 700,
                            }}
                          >
                            <AlarmRoundedIcon sx={{ fontSize: 10 }} />
                            Wecker
                          </Box>
                        )}
                      </Box>
                      <Typography
                        variant="subtitle2"
                        sx={{
                          fontFamily: (t) => t.typography.h5.fontFamily,
                          fontWeight: 700,
                          fontSize: '0.94rem',
                          lineHeight: 1.25,
                          color: 'text.primary',
                          wordBreak: 'break-word',
                        }}
                      >
                        {item.title}
                      </Typography>
                      {item.parentTitle && (
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                          Teil von: {item.parentTitle}
                        </Typography>
                      )}
                    </Box>

                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.55, flexShrink: 0 }}>
                      <Button
                        size="small"
                        variant="contained"
                        color="success"
                        startIcon={<CheckIcon sx={{ fontSize: 15 }} />}
                        onClick={() => handleCompleteFocus(item)}
                        sx={{
                          borderRadius: '9px',
                          px: 1.15,
                          py: 0.5,
                          fontWeight: 700,
                          fontSize: '0.73rem',
                          flexShrink: 0,
                          minWidth: 'auto',
                        }}
                      >
                        Erledigt
                      </Button>
                      <MuiTooltip title="Für heute ausblenden">
                        <IconButton
                          size="small"
                          aria-label={`${item.title} für heute ausblenden`}
                          onClick={() => dismissFocusItem(item.key)}
                          sx={{
                            width: 30,
                            height: 30,
                            borderRadius: '8px',
                            color: 'text.secondary',
                            bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
                            border: '1px solid',
                            borderColor: 'divider',
                            '&:hover': {
                              color: 'text.primary',
                              bgcolor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.09)',
                            },
                          }}
                        >
                          <CloseIcon sx={{ fontSize: 15 }} />
                        </IconButton>
                      </MuiTooltip>
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </Box>
        );
      })()}

      {/* Editorial Quick-Add Bar */}
      <Box
        component="form"
        onSubmit={handleQuickAdd}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          pl: 2,
          pr: 0.75,
          py: 0.6,
          borderRadius: '14px',
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: isDark ? 'none' : '0 1px 4px rgba(38,31,26,0.04)',
          transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
          '&:focus-within': {
            borderColor: 'primary.main',
            boxShadow: `0 0 0 3px ${alpha(muiTheme.palette.primary.main, isDark ? 0.2 : 0.12)}`,
          },
        }}
      >
        <InputBase
          fullWidth
          placeholder="Schnelle Aufgabe hinzufügen..."
          value={quickAddText}
          onChange={(e) => setQuickAddText(e.target.value)}
          sx={{
            fontSize: '0.94rem',
            color: 'text.primary',
            '& input::placeholder': {
              color: 'text.secondary',
              opacity: 0.85,
            },
          }}
        />
        {normalizeDueTime(quickAddTime) ? (
          <Box
            onClick={(e) => setQuickTimeAnchor(e.currentTarget)}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.45,
              px: 1,
              py: 0.35,
              borderRadius: '8px',
              cursor: 'pointer',
              flexShrink: 0,
              bgcolor: alpha(muiTheme.palette.primary.main, isDark ? 0.2 : 0.12),
              color: 'primary.main',
              border: '1px solid',
              borderColor: alpha(muiTheme.palette.primary.main, 0.32),
              fontSize: '0.73rem',
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <AccessTimeRoundedIcon sx={{ fontSize: 13 }} />
            <span>bis {normalizeDueTime(quickAddTime)}</span>
            <ClearIcon
              onClick={(e) => {
                e.stopPropagation();
                setQuickAddTime('');
              }}
              sx={{ fontSize: 13, ml: 0.1, opacity: 0.8, '&:hover': { opacity: 1 } }}
            />
          </Box>
        ) : (
          <MuiTooltip title="Optional: Uhrzeit & 2× Erinnerung hinzufügen">
            <IconButton
              size="small"
              onClick={(e) => setQuickTimeAnchor(e.currentTarget)}
              aria-label="Uhrzeit auswählen"
              sx={{ color: 'text.secondary', flexShrink: 0 }}
            >
              <AccessTimeRoundedIcon fontSize="small" />
            </IconButton>
          </MuiTooltip>
        )}
        <IconButton
          type="submit"
          aria-label="Aufgabe hinzufügen"
          sx={{
            width: 36,
            height: 36,
            borderRadius: '10px',
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            '&:hover': {
              bgcolor: 'primary.dark',
            },
          }}
        >
          <AddIcon fontSize="small" />
        </IconButton>
      </Box>

      {/* Sort Mode Switch: Gruppen vs. Zeitplan */}
      {!vacationMode && activeTasks.length > 0 && (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mt: -0.5, mb: -0.5 }}>
          <Typography
            variant="caption"
            sx={{
              color: 'text.secondary',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
            }}
          >
            Sortierung
          </Typography>
          <Box
            role="tablist"
            aria-label="Aufgaben-Sortierung"
            sx={{
              display: 'inline-grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 0.4,
              p: 0.35,
              borderRadius: '10px',
              bgcolor: 'background.surfaceVariant',
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Box
              component="button"
              type="button"
              role="tab"
              aria-selected={taskSortMode === 'groups'}
              onClick={() => handleSetTaskSortMode('groups')}
              sx={{
                border: '1px solid',
                borderColor: taskSortMode === 'groups' ? 'divider' : 'transparent',
                bgcolor: taskSortMode === 'groups' ? 'background.paper' : 'transparent',
                color: taskSortMode === 'groups' ? 'text.primary' : 'text.secondary',
                borderRadius: '7px',
                px: 1.15,
                py: 0.4,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.5,
                fontFamily: 'inherit',
                fontSize: '0.74rem',
                fontWeight: taskSortMode === 'groups' ? 700 : 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <ViewAgendaOutlinedIcon sx={{ fontSize: 14 }} />
              <span>Gruppen</span>
            </Box>
            <Box
              component="button"
              type="button"
              role="tab"
              aria-selected={taskSortMode === 'schedule'}
              onClick={() => handleSetTaskSortMode('schedule')}
              sx={{
                border: '1px solid',
                borderColor: taskSortMode === 'schedule' ? alpha(muiTheme.palette.primary.main, 0.45) : 'transparent',
                bgcolor: taskSortMode === 'schedule' ? muiTheme.palette.primary.main : 'transparent',
                color: taskSortMode === 'schedule' ? muiTheme.palette.primary.contrastText : 'text.secondary',
                borderRadius: '7px',
                px: 1.15,
                py: 0.4,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.5,
                fontFamily: 'inherit',
                fontSize: '0.74rem',
                fontWeight: taskSortMode === 'schedule' ? 700 : 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <ScheduleRoundedIcon sx={{ fontSize: 14 }} />
              <span>Zeitplan</span>
            </Box>
          </Box>
        </Box>
      )}

      {/* Main Task Categories & Checklist */}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {vacationMode ? (
          <Card
            sx={{
              p: { xs: 4, sm: 6 },
              textAlign: 'center',
              borderRadius: '18px',
              bgcolor: alpha(muiTheme.palette.primary.main, isDark ? 0.14 : 0.08),
              borderColor: alpha(muiTheme.palette.primary.main, 0.25),
            }}
          >
            <Typography variant="h4" gutterBottom sx={{ fontWeight: 700 }}>
              🏖️ Urlaubsmodus ist aktiv
            </Typography>
            <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 460, mx: 'auto' }}>
              Genieße deinen Urlaub! Aufgaben werden nicht angezeigt und deine Streaks bleiben erhalten.
            </Typography>
          </Card>
        ) : taskSortMode === 'schedule' ? (
          <>
            {scheduleSections.map((section) => {
              const isCollapsed = !!collapsedCategories[section.id];
              const isKatalogGroup = currentDesign === 'katalog';
              const isBuchhandlungGroup = currentDesign === 'buchhandlung';
              return (
                <Box
                  key={section.id}
                  sx={
                    isKatalogGroup
                      ? {
                          borderRadius: '14px',
                          border: taskColumns === 2 ? 'none' : '1px solid',
                          borderColor: 'divider',
                          bgcolor: taskColumns === 2 ? 'transparent' : 'background.paper',
                          overflow: (isEditMode || taskColumns === 2) ? 'visible' : 'hidden',
                        }
                      : undefined
                  }
                >
                  <Box
                    sx={
                      isKatalogGroup
                        ? {
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            px: 1.5,
                            py: 0.7,
                            mb: taskColumns === 2 ? 1.25 : 0,
                            borderRadius: (isCollapsed || taskColumns === 2) ? '14px' : '14px 14px 0 0',
                            bgcolor: alpha(section.color, isDark ? 0.14 : 0.08),
                            border: taskColumns === 2 ? '1px solid' : 'none',
                            borderBottom: (isCollapsed && taskColumns !== 2) ? 'none' : '1px solid',
                            borderColor: 'divider',
                          }
                        : isBuchhandlungGroup
                          ? {
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              pb: 0.4,
                              mb: 1,
                              px: 0.25,
                            }
                          : {
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              pb: 0.75,
                              mb: 1.25,
                              borderBottom: '1px solid',
                              borderColor: 'divider',
                            }
                    }
                  >
                    <Box
                      onClick={() => toggleCategory(section.id)}
                      sx={{ display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer', userSelect: 'none', flex: 1, minWidth: 0 }}
                    >
                      <IconButton
                        size="small"
                        sx={{
                          p: 0.25,
                          transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                          transition: 'transform 0.2s',
                          color: 'text.secondary',
                        }}
                      >
                        <ExpandMoreIcon fontSize="small" />
                      </IconButton>
                      <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: section.color, flexShrink: 0 }} />
                      <Typography
                        variant={isKatalogGroup ? 'caption' : 'subtitle1'}
                        sx={
                          isKatalogGroup
                            ? {
                                fontWeight: 700,
                                fontSize: '0.74rem',
                                letterSpacing: '0.08em',
                                textTransform: 'uppercase',
                                color: 'text.primary',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }
                            : {
                                fontWeight: 700,
                                fontSize: '0.98rem',
                                color: 'text.primary',
                                fontFamily: (t) => t.typography.h5.fontFamily,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }
                        }
                      >
                        {section.label}
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{
                          px: 0.8,
                          py: 0.1,
                          borderRadius: '6px',
                          bgcolor: 'background.paper',
                          border: '1px solid',
                          borderColor: 'divider',
                          color: 'text.secondary',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {section.items.length}
                      </Typography>
                    </Box>
                  </Box>

                  <Collapse in={!isCollapsed} timeout={220}>
                    <DndContext id={section.id} sensors={[]}>
                      <SortableContext items={section.items.map((e) => e.task.id)} strategy={rectSortingStrategy}>
                        <Box
                          sx={
                            taskColumns === 2
                              ? {
                                  display: 'grid',
                                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                  gap: { xs: 1.25, sm: 1.5 },
                                  alignItems: 'start',
                                }
                              : {
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 0,
                                }
                          }
                        >
                          {section.items.map(({ task }, idx) => {
                            const hasAnyTimedField = Boolean(task.dueTime || (task.subTasks || []).some((st) => st?.dueTime));
                            return (
                              <SortableTaskItem
                                key={task.id}
                                task={task}
                                today={today}
                                nowMs={hasAnyTimedField ? nowMs : 0}
                                isWrongDay={task.isWrongDay}
                                isEditMode={isEditMode}
                                isCompact={taskColumns === 2}
                                designStyle={currentDesign}
                                isLastInGroup={idx === section.items.length - 1}
                                setGlobalEditMode={setIsEditMode}
                                onEdit={handleEditTask}
                                onDelete={handleDeleteTask}
                              />
                            );
                          })}
                        </Box>
                      </SortableContext>
                    </DndContext>
                  </Collapse>
                </Box>
              );
            })}
          </>
        ) : (
          <>
            {displayGroups
              .sort((a, b) => {
                if (a.id === 'uncategorized') return 1;
                if (b.id === 'uncategorized') return -1;
                const catA = categories.find(c => c.id === a.id);
                const catB = categories.find(c => c.id === b.id);
                return (catA?.order || 0) - (catB?.order || 0);
              })
              .map((group, groupIndex, arr) => {
                const catTasks = activeTasks.filter(t => {
                  if (group.id === 'uncategorized') {
                    return !categories.find(c => c.id === t.categoryId);
                  }
                  return t.categoryId === group.id;
                });
                if (catTasks.length === 0) return null;

                const isFirstCat = groupIndex === 0;
                const isLastCat = groupIndex === arr.length - 1 || (groupIndex === arr.length - 2 && arr[arr.length - 1].id === 'uncategorized');
                const isCollapsed = !!collapsedCategories[group.id];
                const isKatalogGroup = currentDesign === 'katalog';
                const isBuchhandlungGroup = currentDesign === 'buchhandlung';
                const resolvedCatHex = (group.color && group.color.startsWith('#')) ? group.color : (isDark ? '#A89D93' : '#74685E');

                return (
                  <Box
                    key={group.id}
                    sx={
                      isKatalogGroup
                        ? {
                            borderRadius: '14px',
                            border: taskColumns === 2 ? 'none' : '1px solid',
                            borderColor: 'divider',
                            bgcolor: taskColumns === 2 ? 'transparent' : 'background.paper',
                            overflow: (isEditMode || taskColumns === 2) ? 'visible' : 'hidden',
                          }
                        : undefined
                    }
                  >
                    <Box
                      sx={
                        isKatalogGroup
                          ? {
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              px: 1.5,
                              py: 0.7,
                              mb: taskColumns === 2 ? 1.25 : 0,
                              borderRadius: (isCollapsed || taskColumns === 2) ? '14px' : '14px 14px 0 0',
                              bgcolor: alpha(resolvedCatHex, isDark ? 0.14 : 0.08),
                              border: taskColumns === 2 ? '1px solid' : 'none',
                              borderBottom: (isCollapsed && taskColumns !== 2) ? 'none' : '1px solid',
                              borderColor: 'divider',
                            }
                          : isBuchhandlungGroup
                            ? {
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                pb: 0.4,
                                mb: 1,
                                px: 0.25,
                              }
                            : {
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                pb: 0.75,
                                mb: taskColumns === 2 ? 1.5 : 0,
                                px: 0.25,
                                borderBottom: '1px solid',
                                borderColor: 'divider',
                              }
                      }
                    >
                      <Box
                        onClick={() => toggleCategory(group.id)}
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 1,
                          cursor: 'pointer',
                          userSelect: 'none',
                          py: 0.35,
                          pr: 1.25,
                          borderRadius: '8px',
                          '&:hover': {
                            bgcolor: isDark ? 'rgba(244,234,221,0.04)' : 'rgba(42,33,26,0.03)',
                          },
                        }}
                      >
                        <ExpandMoreIcon
                          fontSize="small"
                          sx={{
                            color: 'text.secondary',
                            transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                            transition: 'transform 0.2s ease',
                          }}
                        />
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            bgcolor: group.color !== 'text.secondary' ? group.color : 'text.secondary',
                            flexShrink: 0,
                          }}
                        />
                        <Typography
                          variant="subtitle1"
                          sx={
                            isKatalogGroup
                              ? {
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.07em',
                                  color: group.color !== 'text.secondary' ? resolvedCatHex : 'text.primary',
                                }
                              : {
                                  fontFamily: (t) => t.typography.h5.fontFamily,
                                  fontSize: '1.08rem',
                                  fontWeight: 700,
                                  color: 'text.primary',
                                  letterSpacing: '-0.01em',
                                }
                          }
                        >
                          {group.label}
                        </Typography>
                        <Typography
                          variant="caption"
                          sx={
                            (isKatalogGroup || isBuchhandlungGroup)
                              ? {
                                  px: 0.75,
                                  py: 0.1,
                                  borderRadius: '6px',
                                  bgcolor: isKatalogGroup ? alpha(resolvedCatHex, isDark ? 0.18 : 0.12) : 'background.surfaceVariant',
                                  color: isKatalogGroup && group.color !== 'text.secondary' ? resolvedCatHex : 'text.secondary',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  fontVariantNumeric: 'tabular-nums',
                                }
                              : {
                                  color: 'text.secondary',
                                  fontSize: '0.74rem',
                                  fontWeight: 600,
                                  fontVariantNumeric: 'tabular-nums',
                                }
                          }
                        >
                          {catTasks.length}
                        </Typography>
                      </Box>

                      {group.id !== 'uncategorized' && (
                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                          <IconButton
                            size="small"
                            disabled={isFirstCat}
                            onClick={() => {
                              const prevCat = arr[groupIndex - 1];
                              if (prevCat) reorderCategories(group.id, prevCat.id);
                            }}
                            sx={{ color: 'text.secondary' }}
                          >
                            <ArrowUpwardIcon sx={{ fontSize: 17 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            disabled={isLastCat}
                            onClick={() => {
                              const nextCat = arr[groupIndex + 1];
                              if (nextCat && nextCat.id !== 'uncategorized') reorderCategories(group.id, nextCat.id);
                            }}
                            sx={{ color: 'text.secondary' }}
                          >
                            <ArrowDownwardIcon sx={{ fontSize: 17 }} />
                          </IconButton>
                        </Box>
                      )}
                    </Box>

                    <Collapse in={!isCollapsed} timeout={220}>
                      <DndContext
                        id={group.id}
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                      >
                        <SortableContext
                          items={catTasks.map(t => t.id)}
                          strategy={rectSortingStrategy}
                        >
                          <Box
                            sx={
                              taskColumns === 2
                                ? {
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                    gap: { xs: 1.25, sm: 1.5 },
                                    alignItems: 'start',
                                  }
                                : {
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 0,
                                  }
                            }
                          >
                            {catTasks.map((task, idx) => {
                              const hasAnyTimedField = Boolean(task.dueTime || (task.subTasks || []).some((st) => st?.dueTime));
                              return (
                                <SortableTaskItem
                                  key={task.id}
                                  task={task}
                                  today={today}
                                  nowMs={hasAnyTimedField ? nowMs : 0}
                                  isWrongDay={task.isWrongDay}
                                  isEditMode={isEditMode}
                                  isCompact={taskColumns === 2}
                                  designStyle={currentDesign}
                                  isLastInGroup={idx === catTasks.length - 1}
                                  setGlobalEditMode={setIsEditMode}
                                  onEdit={handleEditTask}
                                  onDelete={handleDeleteTask}
                                />
                              );
                            })}
                          </Box>
                        </SortableContext>
                      </DndContext>
                    </Collapse>
                  </Box>
                );
              })}
          </>
        )}
      </Box>

      {!vacationMode && activeTasks.length === 0 && tasks.length > 0 && (
        <Card
          sx={{
            p: 4,
            textAlign: 'center',
            borderRadius: '18px',
            bgcolor: 'background.paper',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 1,
          }}
        >
          <Box
            sx={{
              width: 48,
              height: 48,
              borderRadius: '14px',
              bgcolor: alpha(muiTheme.palette.success.main, isDark ? 0.18 : 0.12),
              color: 'success.main',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              mb: 0.5,
            }}
          >
            <DoneAllIcon />
          </Box>
          <Typography variant="h5" fontWeight={700}>
            Alles erledigt für heute!
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Starke Leistung — genieße den Rest deines Tages.
          </Typography>
        </Card>
      )}

      {!vacationMode && tasks.length === 0 && (
        <Card sx={{ p: 4, textAlign: 'center', borderRadius: '18px', color: 'text.secondary' }}>
          <Typography variant="h5" fontWeight={700} color="text.primary" gutterBottom>
            Noch keine Aufgaben vorhanden
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Füge oben deine erste Aufgabe hinzu, um loszulegen.
          </Typography>
        </Card>
      )}

      {!vacationMode && doneTasks.length > 0 && (
        <Box sx={{ mt: 1 }}>
          <Box
            onClick={() => setShowCompleted(!showCompleted)}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              cursor: 'pointer',
              userSelect: 'none',
              px: 1.5,
              py: 0.75,
              mb: 1,
              borderRadius: '10px',
              bgcolor: 'background.surfaceVariant',
              color: 'text.secondary',
              transition: 'background-color 0.2s ease',
              '&:hover': {
                color: 'text.primary',
              },
            }}
          >
            <ExpandMoreIcon
              fontSize="small"
              sx={{
                transform: showCompleted ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s ease',
              }}
            />
            <Typography variant="body2" fontWeight={600}>
              Heute erledigt ({doneTasks.length})
            </Typography>
          </Box>
          <Collapse in={showCompleted} timeout={220}>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={() => {}}>
              <SortableContext items={doneTasks.map(t => t.id)} strategy={rectSortingStrategy}>
                <Box
                  sx={
                    taskColumns === 2
                      ? {
                          display: 'grid',
                          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                          gap: { xs: 1.25, sm: 1.5 },
                          alignItems: 'start',
                          opacity: 0.72,
                        }
                      : {
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 0,
                          opacity: 0.72,
                        }
                  }
                >
                  {doneTasks.map(task => {
                    const hasAnyTimedField = Boolean(task.dueTime || (task.subTasks || []).some((st) => st?.dueTime));
                    return (
                      <SortableTaskItem
                        key={task.id}
                        task={task}
                        today={today}
                        nowMs={hasAnyTimedField ? nowMs : 0}
                        isWrongDay={false}
                        isEditMode={isEditMode}
                        isCompact={taskColumns === 2}
                        setGlobalEditMode={setIsEditMode}
                        onEdit={handleEditTask}
                        onDelete={handleDeleteTask}
                      />
                    );
                  })}
                </Box>
              </SortableContext>
            </DndContext>
          </Collapse>
        </Box>
      )}

      <Popover
        open={Boolean(quickTimeAnchor)}
        anchorEl={quickTimeAnchor}
        onClose={() => setQuickTimeAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              p: 2,
              borderRadius: '16px',
              bgcolor: 'background.paper',
              backgroundImage: 'none',
              border: '1px solid',
              borderColor: 'divider',
              boxShadow: isDark ? '0 16px 36px rgba(0,0,0,0.65)' : '0 12px 28px rgba(38,31,26,0.14)',
              width: 270,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.35,
            },
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pt: 0.25 }}>
          <Typography variant="subtitle2" fontWeight={700} sx={{ fontSize: '0.86rem' }}>
            Uhrzeit wählen (optional)
          </Typography>
          {quickAddTime && (
            <Button
              size="small"
              color="inherit"
              onClick={() => {
                setQuickAddTime('');
                setQuickTimeAnchor(null);
              }}
              sx={{ minWidth: 'auto', px: 1, py: 0.2, fontSize: '0.72rem', borderRadius: '8px', color: 'text.secondary' }}
            >
              Entfernen
            </Button>
          )}
        </Box>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.65 }}>
          {QUICK_TIME_PRESETS.map((presetTime) => {
            const active = normalizeDueTime(quickAddTime) === presetTime;
            return (
              <Box
                key={presetTime}
                onClick={() => {
                  setQuickAddTime(active ? '' : presetTime);
                  if (!active) setQuickTimeAnchor(null);
                }}
                sx={{
                  px: 1.15,
                  py: 0.35,
                  borderRadius: '8px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  fontSize: '0.74rem',
                  fontWeight: active ? 700 : 500,
                  fontVariantNumeric: 'tabular-nums',
                  bgcolor: active
                    ? alpha(muiTheme.palette.primary.main, isDark ? 0.22 : 0.14)
                    : 'background.surfaceVariant',
                  color: active ? 'primary.main' : 'text.secondary',
                  border: '1px solid',
                  borderColor: active ? 'primary.main' : 'transparent',
                }}
              >
                bis {presetTime}
              </Box>
            );
          })}
        </Box>

        <TextField
          type="time"
          size="small"
          label="Eigene Uhrzeit"
          value={quickAddTime}
          onChange={(e) => setQuickAddTime(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
          fullWidth
          sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px' } }}
        />

        <Box
          onClick={() => setQuickAddAlarmMode((prev) => !prev)}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            px: 1.25,
            py: 0.75,
            borderRadius: '10px',
            cursor: 'pointer',
            userSelect: 'none',
            bgcolor: quickAddAlarmMode
              ? alpha(muiTheme.palette.error.main, isDark ? 0.18 : 0.1)
              : 'background.surfaceVariant',
            border: '1px solid',
            borderColor: quickAddAlarmMode
              ? alpha(muiTheme.palette.error.main, 0.4)
              : 'transparent',
            transition: 'all 0.15s ease',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <AlarmRoundedIcon sx={{ fontSize: 16, color: quickAddAlarmMode ? 'error.main' : 'text.secondary' }} />
            <Typography
              variant="caption"
              fontWeight={700}
              sx={{ fontSize: '0.74rem', color: quickAddAlarmMode ? 'error.main' : 'text.primary' }}
            >
              Wecker-Modus
            </Typography>
          </Box>
          <Typography
            variant="caption"
            fontWeight={700}
            sx={{ fontSize: '0.68rem', color: quickAddAlarmMode ? 'error.main' : 'text.secondary' }}
          >
            {quickAddAlarmMode ? 'AN' : 'AUS'}
          </Typography>
        </Box>

        <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.72rem', lineHeight: 1.35 }}>
          {quickAddAlarmMode
            ? '1. Erinnerung normal · letzte als Vollbild-Wecker auf Android.'
            : 'Erinnert automatisch 2× vorher (1 Std. & 15 Min.).'}
        </Typography>
      </Popover>

      <Dialog open={!!taskToEdit} onClose={() => setTaskToEdit(null)} maxWidth="sm" fullWidth>
        <DialogContent sx={{ p: 0 }}>
          {taskToEdit && (
            <TaskCreator
              initialEditTaskId={taskToEdit.id}
              onClose={() => setTaskToEdit(null)}
              isOverlay={true}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={isCreatingNew} onClose={() => setIsCreatingNew(false)} maxWidth="sm" fullWidth>
        <DialogContent sx={{ p: 0 }}>
          {isCreatingNew && (
            <TaskCreator
              onClose={() => setIsCreatingNew(false)}
              isOverlay={true}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={historyModalOpen} onClose={() => setHistoryModalOpen(false)} maxWidth="xs" fullWidth>
        <DialogContent sx={{ p: 3 }}>
          <Box sx={{ textAlign: 'center', mb: 3 }}>
            <Typography variant="h5" fontWeight={700} gutterBottom>
              Trophäen-Wand
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Deine Leistung der vergangenen Kalendermonate
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
            {getHistoricalMonths().map(m => (
              <Box
                key={m.id}
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  px: 2,
                  py: 1.5,
                  borderRadius: '16px',
                  bgcolor: 'background.surfaceVariant',
                }}
              >
                <Typography variant="body2" fontWeight={600}>
                  {m.monthName}
                </Typography>
                <Chip
                  size="small"
                  icon={<span style={{ fontSize: '14px', marginLeft: 6 }}>{m.badge.icon}</span>}
                  label={`${m.score}% ${m.badge.label}`}
                  sx={{
                    bgcolor: alpha(m.badge.color, isDark ? 0.2 : 0.18),
                    color: isDark ? m.badge.color : '#5C4200',
                    fontWeight: 600,
                  }}
                />
              </Box>
            ))}
            {getHistoricalMonths().length === 0 && (
              <Typography textAlign="center" color="text.secondary" sx={{ py: 4 }}>
                Noch keine abgeschlossenen Monate vorhanden.
              </Typography>
            )}
          </Box>
          <Button
            fullWidth
            variant="outlined"
            sx={{ mt: 3, borderRadius: 9999 }}
            onClick={() => setHistoryModalOpen(false)}
          >
            Schließen
          </Button>
        </DialogContent>
      </Dialog>
    </Box>
  );
};

export default TaskGrid;
