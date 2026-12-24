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
  if (
    (task.completedDates || []).includes(dateStr) ||
    Boolean(task.isShared && task.completedByMap && task.completedByMap[dateStr])
  ) {
    return 1;
  }
  if (todayStr && dateStr === todayStr && Array.isArray(task.subTasks) && task.subTasks.length > 0) {
    return computeSubTaskRatio(task.subTasks);
  }
  const recorded = task.partialCompletions?.[dateStr];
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

const formatLocalYmd = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const computeTaskConsistencyScore = (task, today) => {
  if (!task || !task.createdAt || task.type === 'general') {
    return { consistencyScore: null, tooltipDays: 1 };
  }
  const createdAtDate = new Date(task.createdAt);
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

  const calendarDaysPast = Math.max(0, Math.round((todayMidnight - createdDay) / (1000 * 60 * 60 * 24)));
  const tooltipDays = Math.min(30, Math.max(1, calendarDaysPast));

  if (calendarDaysPast === 0) {
    return { consistencyScore: 100, tooltipDays };
  }

  const evaluateWindow = (includeToday) => {
    const startOffset = includeToday ? 0 : 1;
    const windowDays = Math.min(30, includeToday ? calendarDaysPast + 1 : calendarDaysPast);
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
      completedSum += getTaskCompletionRatioForDate(task, dateStr, todayStr);
      if (task.type === 'specific-days' && specificDays.includes(d.getDay())) {
        specificDaysCount += 1;
      }
    }

    let expectedCompletions;
    switch (task.type) {
      case 'daily':
        expectedCompletions = windowDays;
        break;
      case 'weekly':
        expectedCompletions = Math.max(1, Math.floor(windowDays / 7));
        break;
      case 'x-times':
        expectedCompletions = Math.max(1, Math.floor((windowDays / 7) * (Number(task.targetCount) || 1)));
        break;
      case 'specific-days':
        expectedCompletions = Math.max(1, specificDaysCount);
        break;
      default:
        return null;
    }

    return Math.min(100, Math.round((completedSum / expectedCompletions) * 100));
  };

  const todayRatio = getTaskCompletionRatioForDate(task, todayStr, todayStr);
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
  } else {
    score = evaluateWindow(false);
  }

  return { consistencyScore: score, tooltipDays };
};
