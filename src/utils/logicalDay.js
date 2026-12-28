import { format, subHours } from 'date-fns';

export const DEFAULT_RESET_HOUR = 3;

/** 0 is a valid reset hour (midnight), so `value || 3` must never be used. */
export const normalizeResetHour = (value, fallback = DEFAULT_RESET_HOUR) => {
  if (value === null || value === undefined || value === '') return fallback;
  const hour = Math.round(Number(value));
  return Number.isFinite(hour) && hour >= 0 && hour <= 23 ? hour : fallback;
};

export const getLogicalNow = (resetHour, now = new Date()) => subHours(now, normalizeResetHour(resetHour));

export const getLogicalDateString = (resetHour, now = new Date()) =>
  format(getLogicalNow(resetHour, now), 'yyyy-MM-dd');
