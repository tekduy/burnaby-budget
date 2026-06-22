const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function getTodayIsoDate(now = new Date()) {
  const year = now.getFullYear();
  const month = `${now.getMonth() + 1}`.padStart(2, '0');
  const day = `${now.getDate()}`.padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function isIsoDate(value: string) {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }

  const parsed = parseIsoDate(value);
  return toIsoDate(parsed) === value;
}

export function parseIsoDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function compareIsoDates(left: string, right: string) {
  return left.localeCompare(right);
}

export function addDays(value: string, days: number) {
  const date = parseIsoDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

export function addMonths(value: string, months: number, preferredDay?: number) {
  const date = parseIsoDate(value);
  const year = date.getUTCFullYear();
  const monthIndex = date.getUTCMonth() + months;
  const day = preferredDay ?? date.getUTCDate();

  return buildIsoDate(year, monthIndex, day);
}

export function buildIsoDate(year: number, monthIndex: number, day: number) {
  const normalizedYear = year + Math.floor(monthIndex / 12);
  const normalizedMonth = ((monthIndex % 12) + 12) % 12;
  const clampedDay = Math.max(1, Math.min(day, getDaysInMonth(normalizedYear, normalizedMonth)));

  return toIsoDate(new Date(Date.UTC(normalizedYear, normalizedMonth, clampedDay)));
}

export function getDaysInMonth(year: number, monthIndex: number) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function getDayOfMonth(value: string) {
  return parseIsoDate(value).getUTCDate();
}

export function getMonthStart(value: string) {
  const date = parseIsoDate(value);
  return buildIsoDate(date.getUTCFullYear(), date.getUTCMonth(), 1);
}

export function getNextMonthStart(value: string) {
  return addMonths(getMonthStart(value), 1, 1);
}

export function getYearStart(value: string) {
  const date = parseIsoDate(value);
  return buildIsoDate(date.getUTCFullYear(), 0, 1);
}

export function getYearEnd(value: string) {
  const date = parseIsoDate(value);
  return buildIsoDate(date.getUTCFullYear(), 11, 31);
}

export function getWeekStart(value: string) {
  const date = parseIsoDate(value);
  const dayIndex = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayIndex);
  return toIsoDate(date);
}

export function getWeekEnd(value: string) {
  return addDays(getWeekStart(value), 6);
}

export function differenceInDays(start: string, end: string) {
  const startDate = parseIsoDate(start);
  const endDate = parseIsoDate(end);
  return Math.round((endDate.getTime() - startDate.getTime()) / 86400000);
}

export function formatIsoDate(
  value: string,
  locale: string,
  options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
  }
) {
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: 'UTC',
  }).format(parseIsoDate(value));
}
