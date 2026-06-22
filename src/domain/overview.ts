import {
  addDays,
  compareIsoDates,
  formatIsoDate,
  getMonthStart,
  getNextMonthStart,
  getTodayIsoDate,
  getWeekEnd,
  getWeekStart,
  getYearEnd,
} from './date';
import { buildOccurrences, findNextOccurrenceDate, findPreviousOccurrenceDate } from './forecast';
import type {
  Category,
  Entry,
  OverviewSegment,
  OverviewSummary,
  PeriodFilter,
  PeriodRange,
  StatementRow,
} from './types';

function buildRangeLabel(range: PeriodRange, locale: string) {
  if (range.startDate === range.endDate) {
    return formatIsoDate(range.startDate, locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  if (range.startDate.slice(0, 4) === range.endDate.slice(0, 4)) {
    return `${formatIsoDate(range.startDate, locale)} - ${formatIsoDate(range.endDate, locale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })}`;
  }

  return `${formatIsoDate(range.startDate, locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })} - ${formatIsoDate(range.endDate, locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`;
}

function buildCalendarRange(period: PeriodFilter, asOfDate: string, locale: string): PeriodRange {
  if (period === 'day') {
    const range = {
      endDate: asOfDate,
      period,
      startDate: asOfDate,
      label: '',
    };

    return {
      ...range,
      label: buildRangeLabel(range, locale),
    };
  }

  if (period === 'week') {
    const range = {
      endDate: getWeekEnd(asOfDate),
      period,
      startDate: getWeekStart(asOfDate),
      label: '',
    };

    return {
      ...range,
      label: buildRangeLabel(range, locale),
    };
  }

  if (period === 'year') {
    const range = {
      endDate: getYearEnd(asOfDate),
      period,
      startDate: asOfDate,
      label: '',
    };

    return {
      ...range,
      label: buildRangeLabel(range, locale),
    };
  }

  const monthStart = getMonthStart(asOfDate);
  const range = {
    endDate: addDays(getNextMonthStart(monthStart), -1),
    period,
    startDate: monthStart,
    label: '',
  };

  return {
    ...range,
    label: buildRangeLabel(range, locale),
  };
}

function buildPayPeriodRange(primaryIncome: Entry, asOfDate: string, locale: string): PeriodRange | null {
  const previousPeriodStart = findPreviousOccurrenceDate(primaryIncome, asOfDate);
  const upcomingPeriodStart = findNextOccurrenceDate(primaryIncome, asOfDate);
  const periodStart = previousPeriodStart ?? upcomingPeriodStart;

  if (!periodStart) {
    return null;
  }

  const nextPeriodStart = findNextOccurrenceDate(primaryIncome, addDays(periodStart, 1));

  if (!nextPeriodStart) {
    return null;
  }

  const endDate = addDays(nextPeriodStart, -1);
  const range = {
    endDate,
    period: 'payPeriod' as const,
    startDate: periodStart,
    label: '',
  };

  return {
    ...range,
    label: buildRangeLabel(range, locale),
  };
}

function groupSegments(rows: StatementRow[]): OverviewSegment[] {
  const map = new Map<string, OverviewSegment>();

  for (const row of rows) {
    const existing = map.get(row.categoryId);

    if (existing) {
      existing.amountCents += row.amountCents;
      continue;
    }

    map.set(row.categoryId, {
      amountCents: row.amountCents,
      categoryColor: row.categoryColor,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
    });
  }

  return Array.from(map.values()).sort((left, right) => right.amountCents - left.amountCents);
}

export function buildOverviewSummary(params: {
  asOfDate?: string;
  categories: Category[];
  entries: Entry[];
  locale: string;
  period: PeriodFilter;
  savingsAmountCents?: number;
}): OverviewSummary {
  const asOfDate = params.asOfDate ?? getTodayIsoDate();
  const { categories, entries, locale, period } = params;
  const savingsAmountCents = Math.max(0, Math.round(params.savingsAmountCents ?? 0));
  const primaryIncome = entries.find((entry) => entry.isPrimaryIncome) ?? null;
  const range =
    period === 'payPeriod'
      ? primaryIncome
        ? buildPayPeriodRange(primaryIncome, asOfDate, locale)
        : null
      : buildCalendarRange(period, asOfDate, locale);

  if (!range) {
    return {
      currentExpenseSubtotal: 0,
      expenseSegments: [],
      hasPrimaryIncome: false,
      incomeSegments: [],
      period,
      range: null,
      savingsAmountCents,
      spendingMoney: 0,
      statementRows: [],
      totalExpenses: 0,
      totalIncome: 0,
      upcomingExpenseSubtotal: 0,
    };
  }

  const endExclusive = addDays(range.endDate, 1);
  const occurrences = buildOccurrences(entries, categories, range.startDate, endExclusive);
  const statementRows: StatementRow[] = occurrences
    .filter((occurrence) => compareIsoDates(occurrence.date, asOfDate) <= 0)
    .map((occurrence) => ({
      amountCents: occurrence.amountCents,
      categoryColor: occurrence.categoryColor,
      categoryId: occurrence.categoryId,
      categoryName: occurrence.categoryName,
      date: occurrence.date,
      entryId: occurrence.entryId,
      id: `${occurrence.entryId}-${occurrence.date}-${occurrence.kind}`,
      kind: occurrence.kind,
      note: occurrence.note,
    }))
    .sort((left, right) => {
      const dateComparison = compareIsoDates(right.date, left.date);

      if (dateComparison !== 0) {
        return dateComparison;
      }

      return right.amountCents - left.amountCents;
    });

  const expenseOccurrences = occurrences.filter((occurrence) => occurrence.kind === 'expense');
  const incomeOccurrences = occurrences.filter((occurrence) => occurrence.kind === 'income');
  const currentExpenseSubtotal = expenseOccurrences
    .filter((occurrence) => compareIsoDates(occurrence.date, asOfDate) <= 0)
    .reduce((total, occurrence) => total + occurrence.amountCents, 0);
  const upcomingExpenseSubtotal = expenseOccurrences
    .filter((occurrence) => compareIsoDates(occurrence.date, asOfDate) > 0)
    .reduce((total, occurrence) => total + occurrence.amountCents, 0);
  const regularIncomeTotal = incomeOccurrences.reduce((total, occurrence) => total + occurrence.amountCents, 0);
  const totalIncome = regularIncomeTotal + savingsAmountCents;
  const totalExpenses = currentExpenseSubtotal + upcomingExpenseSubtotal;
  const savingsCategory = categories.find((category) => category.id === 'income-savings') ?? null;
  const incomeSegmentRows = incomeOccurrences.map((occurrence) => ({
    amountCents: occurrence.amountCents,
    categoryColor: occurrence.categoryColor,
    categoryId: occurrence.categoryId,
    categoryName: occurrence.categoryName,
    date: occurrence.date,
    entryId: occurrence.entryId,
    id: `${occurrence.entryId}-${occurrence.date}-income`,
    kind: occurrence.kind,
    note: occurrence.note,
  }));

  if (savingsAmountCents > 0) {
    incomeSegmentRows.push({
      amountCents: savingsAmountCents,
      categoryColor: savingsCategory?.color ?? '#d38cff',
      categoryId: savingsCategory?.id ?? 'income-savings',
      categoryName: savingsCategory?.name ?? 'Savings',
      date: asOfDate,
      entryId: 'savings-balance',
      id: 'savings-balance-income',
      kind: 'income',
      note: '',
    });
  }

  return {
    currentExpenseSubtotal,
    expenseSegments: groupSegments(
      expenseOccurrences.map((occurrence) => ({
        amountCents: occurrence.amountCents,
        categoryColor: occurrence.categoryColor,
        categoryId: occurrence.categoryId,
        categoryName: occurrence.categoryName,
        date: occurrence.date,
        entryId: occurrence.entryId,
        id: `${occurrence.entryId}-${occurrence.date}-expense`,
        kind: occurrence.kind,
        note: occurrence.note,
      }))
    ),
    hasPrimaryIncome: Boolean(primaryIncome),
    incomeSegments: groupSegments(incomeSegmentRows),
    period,
    range: {
      ...range,
      label: range.label || buildRangeLabel(range, locale),
    },
    savingsAmountCents,
    spendingMoney: regularIncomeTotal + savingsAmountCents - totalExpenses,
    statementRows,
    totalExpenses,
    totalIncome,
    upcomingExpenseSubtotal,
  };
}
