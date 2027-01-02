import { format, addDays, subHours } from 'date-fns';
import { normalizeResetHour } from './logicalDay.js';
import { isTaskDoneOnDate, isWeeklyQuotaReached } from './taskSchedule.js';
import { hasWeekdays, isSamePeriod } from './taskPeriod.js';

export const DEFAULT_REMINDER_OFFSETS = [60, 15];

export const REMINDER_PRESETS = [
  { id: '60-15', label: '1 Std. & 15 Min.', offsets: [60, 15] },
  { id: '120-30', label: '2 Std. & 30 Min.', offsets: [120, 30] },
  { id: '30-10', label: '30 & 10 Min.', offsets: [30, 10] },
  { id: 'off', label: 'Aus', offsets: [] },
];

export const QUICK_TIME_PRESETS = ['09:00', '12:00', '15:00', '18:00', '21:00'];

export const normalizeDueTime = (raw) => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

export const normalizeReminderOffsets = (offsets) => {
  if (offsets === undefined || offsets === null) {
    return [...DEFAULT_REMINDER_OFFSETS];
  }
  if (!Array.isArray(offsets)) {
    return [...DEFAULT_REMINDER_OFFSETS];
  }
  const unique = Array.from(
    new Set(
      offsets
        .map((n) => parseInt(n, 10))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 1440)
    )
  ).sort((a, b) => b - a);
  return unique;
};

export const getReminderPresetId = (offsets) => {
  const normalized = normalizeReminderOffsets(offsets);
  const key = normalized.join(',');
  const matched = REMINDER_PRESETS.find((p) => p.offsets.join(',') === key);
  return matched ? matched.id : '60-15';
};

export const formatOffsetShort = (minutes) => {
  const mins = Math.max(1, Math.round(Number(minutes) || 0));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${h} Std. ${rem} Min.` : `${h} Std.`;
  }
  return `${mins} Min.`;
};

export const computeReminderClockTimes = (dueTime, offsets = DEFAULT_REMINDER_OFFSETS) => {
  const cleanTime = normalizeDueTime(dueTime);
  if (!cleanTime) return [];
  const normalizedOffsets = normalizeReminderOffsets(offsets);
  if (normalizedOffsets.length === 0) return [];
  const [hh, mm] = cleanTime.split(':').map(Number);
  const dueTotalMinutes = hh * 60 + mm;
  return normalizedOffsets.map((offsetMin) => {
    const remTotal = ((dueTotalMinutes - offsetMin) % 1440 + 1440) % 1440;
    const rh = Math.floor(remTotal / 60);
    const rm = remTotal % 60;
    return `${String(rh).padStart(2, '0')}:${String(rm).padStart(2, '0')}`;
  });
};

export const getDueTimestampForLogicalDay = (logicalDayDate, dueTime, resetHour = 3) => {
  const cleanTime = normalizeDueTime(dueTime);
  if (!cleanTime || !logicalDayDate) return null;
  const [hh, mm] = cleanTime.split(':').map(Number);
  const dt = new Date(
    logicalDayDate.getFullYear(),
    logicalDayDate.getMonth(),
    logicalDayDate.getDate(),
    hh,
    mm,
    0,
    0
  );
  if (hh < normalizeResetHour(resetHour)) {
    dt.setDate(dt.getDate() + 1);
  }
  return dt.getTime();
};

/** When the due time of a one-off to-do (or its subtask) was set. Routines have no such moment. */
export const getDueTimeSetAt = (task, subTask = null) => {
  if (task?.type !== 'general') return null;
  const subTaskCreated = /^(\d{13})-/.exec(String(subTask?.id || ''));
  const raw = subTask
    ? (subTaskCreated ? Number(subTaskCreated[1]) : task.createdAt)
    : (task.dueTimeSetAt || task.createdAt);
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : null;
};

/**
 * `setAtMs`: a time that had already passed when it was entered means the next day,
 * not a to-do that is overdue from the start.
 */
export const getTimeStatusForToday = (dueTime, isCompleted, now = new Date(), resetHour = 3, setAtMs = null) => {
  const cleanTime = normalizeDueTime(dueTime);
  if (!cleanTime) return null;
  if (isCompleted) {
    return { state: 'done', minutesLeft: 0, dueTime: cleanTime };
  }
  const effectiveResetHour = normalizeResetHour(resetHour);
  const logicalToday = subHours(now, effectiveResetHour);
  let dueMs = getDueTimestampForLogicalDay(logicalToday, cleanTime, effectiveResetHour);
  if (dueMs === null) return null;
  if (setAtMs !== null && dueMs < setAtMs) {
    dueMs = getDueTimestampForLogicalDay(addDays(logicalToday, 1), cleanTime, effectiveResetHour);
  }
  const minutesLeft = Math.round((dueMs - now.getTime()) / 60000);
  const state = minutesLeft < 0 ? 'overdue' : (minutesLeft <= 60 ? 'soon' : 'upcoming');
  return { state, minutesLeft, dueTime: cleanTime };
};

export const getNextOpenSubTaskTime = (task, resetHour = 3) => {
  if (!task || !Array.isArray(task.subTasks) || task.subTasks.length === 0) return null;
  const effectiveResetHour = normalizeResetHour(resetHour);
  const timedOpen = task.subTasks
    .filter((st) => !st.completed)
    .map((st) => ({ subTask: st, time: normalizeDueTime(st.dueTime) }))
    .filter(({ time }) => time);
  if (timedOpen.length === 0) return null;

  const sortMinutes = (timeStr) => {
    const [hh, mm] = timeStr.split(':').map(Number);
    return hh < effectiveResetHour ? hh * 60 + mm + 1440 : hh * 60 + mm;
  };
  timedOpen.sort((a, b) => sortMinutes(a.time) - sortMinutes(b.time));
  return { earliestDueTime: timedOpen[0].time, subTask: timedOpen[0].subTask, count: timedOpen.length };
};

export const buildUpcomingReminders = (
  tasks,
  { vacationMode = false, resetHour = 3, now = new Date(), horizonDays = 7, maxReminders = 60 } = {}
) => {
  if (vacationMode || !Array.isArray(tasks) || tasks.length === 0) return [];

  const effectiveResetHour = normalizeResetHour(resetHour);
  const nowMs = now.getTime();
  const logicalToday = subHours(now, effectiveResetHour);
  const todayStr = format(logicalToday, 'yyyy-MM-dd');

  const results = [];

  tasks.forEach((task) => {
    if (!task || task.isPaused) return;
    if (task.type === 'general' && (task.completedDates || []).length > 0) return;

    const offsets = normalizeReminderOffsets(task.reminderOffsets);
    if (offsets.length === 0) return;

    const targets = [];
    const mainTime = normalizeDueTime(task.dueTime);
    if (mainTime) {
      targets.push({
        kind: 'main',
        subTaskId: '',
        label: task.title || 'Aufgabe',
        dueTime: mainTime,
        subCompletedToday: false,
      });
    }

    if (Array.isArray(task.subTasks)) {
      task.subTasks.forEach((st) => {
        const subTime = normalizeDueTime(st?.dueTime);
        if (subTime) {
          targets.push({
            kind: 'subtask',
            subTaskId: String(st.id || ''),
            label: st.title || 'Unteraufgabe',
            dueTime: subTime,
            subCompletedToday: !!st.completed,
          });
        }
      });
    }

    if (targets.length === 0) return;

    const scheduledGeneralKeys = new Set();

    for (let dayOffset = 0; dayOffset < horizonDays; dayOffset++) {
      const dayDate = addDays(logicalToday, dayOffset);
      const dateStr = format(dayDate, 'yyyy-MM-dd');
      const dow = dayDate.getDay();

      if (task.type === 'daily') {
        if (dayOffset === 0 && isTaskDoneOnDate(task, todayStr)) continue;
      } else if (hasWeekdays(task)) {
        if (!Array.isArray(task.specificDays) || !task.specificDays.includes(dow)) continue;
        // Also covers the remaining days of a finished period.
        if (isTaskDoneOnDate(task, dateStr)) continue;
      } else if (task.type === 'weekly' || task.type === 'x-times') {
        if (isWeeklyQuotaReached(task, dayDate)) continue;
        if (dayOffset === 0 && isTaskDoneOnDate(task, todayStr)) continue;
      } else if (task.type === 'general') {
        if (dayOffset > 1) continue;
      }

      targets.forEach((target) => {
        const targetKey = `${target.kind}:${target.subTaskId}`;
        if (task.type === 'general' && scheduledGeneralKeys.has(targetKey)) return;
        if (target.kind === 'subtask' && target.subCompletedToday &&
          (dayOffset === 0 || isSamePeriod(task, todayStr, dateStr))) return;

        const dueMs = getDueTimestampForLogicalDay(dayDate, target.dueTime, effectiveResetHour);
        if (dueMs === null) return;

        if (task.type === 'general') {
          if (dueMs <= nowMs) return;
          scheduledGeneralKeys.add(targetKey);
        }

        offsets.forEach((offsetMin) => {
          const triggerAtMs = dueMs - offsetMin * 60000;
          if (triggerAtMs <= nowMs + 5000) return;

          const isFinal = offsets.length === 1 || offsetMin === offsets[offsets.length - 1];
          const offsetText = formatOffsetShort(offsetMin);
          const title = `${isFinal ? 'Gleich fällig' : 'Erinnerung'} · bis ${target.dueTime}`;
          const body =
            target.kind === 'subtask'
              ? `${target.label} · ${task.title} (noch ${offsetText})`
              : `${task.title} (noch ${offsetText})`;

          results.push({
            id: `${task.id}::${target.subTaskId || 'main'}::${dateStr}::${offsetMin}`,
            triggerAtMs,
            dueAtMs: dueMs,
            dueTime: target.dueTime,
            offsetMinutes: offsetMin,
            title,
            body,
            taskId: task.id,
            subTaskId: target.subTaskId || '',
            isFinal,
            alarmMode: Boolean(task.alarmMode),
          });
        });
      });
    }
  });

  results.sort((a, b) => a.triggerAtMs - b.triggerAtMs);
  return results.slice(0, maxReminders);
};
