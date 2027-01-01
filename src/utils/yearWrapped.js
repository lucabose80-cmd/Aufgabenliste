import { eachDayOfInterval, format } from 'date-fns';
import { computePeriodScore, isPerfectDay } from './routineScore.js';
import { isDailyRoutine, isTaskDoneOnDate } from './taskSchedule.js';
import { isVacationDay } from './vacation.js';

const toYmd = (date) => format(date, 'yyyy-MM-dd');

/** Past years with at least one completion, newest first. */
export const getWrappedYears = (tasks, today) => {
  const currentYear = Number(today.slice(0, 4));
  const years = new Set();
  tasks.forEach((task) => {
    (task.completedDates || []).forEach((date) => {
      const year = Number(date.slice(0, 4));
      if (year && year < currentYear) years.add(year);
    });
  });
  return [...years].sort((a, b) => b - a);
};

/** Longest run of one daily routine inside the given days. */
const longestRun = (task, days, vacationPeriods) => {
  let best = 0;
  let run = 0;
  days.forEach((day) => {
    const dateStr = toYmd(day);
    if (isTaskDoneOnDate(task, dateStr)) {
      run += 1;
      best = Math.max(best, run);
    } else if (
      (task.type === 'daily' || (task.specificDays || []).includes(day.getDay())) &&
      !isVacationDay(vacationPeriods, dateStr)
    ) {
      run = 0;
    }
  });
  return best;
};

export const computeYearWrapped = (tasks, year, today, vacationPeriods = []) => {
  const days = eachDayOfInterval({ start: new Date(year, 0, 1), end: new Date(year, 11, 31) });
  const prefix = `${year}-`;

  const routines = tasks.filter(isDailyRoutine);
  const completions = tasks.reduce(
    (sum, task) => sum + (task.completedDates || []).filter((d) => d.startsWith(prefix)).length,
    0
  );

  const months = Array.from({ length: 12 }, (_, month) => ({
    month,
    score: computePeriodScore(tasks, days.filter((d) => d.getMonth() === month), today, vacationPeriods),
  })).filter((m) => m.score !== null);
  const bestMonth = months.reduce((best, m) => (!best || m.score > best.score ? m : best), null);

  const topRoutines = routines
    .map((task) => ({
      id: task.id,
      title: task.title,
      score: computePeriodScore([task], days, today, vacationPeriods),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const longestStreak = routines.reduce((best, task) => {
    const length = longestRun(task, days, vacationPeriods);
    return length > (best?.days || 0) ? { title: task.title, days: length } : best;
  }, null);

  return {
    year,
    score: computePeriodScore(tasks, days, today, vacationPeriods),
    completions,
    perfectDays: days.filter((day) => isPerfectDay(tasks, day, today, vacationPeriods)).length,
    bestMonth,
    topRoutines,
    longestStreak,
  };
};
