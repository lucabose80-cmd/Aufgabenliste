import { isVacationDay } from './vacation.js';
import {
  getPeriodDates, getPeriodRecord, hasWeekdays, isPeriodPending, isTaskDoneOnDate,
} from './taskPeriod.js';

/**
 * Pure helpers for partial subtask scoring on Overall Scores.
 * Keeps individual task streaks/consistency strict while giving partial credit
 * for completed subtasks in daily progress, 30-day score, and monthly trophy wall.
 */

export const computeSubTaskRatio = (subTasks) => {
  if (!Array.isArray(subTasks) || subTasks.length === 0) return 0;
  const done = subTasks.filter((st) => Boolean(st?.completed)).length;
  if (done <= 0) return 0;
  if (done >= subTasks.length) return 1;
  return Number((done / subTasks.length).toFixed(4));
};

export const getTaskCompletionRatioForDate = (task, dateStr, todayStr = null) => {
  if (!task || !dateStr) return 0;
  if (isTaskDoneOnDate(task, dateStr)) return 1;
  if (todayStr && dateStr === todayStr && Array.isArray(task.subTasks) && task.subTasks.length > 0) {
    return computeSubTaskRatio(task.subTasks);
  }
  const period = getPeriodDates(task, dateStr);
  const recorded = period
    ? getPeriodRecord(task.partialCompletions, period)
    : task.partialCompletions?.[dateStr];
  if (typeof recorded === 'number' && Number.isFinite(recorded) && recorded > 0) {
    return Math.min(1, recorded);
  }
  return 0;
};

export const withUpdatedPartialCompletion = (partialCompletions, dateStr, ratio) => {
  const next = partialCompletions && typeof partialCompletions === 'object'
    ? { ...partialCompletions }
    : {};
  if (dateStr && typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0 && ratio < 1) {
    next[dateStr] = Number(ratio.toFixed(4));
  } else if (dateStr) {
    delete next[dateStr];
  }
  return next;
};

/**
 * Remembers which subtasks were done on a day that was only partially completed.
 * Fully completed days are covered by completedDates, so they need no entry here.
 */
export const withUpdatedSubTaskCompletions = (subTaskCompletions, dateStr, subTasks) => {
  const next = subTaskCompletions && typeof subTaskCompletions === 'object'
    ? { ...subTaskCompletions }
    : {};
  if (!dateStr) return next;
  const list = Array.isArray(subTasks) ? subTasks : [];
  const doneIds = list.filter((st) => Boolean(st?.completed)).map((st) => st.id);
  if (doneIds.length > 0 && doneIds.length < list.length) {
    next[dateStr] = doneIds;
  } else {
    delete next[dateStr];
  }
  return next;
};

/**
 * 1 = done, 0 = not done, null = unknown (partially completed day from before
 * individual subtasks were recorded).
 */
const getSubTaskRatioForDate = (task, subTask, dateStr, todayStr) => {
  if (isTaskDoneOnDate(task, dateStr)) return 1;
  const period = getPeriodDates(task, dateStr);
  // The checkboxes show the running period, also on its earlier days.
  if (dateStr === todayStr || period?.includes(todayStr)) return subTask.completed ? 1 : 0;
  const recorded = period
    ? getPeriodRecord(task.subTaskCompletions, period)
    : task.subTaskCompletions?.[dateStr];
  if (Array.isArray(recorded)) return recorded.includes(subTask.id) ? 1 : 0;
  const partial = period ? getPeriodRecord(task.partialCompletions, period) : task.partialCompletions?.[dateStr];
  return partial > 0 ? null : 0;
};

// Subtask ids start with their creation timestamp.
const getSubTaskCreatedAt = (task, subTask) => {
  const taskCreated = new Date(task.createdAt).getTime();
  const match = /^(\d{13})-/.exec(String(subTask.id || ''));
  return match ? Math.max(taskCreated, Number(match[1])) : taskCreated;
};

const formatLocalYmd = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const computeConsistencyScore = (task, today, createdAt, getRatio) => {
  if (!task || !createdAt || task.type === 'general') {
    return { consistencyScore: null, tooltipDays: 1 };
  }
  const createdAtDate = new Date(createdAt);
  if (Number.isNaN(createdAtDate.getTime())) {
    return { consistencyScore: null, tooltipDays: 1 };
  }
  const parts = String(today || '').split('-').map(Number);
  const todayMidnight = parts.length === 3 && parts.every((n) => Number.isFinite(n))
    ? new Date(parts[0], parts[1] - 1, parts[2])
    : (() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
      })();
  const todayStr = formatLocalYmd(todayMidnight);
  const createdDay = new Date(
    createdAtDate.getFullYear(),
    createdAtDate.getMonth(),
    createdAtDate.getDate()
  );

  // Percentages start over on January 1st; streaks (taskSchedule.js) carry on.
  const yearStart = new Date(todayMidnight.getFullYear(), 0, 1);
  const carriedOver = createdDay < yearStart;
  const startDay = carriedOver ? yearStart : createdDay;

  const calendarDaysPast = Math.max(0, Math.round((todayMidnight - startDay) / (1000 * 60 * 60 * 24)));
  const tooltipDays = Math.min(30, Math.max(1, calendarDaysPast));

  // A brand new task starts at 100; an older one has no percentage on January 1st until something is done.
  if (calendarDaysPast === 0 && !carriedOver) {
    return { consistencyScore: 100, tooltipDays };
  }

  const evaluateWindow = (includeToday) => {
    const startOffset = includeToday ? 0 : 1;
    const windowDays = Math.min(30, includeToday ? calendarDaysPast + 1 : calendarDaysPast);
    let countedDays = 0;
    let completedSum = 0;
    let specificDaysCount = 0;
    const specificDays = Array.isArray(task.specificDays) ? task.specificDays : [];

    for (let i = 0; i < windowDays; i += 1) {
      const d = new Date(
        todayMidnight.getFullYear(),
        todayMidnight.getMonth(),
        todayMidnight.getDate() - (startOffset + i)
      );
      const dateStr = formatLocalYmd(d);
      const ratio = getRatio(dateStr, todayStr);
      if (ratio === null) continue;
      countedDays += 1;
      completedSum += ratio;
      if (hasWeekdays(task) && specificDays.includes(d.getDay())) {
        specificDaysCount += 1;
      }
    }

    if (countedDays === 0) return null;

    let expectedCompletions;
    switch (task.type) {
      case 'daily':
        expectedCompletions = countedDays;
        break;
      case 'weekly':
        expectedCompletions = Math.max(1, Math.floor(countedDays / 7));
        break;
      case 'x-times':
        expectedCompletions = Math.max(1, Math.floor((countedDays / 7) * (Number(task.targetCount) || 1)));
        break;
      case 'specific-days':
      case 'period':
        expectedCompletions = Math.max(1, specificDaysCount);
        break;
      default:
        return null;
    }

    return Math.min(100, Math.round((completedSum / expectedCompletions) * 100));
  };

  const todayRatio = getRatio(todayStr, todayStr);
  let score;
  if (todayRatio >= 1) {
    score = evaluateWindow(true);
  } else if (todayRatio > 0) {
    const pastScore = evaluateWindow(false);
    const withTodayScore = evaluateWindow(true);
    if (pastScore === null || withTodayScore === null) {
      return { consistencyScore: null, tooltipDays };
    }
    score = Math.max(pastScore, withTodayScore);
  } else if (calendarDaysPast === 0) {
    score = null;
  } else {
    score = evaluateWindow(false);
  }

  return { consistencyScore: score, tooltipDays };
};

// Vacation days only count when something was done on them.
const excuseVacation = (getRatio, vacationPeriods) => (dateStr, todayStr) => {
  const ratio = getRatio(dateStr, todayStr);
  return !ratio && isVacationDay(vacationPeriods, dateStr) ? null : ratio;
};

// A running period counts once it is finished, or from its last day on.
const excusePending = (task, isDone, getRatio) => (dateStr, todayStr) =>
  (isPeriodPending(task, dateStr, todayStr) && !isDone(todayStr) ? null : getRatio(dateStr, todayStr));

export const computeTaskConsistencyScore = (task, today, vacationPeriods = []) =>
  computeConsistencyScore(task, today, task?.createdAt, excusePending(
    task,
    (todayStr) => isTaskDoneOnDate(task, todayStr),
    excuseVacation(
      (dateStr, todayStr) => getTaskCompletionRatioForDate(task, dateStr, todayStr),
      vacationPeriods
    )
  ));

export const computeSubTaskConsistencyScore = (task, subTask, today, vacationPeriods = []) => {
  if (!task?.createdAt || !subTask) return { consistencyScore: null, tooltipDays: 1 };
  return computeConsistencyScore(task, today, getSubTaskCreatedAt(task, subTask), excusePending(
    task,
    // A checked subtask counts right away.
    () => Boolean(subTask.completed),
    excuseVacation(
      (dateStr, todayStr) => getSubTaskRatioForDate(task, subTask, dateStr, todayStr),
      vacationPeriods
    )
  ));
};
