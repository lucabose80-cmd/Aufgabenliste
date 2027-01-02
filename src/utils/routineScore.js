import { format } from 'date-fns';
import { getTaskCompletionRatioForDate } from './taskScoring.js';
import { isDailyRoutine } from './taskSchedule.js';
import { isVacationDay } from './vacation.js';
import { hasWeekdays, isPeriodPending } from './taskPeriod.js';

const toYmd = (date) => format(date, 'yyyy-MM-dd');

/**
 * Completion ratios (0 to 1) of all routines that counted on the given day.
 * Routines nobody did during vacation do not count.
 */
const getDayRatios = (tasks, day, today, vacationPeriods) => {
  const dateStr = toYmd(day);
  const excused = isVacationDay(vacationPeriods, dateStr);
  return tasks
    .filter((task) => {
      if (!isDailyRoutine(task)) return false;
      if (hasWeekdays(task) && !(task.specificDays || []).includes(day.getDay())) return false;
      const created = task.createdAt ? new Date(task.createdAt) : null;
      if (isPeriodPending(task, dateStr, today)) return false;
      return !created || Number.isNaN(created.getTime()) || dateStr >= toYmd(created);
    })
    .map((task) => getTaskCompletionRatioForDate(task, dateStr, today))
    .filter((ratio) => ratio > 0 || !excused);
};

/** { total, done, percent } for one day; percent includes partly finished routines. */
export const computeDayProgress = (tasks, day, today, vacationPeriods = []) => {
  const ratios = getDayRatios(tasks, day, today, vacationPeriods);
  const sum = ratios.reduce((acc, ratio) => acc + ratio, 0);
  const done = ratios.filter((ratio) => ratio >= 1).length;
  const rounded = ratios.length > 0 ? Math.round((sum / ratios.length) * 100) : 0;
  return {
    total: ratios.length,
    done,
    percent: ratios.length > 0 && done === ratios.length ? 100 : Math.min(99, rounded),
    hasPartialCredit: sum > done,
  };
};

export const isPerfectDay = (tasks, day, today, vacationPeriods = []) => {
  const { total, done } = computeDayProgress(tasks, day, today, vacationPeriods);
  return total > 0 && done === total;
};

/** Average completion over several days in percent, or null when nothing counted. */
export const computePeriodScore = (tasks, days, today, vacationPeriods = []) => {
  const ratios = days.flatMap((day) => getDayRatios(tasks, day, today, vacationPeriods));
  if (ratios.length === 0) return null;
  return Math.round((ratios.reduce((acc, ratio) => acc + ratio, 0) / ratios.length) * 100);
};

export const getScoreBadge = (score) => {
  if (score >= 90) return { label: 'S-Tier', color: '#ffd700', icon: '🌟' };
  if (score >= 75) return { label: 'Gold', color: '#ffb347', icon: '🏆' };
  if (score >= 50) return { label: 'Silber', color: '#c0c0c0', icon: '🥈' };
  return { label: 'Bronze', color: '#cd7f32', icon: '🥉' };
};
