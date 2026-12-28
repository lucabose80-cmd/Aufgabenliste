import { format, parseISO, subDays } from 'date-fns';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Periods look like { start: 'yyyy-MM-dd', end: 'yyyy-MM-dd' | null }, both days included. */
export const normalizeVacationPeriods = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p) => p && DATE_PATTERN.test(p.start) && (!p.end || (DATE_PATTERN.test(p.end) && p.end >= p.start)))
    .map((p) => ({ start: p.start, end: p.end || null }));
};

export const isVacationDay = (periods, dateStr) =>
  (periods || []).some((p) => dateStr >= p.start && (!p.end || dateStr <= p.end));

export const hasOpenVacation = (periods) => (periods || []).some((p) => !p.end);

export const startVacation = (periods, today) =>
  hasOpenVacation(periods) ? periods : [...periods, { start: today, end: null }];

/** The day on which vacation ends counts as a normal day again. */
export const endVacation = (periods, today) => {
  const lastDay = format(subDays(parseISO(today), 1), 'yyyy-MM-dd');
  return periods
    .map((p) => (p.end ? p : { ...p, end: lastDay }))
    .filter((p) => p.end >= p.start);
};
