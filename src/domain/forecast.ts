import {
  addDays,
  addMonths,
  buildIsoDate,
  compareIsoDates,
  differenceInDays,
  getDayOfMonth,
  getDaysInMonth,
  getMonthStart,
  getNextMonthStart,
  parseIsoDate,
} from './date';
import type { Category, Entry, Occurrence } from './types';

function isOccurrenceWithinEntryBounds(entry: Entry, occurrenceDate: string) {
  return (
    compareIsoDates(occurrenceDate, entry.startDate) >= 0 &&
    (!entry.endDate || compareIsoDates(occurrenceDate, entry.endDate) <= 0)
  );
}

function buildMonthlyDates(entry: Entry, windowStart: string, windowEnd: string) {
  const dates: string[] = [];
  const anchorDay = getDayOfMonth(entry.startDate);
  let cursor = getMonthStart(entry.startDate);

  while (compareIsoDates(cursor, windowEnd) < 0) {
    const candidate = addMonths(cursor, 0, anchorDay);

    if (
      compareIsoDates(candidate, windowStart) >= 0 &&
      compareIsoDates(candidate, windowEnd) < 0 &&
      isOccurrenceWithinEntryBounds(entry, candidate)
    ) {
      dates.push(candidate);
    }

    cursor = getNextMonthStart(cursor);
  }

  return dates;
}

function buildSemimonthlyDates(entry: Entry, windowStart: string, windowEnd: string) {
  const dates: string[] = [];
  const primaryDay = getDayOfMonth(entry.startDate);
  const secondaryDay =
    entry.secondaryDayOfMonth ?? Math.min(primaryDay + 14, getDaysInMonth(2000, 0));
  let cursor = getMonthStart(entry.startDate);

  while (compareIsoDates(cursor, windowEnd) < 0) {
    const date = parseIsoDate(cursor);
    const year = date.getUTCFullYear();
    const monthIndex = date.getUTCMonth();
    const candidates = Array.from(
      new Set([
        buildIsoDate(year, monthIndex, primaryDay),
        buildIsoDate(year, monthIndex, secondaryDay),
      ])
    ).sort(compareIsoDates);

    for (const candidate of candidates) {
      if (
        compareIsoDates(candidate, windowStart) >= 0 &&
        compareIsoDates(candidate, windowEnd) < 0 &&
        isOccurrenceWithinEntryBounds(entry, candidate)
      ) {
        dates.push(candidate);
      }
    }

    cursor = getNextMonthStart(cursor);
  }

  return dates;
}

export function expandEntryOccurrenceDates(entry: Entry, windowStart: string, windowEnd: string) {
  if (
    compareIsoDates(windowEnd, entry.startDate) <= 0 ||
    (entry.endDate && compareIsoDates(windowStart, entry.endDate) > 0)
  ) {
    return [];
  }

  if (entry.recurrence === 'none') {
    if (
      compareIsoDates(entry.startDate, windowStart) >= 0 &&
      compareIsoDates(entry.startDate, windowEnd) < 0
    ) {
      return [entry.startDate];
    }

    return [];
  }

  if (entry.recurrence === 'weekly' || entry.recurrence === 'biweekly') {
    const intervalDays = entry.recurrence === 'weekly' ? 7 : 14;
    const dates: string[] = [];
    let cursor = entry.startDate;

    while (compareIsoDates(cursor, windowStart) < 0) {
      cursor = addDays(cursor, intervalDays);
    }

    while (
      compareIsoDates(cursor, windowEnd) < 0 &&
      (!entry.endDate || compareIsoDates(cursor, entry.endDate) <= 0)
    ) {
      dates.push(cursor);
      cursor = addDays(cursor, intervalDays);
    }

    return dates;
  }

  if (entry.recurrence === 'monthly') {
    return buildMonthlyDates(entry, windowStart, windowEnd);
  }

  return buildSemimonthlyDates(entry, windowStart, windowEnd);
}

export function findNextOccurrenceDate(entry: Entry, asOfDate: string) {
  if (entry.recurrence === 'none') {
    return compareIsoDates(entry.startDate, asOfDate) >= 0 ? entry.startDate : null;
  }

  if (entry.recurrence === 'weekly' || entry.recurrence === 'biweekly') {
    const intervalDays = entry.recurrence === 'weekly' ? 7 : 14;

    if (compareIsoDates(asOfDate, entry.startDate) <= 0) {
      return entry.startDate;
    }

    const daysSinceStart = differenceInDays(entry.startDate, asOfDate);
    const cycles = Math.ceil(daysSinceStart / intervalDays);
    const candidate = addDays(entry.startDate, cycles * intervalDays);

    if (entry.endDate && compareIsoDates(candidate, entry.endDate) > 0) {
      return null;
    }

    return candidate;
  }

  const horizonEnd = addMonths(asOfDate, 36, getDayOfMonth(asOfDate));
  return expandEntryOccurrenceDates(entry, asOfDate, horizonEnd)[0] ?? null;
}

export function findPreviousOccurrenceDate(entry: Entry, asOfDate: string) {
  if (entry.recurrence === 'none') {
    return compareIsoDates(entry.startDate, asOfDate) <= 0 ? entry.startDate : null;
  }

  if (entry.recurrence === 'weekly' || entry.recurrence === 'biweekly') {
    const intervalDays = entry.recurrence === 'weekly' ? 7 : 14;

    if (compareIsoDates(asOfDate, entry.startDate) < 0) {
      return null;
    }

    const daysSinceStart = differenceInDays(entry.startDate, asOfDate);
    const cycles = Math.floor(daysSinceStart / intervalDays);
    const candidate = addDays(entry.startDate, cycles * intervalDays);

    if (entry.endDate && compareIsoDates(candidate, entry.endDate) > 0) {
      return null;
    }

    return candidate;
  }

  const lookbackStart = addMonths(asOfDate, -36, getDayOfMonth(asOfDate));
  const lookbackEnd = addDays(asOfDate, 1);
  const occurrences = expandEntryOccurrenceDates(entry, lookbackStart, lookbackEnd);

  return occurrences[occurrences.length - 1] ?? null;
}

export function buildOccurrences(
  entries: Entry[],
  categories: Category[],
  windowStart: string,
  windowEnd: string,
  kind?: 'income' | 'expense'
) {
  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const occurrences: Occurrence[] = [];

  for (const entry of entries) {
    if (kind && entry.kind !== kind) {
      continue;
    }

    const category = categoryMap.get(entry.categoryId);

    for (const date of expandEntryOccurrenceDates(entry, windowStart, windowEnd)) {
      occurrences.push({
        amountCents: entry.amountCents,
        categoryColor: category?.color ?? '#7c7c7c',
        categoryId: entry.categoryId,
        categoryName: category?.name ?? 'Uncategorized',
        date,
        entryId: entry.id,
        isPrimaryIncome: entry.isPrimaryIncome,
        kind: entry.kind,
        note: entry.note,
      });
    }
  }

  return occurrences.sort((left, right) => {
    const dateComparison = compareIsoDates(left.date, right.date);

    if (dateComparison !== 0) {
      return dateComparison;
    }

    return right.amountCents - left.amountCents;
  });
}
