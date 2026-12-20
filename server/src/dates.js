import { HttpError } from './errors.js';

export function createCalendar(timeZone) {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  return (instant = new Date()) => format.format(instant);
}

export function validateDate(value, today) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    throw new HttpError(400, 'Please enter a valid date.', 'date');
  }
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'Please enter a valid date.', 'date');
  }
  if (value > today) throw new HttpError(400, 'Date cannot be in the future.', 'date');
  return value;
}

export function reportRanges(date) {
  const monthStart = date.slice(0, 7) + '-01';
  const previousEnd = new Date(monthStart + 'T00:00:00Z');
  previousEnd.setUTCDate(0);
  const end = previousEnd.toISOString().slice(0, 10);

  return {
    daily: { start: date, end: date },
    monthToDate: { start: monthStart, end: date },
    monthly: { start: end.slice(0, 7) + '-01', end },
  };
}
