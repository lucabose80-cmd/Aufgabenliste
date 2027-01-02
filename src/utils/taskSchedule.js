import { format, isSameWeek, parseISO, startOfWeek, subDays } from 'date-fns';
import { isVacationDay } from './vacation.js';
import { getPeriodDates, isPeriodPending, isTaskDoneOnDate } from './taskPeriod.js';

export { isTaskDoneOnDate };

const toYmd = (date) => format(date, 'yyyy-MM-dd');

/** Fills in list fields that old or damaged entries may lack, so views can rely on them. */
export const normalizeTask = (task) => ({
  ...task,
  type: task.type ?? (task.isDaily ? 'daily' : 'general'),
  title: typeof task.title === 'string' ? task.title : '',
  targetCount: Number(task.targetCount) || 1,
  specificDays: Array.isArray(task.specificDays) ? task.specificDays : [],
  subTasks: Array.isArray(task.subTasks) ? task.subTasks.filter(Boolean) : [],
  completedDates: Array.isArray(task.completedDates) ? task.completedDates.filter((d) => typeof d === 'string') : [],
  timerLogs: Array.isArray(task.timerLogs) ? task.timerLogs : [],
});

const getWeeklyTarget = (task) => (task.type === 'weekly' ? 1 : (parseInt(task.targetCount, 10) || 1));

const isWeeklyType = (task) => task.type === 'weekly' || task.type === 'x-times';

/** True when a weekly goal is already met in the week of the given day. */
export const isWeeklyQuotaReached = (task, day) => {
  if (!isWeeklyType(task)) return false;
  const count = (task.completedDates || []).filter((dateStr) => {
    const parsed = parseISO(dateStr);
    return !Number.isNaN(parsed.getTime()) && isSameWeek(parsed, day, { weekStartsOn: 1 });
  }).length;
  return count >= getWeeklyTarget(task);
};

/** True when the task still belongs on the given day's list (regardless of being done that day). */
export const isTaskDueOnDay = (task, day) => {
  if (task.type === 'specific-days') return (task.specificDays || []).includes(day.getDay());
  return !isWeeklyQuotaReached(task, day);
};

/** Routines that count towards the daily goal, the rhythm and the monthly score. */
export const isDailyRoutine = (task) => task.type === 'daily' || task.type === 'specific-days';

export const hasOpenSubTasks = (task) => (task.subTasks || []).some((st) => !st.completed);

const MAX_STREAK_DAYS = 3650;

const computeDayStreak = (task, today, createdStr, vacationPeriods) => {
  const completed = new Set(task.completedDates);
  const todayStr = toYmd(today);
  let count = 0;
  for (let i = 0; i < MAX_STREAK_DAYS; i += 1) {
    const day = subDays(today, i);
    const dateStr = toYmd(day);
    if (createdStr && dateStr < createdStr && i > 0) break;
    if (completed.has(dateStr) || (getPeriodDates(task, dateStr) && isTaskDoneOnDate(task, dateStr))) {
      count += 1;
      continue;
    }
    const scheduled = task.type === 'daily' || (task.specificDays || []).includes(day.getDay());
    const excused = dateStr === todayStr || isVacationDay(vacationPeriods, dateStr) ||
      isPeriodPending(task, dateStr, todayStr);
    if (scheduled && !excused) break;
  }
  return count;
};

const computeWeekStreak = (task, today, createdStr, vacationPeriods) => {
  const completed = new Set(task.completedDates);
  const target = getWeeklyTarget(task);
  let count = 0;
  for (let week = 0; week < MAX_STREAK_DAYS / 7; week += 1) {
    const monday = startOfWeek(subDays(today, week * 7), { weekStartsOn: 1 });
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => toYmd(subDays(monday, -i)));
    if (createdStr && days[6] < createdStr) break;
    if (days.filter((d) => completed.has(d)).length >= target) {
      count += 1;
      continue;
    }
    const excused = week === 0 || days.some((d) => isVacationDay(vacationPeriods, d));
    if (!excused) break;
  }
  return count;
};

/** Days (or weeks for weekly goals) in a row. Vacation neither adds to nor breaks a streak. */
export const computeTaskStreak = (task, today, vacationPeriods = []) => {
  if (task.type === 'general' || (task.completedDates || []).length === 0) return 0;
  const todayDate = parseISO(today);
  const created = task.createdAt ? new Date(task.createdAt) : null;
  const createdStr = created && !Number.isNaN(created.getTime()) ? toYmd(created) : null;
  return isWeeklyType(task)
    ? computeWeekStreak(task, todayDate, createdStr, vacationPeriods)
    : computeDayStreak(task, todayDate, createdStr, vacationPeriods);
};
