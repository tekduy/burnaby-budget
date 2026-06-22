import type { ThemeName, ThemePreference } from '../theme';

export type EntryKind = 'income' | 'expense';

export type Recurrence = 'none' | 'weekly' | 'biweekly' | 'monthly' | 'semimonthly';

export type PeriodFilter = 'day' | 'week' | 'payPeriod' | 'month' | 'year';

export type Category = {
  id: string;
  name: string;
  kind: EntryKind;
  color: string;
  archived: boolean;
};

export type Entry = {
  id: string;
  kind: EntryKind;
  amountCents: number;
  note: string;
  categoryId: string;
  startDate: string;
  endDate: string | null;
  recurrence: Recurrence;
  secondaryDayOfMonth: number | null;
  isPrimaryIncome: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Occurrence = {
  entryId: string;
  kind: EntryKind;
  amountCents: number;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  note: string;
  date: string;
  isPrimaryIncome: boolean;
};

export type OverviewSegment = {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  amountCents: number;
};

export type StatementRow = {
  id: string;
  entryId: string;
  kind: EntryKind;
  amountCents: number;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  note: string;
  date: string;
};

export type PeriodRange = {
  period: PeriodFilter;
  label: string;
  startDate: string;
  endDate: string;
};

export type OverviewSummary = {
  period: PeriodFilter;
  range: PeriodRange | null;
  hasPrimaryIncome: boolean;
  incomeSegments: OverviewSegment[];
  expenseSegments: OverviewSegment[];
  savingsAmountCents: number;
  totalIncome: number;
  currentExpenseSubtotal: number;
  upcomingExpenseSubtotal: number;
  totalExpenses: number;
  spendingMoney: number;
  statementRows: StatementRow[];
};

export type EntryDraft = {
  id?: string;
  kind: EntryKind;
  amountCents: number;
  note: string;
  categoryId: string;
  startDate: string;
  endDate: string | null;
  recurrence: Recurrence;
  secondaryDayOfMonth: number | null;
  isPrimaryIncome: boolean;
};

export type CategoryDraft = {
  id?: string;
  name: string;
  kind: EntryKind;
  color: string;
  archived?: boolean;
};

export type EntryFilters = {
  categoryId?: string;
  includeArchived?: boolean;
  kind?: EntryKind;
  searchText?: string;
};

export type CategoryFilters = {
  includeArchived?: boolean;
  kind?: EntryKind;
};

type BaseBackupPayload = {
  exportedAt: string;
  themeName: ThemeName;
  themePreference?: ThemePreference;
  categories: Category[];
  entries: Entry[];
};

export type BackupPayloadV1 = BaseBackupPayload & {
  version: 1;
};

export type BackupPayloadV2 = BaseBackupPayload & {
  version: 2;
  savingsAmountCents: number;
};

export type BackupPayload = BackupPayloadV1 | BackupPayloadV2;
