/**
 * Task type "period" (e.g. Fr to So): the checks carry over inside the time span and the task
 * only has to be finished by its last day. `specificDays` holds the weekdays in order, start first.
 * No imports, so the cron function can use this file too.
 */

const pad = (n) => String(n).padStart(2, '0');

const addDaysToYmd = (dateStr, days) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const weekdayOf = (dateStr) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

/** Types that are only due on the weekdays in `specificDays`. */
export const hasWeekdays = (task) => task?.type === 'specific-days' || task?.type === 'period';

/** Weekdays from `from` to `to` (0 = Sunday), also across the week end. */
export const getWeekdayRange = (from, to) =>
  Array.from({ length: ((to - from + 7) % 7) + 1 }, (_, i) => (from + i) % 7);

/** All days of the period the date belongs to, oldest first; null when the date is not part of one. */
export const getPeriodDates = (task, dateStr) => {
  const days = task?.type === 'period' ? task.specificDays || [] : [];
  if (!dateStr || days.length < 2) return null;
  const position = days.indexOf(weekdayOf(dateStr));
  return position < 0 ? null : days.map((_, i) => addDaysToYmd(dateStr, i - position));
};

export const isSamePeriod = (task, dateA, dateB) => Boolean(getPeriodDates(task, dateA)?.includes(dateB));

const isMarkedDone = (task, dateStr) =>
  (task.completedDates || []).includes(dateStr) ||
  Boolean(task.isShared && task.completedByMap && task.completedByMap[dateStr]);

/** Done on that day, or on any other day of its period. */
export const isTaskDoneOnDate = (task, dateStr) =>
  (getPeriodDates(task, dateStr) || [dateStr]).some((date) => isMarkedDone(task, date));

/** True for a day of a still running, unfinished period that must not count against anything yet. */
export const isPeriodPending = (task, dateStr, todayStr) => {
  const dates = getPeriodDates(task, dateStr);
  if (!dates || !todayStr || !dates.includes(todayStr) || isTaskDoneOnDate(task, todayStr)) return false;
  // The last day itself counts like any other due day.
  return !(dateStr === todayStr && todayStr === dates[dates.length - 1]);
};

/** The value recorded last within the period (checks add up over its days). */
export const getPeriodRecord = (records, dates) => {
  for (let i = dates.length - 1; i >= 0; i -= 1) {
    const value = records?.[dates[i]];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
};

/** Drops entries of the other days in the period, so only the newest state remains. */
export const withoutOtherPeriodDays = (records, task, dateStr) => {
  const next = { ...(records || {}) };
  (getPeriodDates(task, dateStr) || []).forEach((date) => {
    if (date !== dateStr) delete next[date];
  });
  return next;
};
