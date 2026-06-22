import { getLocales } from 'expo-localization';

import { compareCategories, isSavingsCategory } from '../domain/categories';
import { getTodayIsoDate } from '../domain/date';
import { buildOverviewSummary } from '../domain/overview';
import type {
  BackupPayload,
  Category,
  CategoryDraft,
  CategoryFilters,
  Entry,
  EntryDraft,
  EntryFilters,
  OverviewSummary,
  PeriodFilter,
} from '../domain/types';
import {
  DEFAULT_THEME_NAME,
  DEFAULT_THEME_PREFERENCE,
  isThemeName,
  isThemePreference,
  type ThemeName,
  type ThemePreference,
} from '../theme';
import { applyDefaultCategoryMigrations, DEFAULT_CATEGORY_VERSION } from './seed';
import { normalizeSavingsAmountCents, normalizeSavingsState, SAVINGS_AMOUNT_KEY } from './savings';
import { getDatabase } from './database';

type AppSnapshot = {
  categories: Category[];
  currencyCode: string;
  entries: Entry[];
  locale: string;
  overviewSummary: OverviewSummary;
  primaryIncome: Entry | null;
  savingsAmountCents: number;
};

function generateId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeEntry(row: {
  amount_cents: number;
  category_id: string;
  created_at: string;
  end_date: string | null;
  id: string;
  is_primary_paycheque: number;
  kind: 'income' | 'expense';
  note: string;
  recurrence: Entry['recurrence'];
  secondary_day_of_month: number | null;
  start_date: string;
  updated_at: string;
}): Entry {
  return {
    amountCents: row.amount_cents,
    categoryId: row.category_id,
    createdAt: row.created_at,
    endDate: row.end_date,
    id: row.id,
    isPrimaryIncome: Boolean(row.is_primary_paycheque),
    kind: row.kind,
    note: row.note,
    recurrence: row.recurrence,
    secondaryDayOfMonth: row.secondary_day_of_month,
    startDate: row.start_date,
    updatedAt: row.updated_at,
  };
}

function normalizeCategory(row: {
  archived: number;
  color: string;
  id: string;
  kind: 'income' | 'expense';
  name: string;
}): Category {
  return {
    archived: Boolean(row.archived),
    color: row.color,
    id: row.id,
    kind: row.kind,
    name: row.name,
  };
}

function getLocaleSnapshot() {
  const locale = getLocales()[0]?.languageTag ?? 'en-US';
  const currencyCode = getLocales()[0]?.currencyCode ?? 'USD';

  return {
    currencyCode,
    locale,
  };
}

async function getStoredSavingsAmount(database: Awaited<ReturnType<typeof getDatabase>>) {
  const row = await database.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_preferences WHERE key = ?',
    SAVINGS_AMOUNT_KEY
  );
  const parsed = Number.parseInt(row?.value ?? '0', 10);

  return normalizeSavingsAmountCents(parsed);
}

async function saveStoredSavingsAmount(
  database: Awaited<ReturnType<typeof getDatabase>>,
  amountCents: number
) {
  await database.runAsync(
    `
      INSERT INTO app_preferences (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `,
    SAVINGS_AMOUNT_KEY,
    String(normalizeSavingsAmountCents(amountCents))
  );
}

export async function getSelectedTheme(): Promise<ThemeName> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_preferences WHERE key = ?',
    'theme_name'
  );

  return isThemeName(row?.value) ? row.value : DEFAULT_THEME_NAME;
}

export async function saveSelectedTheme(themeName: ThemeName) {
  const database = await getDatabase();

  await database.runAsync(
    `
      INSERT INTO app_preferences (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `,
    'theme_name',
    themeName
  );
}

export async function getThemePreference(): Promise<ThemePreference> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_preferences WHERE key = ?',
    'theme_preference'
  );

  return isThemePreference(row?.value) ? row.value : DEFAULT_THEME_PREFERENCE;
}

export async function saveThemePreference(themePreference: ThemePreference) {
  const database = await getDatabase();

  await database.runAsync(
    `
      INSERT INTO app_preferences (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `,
    'theme_preference',
    themePreference
  );
}

export async function listCategories(filters: CategoryFilters = {}) {
  const database = await getDatabase();
  const includeArchived = filters.includeArchived ?? true;
  const values: Array<string | number> = [];
  const clauses: string[] = [];

  if (!includeArchived) {
    clauses.push('archived = 0');
  }

  if (filters.kind) {
    clauses.push('kind = ?');
    values.push(filters.kind);
  }

  const rows = await database.getAllAsync<{
    archived: number;
    color: string;
    id: string;
    kind: 'income' | 'expense';
    name: string;
  }>(
    `
      SELECT id, name, kind, color, archived
      FROM categories
      ${clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''}
      ORDER BY archived ASC, name ASC
    `,
    ...values
  );

  return rows.map(normalizeCategory).sort(compareCategories);
}

export async function saveCategory(input: CategoryDraft) {
  const database = await getDatabase();
  const id = input.id ?? generateId('category');
  const existingCategory = input.id
    ? await database.getFirstAsync<{
        id: string;
        kind: 'income' | 'expense';
        name: string;
      }>(
        `
          SELECT id, kind, name
          FROM categories
          WHERE id = ?
        `,
        input.id
      )
    : null;
  const archived = existingCategory && isSavingsCategory(existingCategory) ? false : Boolean(input.archived);

  await database.runAsync(
    `
      INSERT INTO categories (id, name, kind, color, archived)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        kind = excluded.kind,
        color = excluded.color,
        archived = excluded.archived
    `,
    id,
    input.name.trim(),
    input.kind,
    input.color,
    archived ? 1 : 0
  );

  return id;
}

export async function deleteCategory(id: string) {
  const database = await getDatabase();
  const category = await database.getFirstAsync<{
    id: string;
    kind: 'income' | 'expense';
    name: string;
  }>(
    `
      SELECT id, kind, name
      FROM categories
      WHERE id = ?
    `,
    id
  );

  if (category && isSavingsCategory(category)) {
    throw new Error('The Savings category cannot be deleted.');
  }

  const linkedEntries = await database.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM entries WHERE category_id = ?',
    id
  );

  if ((linkedEntries?.count ?? 0) > 0) {
    throw new Error('This category is still used by saved entries.');
  }

  await database.runAsync('DELETE FROM categories WHERE id = ?', id);
}

export async function listEntries(filters: EntryFilters = {}) {
  const database = await getDatabase();
  const includeArchived = filters.includeArchived ?? true;
  const values: Array<string | number> = [];
  const clauses: string[] = [];

  if (filters.kind) {
    clauses.push('entries.kind = ?');
    values.push(filters.kind);
  }

  if (filters.categoryId) {
    clauses.push('entries.category_id = ?');
    values.push(filters.categoryId);
  }

  if (!includeArchived) {
    clauses.push('categories.archived = 0');
  }

  if (filters.searchText) {
    clauses.push('(entries.note LIKE ? OR categories.name LIKE ?)');
    const search = `%${filters.searchText.trim()}%`;
    values.push(search, search);
  }

  const rows = await database.getAllAsync<{
    amount_cents: number;
    category_id: string;
    created_at: string;
    end_date: string | null;
    id: string;
    is_primary_paycheque: number;
    kind: 'income' | 'expense';
    note: string;
    recurrence: Entry['recurrence'];
    secondary_day_of_month: number | null;
    start_date: string;
    updated_at: string;
  }>(
    `
      SELECT
        entries.id,
        entries.kind,
        entries.amount_cents,
        entries.note,
        entries.category_id,
        entries.start_date,
        entries.end_date,
        entries.recurrence,
        entries.secondary_day_of_month,
        entries.is_primary_paycheque,
        entries.created_at,
        entries.updated_at
      FROM entries
      INNER JOIN categories ON categories.id = entries.category_id
      ${clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''}
      ORDER BY entries.start_date DESC, entries.created_at DESC
    `,
    ...values
  );

  return rows.map(normalizeEntry);
}

export async function saveEntry(input: EntryDraft) {
  if (input.isPrimaryIncome && (input.kind !== 'income' || input.recurrence === 'none')) {
    throw new Error('Primary recurring income entries must be recurring income.');
  }

  const database = await getDatabase();
  const category = await database.getFirstAsync<{
    id: string;
    kind: 'income' | 'expense';
    name: string;
  }>(
    `
      SELECT id, kind, name
      FROM categories
      WHERE id = ?
    `,
    input.categoryId
  );

  if (category && isSavingsCategory(category)) {
    throw new Error('Savings is managed separately from dated income entries.');
  }

  const id = input.id ?? generateId('entry');
  const timestamp = new Date().toISOString();

  await database.withExclusiveTransactionAsync(async (transaction) => {
    if (input.isPrimaryIncome) {
      await transaction.runAsync(
        'UPDATE entries SET is_primary_paycheque = 0, updated_at = ? WHERE is_primary_paycheque = 1',
        timestamp
      );
    }

    const existing = await transaction.getFirstAsync<{ created_at: string }>(
      'SELECT created_at FROM entries WHERE id = ?',
      id
    );

    await transaction.runAsync(
      `
        INSERT INTO entries (
          id,
          kind,
          amount_cents,
          note,
          category_id,
          start_date,
          end_date,
          recurrence,
          secondary_day_of_month,
          is_primary_paycheque,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          kind = excluded.kind,
          amount_cents = excluded.amount_cents,
          note = excluded.note,
          category_id = excluded.category_id,
          start_date = excluded.start_date,
          end_date = excluded.end_date,
          recurrence = excluded.recurrence,
          secondary_day_of_month = excluded.secondary_day_of_month,
          is_primary_paycheque = excluded.is_primary_paycheque,
          updated_at = excluded.updated_at
      `,
      id,
      input.kind,
      input.amountCents,
      input.note.trim(),
      input.categoryId,
      input.startDate,
      input.endDate,
      input.recurrence,
      input.secondaryDayOfMonth,
      input.isPrimaryIncome ? 1 : 0,
      existing?.created_at ?? timestamp,
      timestamp
    );
  });

  return id;
}

export async function deleteEntry(id: string) {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM entries WHERE id = ?', id);
}

export async function getSavingsAmount() {
  const database = await getDatabase();
  return getStoredSavingsAmount(database);
}

export async function saveSavingsAmount(amountCents: number) {
  const database = await getDatabase();
  await saveStoredSavingsAmount(database, amountCents);
}

export async function getBackupPayload(): Promise<BackupPayload> {
  const [categories, entries, savingsAmountCents, themeName, themePreference] = await Promise.all([
    listCategories({ includeArchived: true }),
    listEntries({ includeArchived: true }),
    getSavingsAmount(),
    getSelectedTheme(),
    getThemePreference(),
  ]);

  return {
    categories,
    entries,
    exportedAt: new Date().toISOString(),
    savingsAmountCents,
    themeName,
    themePreference,
    version: 2,
  };
}

export async function importBackupData(payload: BackupPayload) {
  if (payload.version !== 1 && payload.version !== 2) {
    throw new Error('Unsupported backup version.');
  }

  const database = await getDatabase();
  const categories = applyDefaultCategoryMigrations(payload.categories, 0);
  const normalizedSavingsState = normalizeSavingsState({
    categories,
    entries: payload.entries,
    savingsAmountCents: payload.version === 2 ? payload.savingsAmountCents : 0,
  });

  await database.withExclusiveTransactionAsync(async (transaction) => {
    await transaction.runAsync('DELETE FROM entries');
    await transaction.runAsync('DELETE FROM categories');

    for (const category of categories) {
      await transaction.runAsync(
        `
          INSERT INTO categories (id, name, kind, color, archived)
          VALUES (?, ?, ?, ?, ?)
        `,
        category.id,
        category.name,
        category.kind,
        category.color,
        category.archived ? 1 : 0
      );
    }

    for (const entry of normalizedSavingsState.entries) {
      await transaction.runAsync(
        `
          INSERT INTO entries (
            id,
            kind,
            amount_cents,
            note,
            category_id,
            start_date,
            end_date,
            recurrence,
            secondary_day_of_month,
            is_primary_paycheque,
            created_at,
            updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        entry.id,
        entry.kind,
        entry.amountCents,
        entry.note,
        entry.categoryId,
        entry.startDate,
        entry.endDate,
        entry.recurrence,
        entry.secondaryDayOfMonth,
        entry.isPrimaryIncome ? 1 : 0,
        entry.createdAt,
        entry.updatedAt
      );
    }

    await transaction.runAsync(
      `
        INSERT INTO app_preferences (key, value)
        VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `,
      'theme_name',
      isThemeName(payload.themeName) ? payload.themeName : DEFAULT_THEME_NAME
    );

    await transaction.runAsync(
      `
        INSERT INTO app_preferences (key, value)
        VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `,
      'theme_preference',
      isThemePreference(payload.themePreference) ? payload.themePreference : DEFAULT_THEME_PREFERENCE
    );

    await transaction.runAsync(
      `
        INSERT INTO app_preferences (key, value)
        VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `,
      'default_category_version',
      String(DEFAULT_CATEGORY_VERSION)
    );

    await transaction.runAsync(
      `
        INSERT INTO app_preferences (key, value)
        VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `,
      SAVINGS_AMOUNT_KEY,
      String(normalizedSavingsState.savingsAmountCents)
    );
  });
}

export async function getOverviewSnapshot(
  period: PeriodFilter,
  asOfDate = getTodayIsoDate()
): Promise<OverviewSummary> {
  const { locale } = getLocaleSnapshot();
  const [categories, entries, savingsAmountCents] = await Promise.all([
    listCategories(),
    listEntries(),
    getSavingsAmount(),
  ]);

  return buildOverviewSummary({
    asOfDate,
    categories,
    entries,
    locale,
    period,
    savingsAmountCents,
  });
}

export async function getAppSnapshot(
  period: PeriodFilter,
  asOfDate = getTodayIsoDate()
): Promise<AppSnapshot> {
  const { currencyCode, locale } = getLocaleSnapshot();
  const [categories, entries, savingsAmountCents] = await Promise.all([
    listCategories(),
    listEntries(),
    getSavingsAmount(),
  ]);

  return {
    categories,
    currencyCode,
    entries,
    locale,
    overviewSummary: buildOverviewSummary({
      asOfDate,
      categories,
      entries,
      locale,
      period,
      savingsAmountCents,
    }),
    primaryIncome: entries.find((entry) => entry.isPrimaryIncome) ?? null,
    savingsAmountCents,
  };
}
