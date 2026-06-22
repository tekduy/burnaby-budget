import * as SQLite from 'expo-sqlite';

import { DEFAULT_CATEGORIES, DEFAULT_CATEGORY_VERSION, getDefaultCategoryMigrationAdditions } from './seed';
import { normalizeSavingsAmountCents, normalizeSavingsState, SAVINGS_AMOUNT_KEY } from './savings';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;
const DEFAULT_CATEGORY_VERSION_KEY = 'default_category_version';

async function getPreferenceNumber(database: SQLite.SQLiteDatabase, key: string) {
  const row = await database.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_preferences WHERE key = ?',
    key
  );
  const parsed = Number.parseInt(row?.value ?? '0', 10);

  return Number.isFinite(parsed) ? parsed : 0;
}

async function savePreference(database: SQLite.SQLiteDatabase, key: string, value: string) {
  await database.runAsync(
    `
      INSERT INTO app_preferences (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `,
    key,
    value
  );
}

async function getStoredDefaultCategoryVersion(database: SQLite.SQLiteDatabase) {
  return getPreferenceNumber(database, DEFAULT_CATEGORY_VERSION_KEY);
}

async function saveStoredDefaultCategoryVersion(database: SQLite.SQLiteDatabase) {
  await savePreference(database, DEFAULT_CATEGORY_VERSION_KEY, String(DEFAULT_CATEGORY_VERSION));
}

async function seedDefaultCategories(database: SQLite.SQLiteDatabase) {
  const existingCategories = await database.getAllAsync<{
    id: string;
    kind: 'income' | 'expense';
    name: string;
  }>(
    `
      SELECT id, kind, name
      FROM categories
    `
  );

  if (existingCategories.length === 0) {
    for (const category of DEFAULT_CATEGORIES) {
      await database.runAsync(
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

    await saveStoredDefaultCategoryVersion(database);
    return;
  }

  const storedVersion = await getStoredDefaultCategoryVersion(database);

  if (storedVersion >= DEFAULT_CATEGORY_VERSION) {
    return;
  }

  const additions = getDefaultCategoryMigrationAdditions(existingCategories, storedVersion);

  for (const category of additions) {
    await database.runAsync(
      `
        INSERT INTO categories (id, name, kind, color, archived)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING
      `,
      category.id,
      category.name,
      category.kind,
      category.color,
      category.archived ? 1 : 0
    );
  }

  await saveStoredDefaultCategoryVersion(database);
}

async function normalizePersistedSavings(database: SQLite.SQLiteDatabase) {
  const [categories, entries, storedSavingsAmountCents] = await Promise.all([
    database.getAllAsync<{
      id: string;
      kind: 'income' | 'expense';
      name: string;
    }>(
      `
        SELECT id, kind, name
        FROM categories
      `
    ),
    database.getAllAsync<{
      amountCents: number;
      categoryId: string;
      id: string;
      kind: 'income' | 'expense';
    }>(
      `
        SELECT id, kind, category_id AS categoryId, amount_cents AS amountCents
        FROM entries
      `
    ),
    getPreferenceNumber(database, SAVINGS_AMOUNT_KEY),
  ]);
  const normalizedSavingsState = normalizeSavingsState({
    categories,
    entries,
    savingsAmountCents: storedSavingsAmountCents,
  });

  if (
    normalizedSavingsState.migratedEntryIds.length === 0 &&
    normalizedSavingsState.savingsAmountCents === normalizeSavingsAmountCents(storedSavingsAmountCents)
  ) {
    return;
  }

  await database.withExclusiveTransactionAsync(async (transaction) => {
    for (const entryId of normalizedSavingsState.migratedEntryIds) {
      await transaction.runAsync('DELETE FROM entries WHERE id = ?', entryId);
    }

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

export async function getDatabase() {
  if (!databasePromise) {
    databasePromise = (async () => {
      const database = await SQLite.openDatabaseAsync('pocket-budget.db');

      await database.execAsync(`
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS categories (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          kind TEXT NOT NULL CHECK(kind IN ('income', 'expense')),
          color TEXT NOT NULL,
          archived INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS entries (
          id TEXT PRIMARY KEY NOT NULL,
          kind TEXT NOT NULL CHECK(kind IN ('income', 'expense')),
          amount_cents INTEGER NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
          start_date TEXT NOT NULL,
          end_date TEXT,
          recurrence TEXT NOT NULL CHECK(recurrence IN ('none', 'weekly', 'biweekly', 'monthly', 'semimonthly')),
          secondary_day_of_month INTEGER,
          is_primary_paycheque INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS balance_snapshots (
          id TEXT PRIMARY KEY NOT NULL,
          amount_cents INTEGER NOT NULL,
          as_of_date TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS app_preferences (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);

      await seedDefaultCategories(database);
      await normalizePersistedSavings(database);

      return database;
    })();
  }

  return databasePromise;
}
