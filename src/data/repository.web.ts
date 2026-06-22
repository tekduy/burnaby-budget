import { getLocales } from 'expo-localization';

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
import { compareCategories, isSavingsCategory } from '../domain/categories';
import { normalizeSavingsAmountCents, normalizeSavingsState } from './savings';
import {
  applyDefaultCategoryMigrations,
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_VERSION,
} from './seed';

type PersistedState = {
  balanceSnapshots: unknown[];
  categories: Category[];
  defaultCategoryVersion: number;
  entries: Entry[];
  savingsAmountCents: number;
  themeName: ThemeName;
  themePreference: ThemePreference;
};

type AppSnapshot = {
  categories: Category[];
  currencyCode: string;
  entries: Entry[];
  locale: string;
  overviewSummary: OverviewSummary;
  primaryIncome: Entry | null;
  savingsAmountCents: number;
};

const STORAGE_KEY = 'pocket-budget-web-state';

let memoryState: PersistedState | null = null;

function generateId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getLocaleSnapshot() {
  const locale = getLocales()[0]?.languageTag ?? 'en-US';
  const currencyCode = getLocales()[0]?.currencyCode ?? 'USD';

  return {
    currencyCode,
    locale,
  };
}

function getInitialState(): PersistedState {
  return {
    balanceSnapshots: [],
    categories: [...DEFAULT_CATEGORIES],
    defaultCategoryVersion: DEFAULT_CATEGORY_VERSION,
    entries: [],
    savingsAmountCents: 0,
    themeName: DEFAULT_THEME_NAME,
    themePreference: DEFAULT_THEME_PREFERENCE,
  };
}

function getStorage() {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }

  return null;
}

function loadState(): PersistedState {
  if (memoryState) {
    return memoryState;
  }

  const storage = getStorage();

  if (!storage) {
    memoryState = getInitialState();
    return memoryState;
  }

  const raw = storage.getItem(STORAGE_KEY);

  if (!raw) {
    memoryState = getInitialState();
    storage.setItem(STORAGE_KEY, JSON.stringify(memoryState));
    return memoryState;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const storedDefaultCategoryVersion =
      typeof parsed.defaultCategoryVersion === 'number' && Number.isFinite(parsed.defaultCategoryVersion)
      ? Math.max(0, Math.floor(parsed.defaultCategoryVersion))
      : 0;
    const categories =
      Array.isArray(parsed.categories) && parsed.categories.length > 0
        ? applyDefaultCategoryMigrations(parsed.categories, storedDefaultCategoryVersion)
        : [...DEFAULT_CATEGORIES];
    const normalizedSavingsState = normalizeSavingsState({
      categories,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      savingsAmountCents:
        typeof parsed.savingsAmountCents === 'number'
          ? normalizeSavingsAmountCents(parsed.savingsAmountCents)
          : 0,
    });

    memoryState = {
      balanceSnapshots: Array.isArray(parsed.balanceSnapshots) ? parsed.balanceSnapshots : [],
      categories,
      defaultCategoryVersion: DEFAULT_CATEGORY_VERSION,
      entries: normalizedSavingsState.entries,
      savingsAmountCents: normalizedSavingsState.savingsAmountCents,
      themeName: isThemeName(parsed.themeName) ? parsed.themeName : DEFAULT_THEME_NAME,
      themePreference: isThemePreference(parsed.themePreference)
        ? parsed.themePreference
        : DEFAULT_THEME_PREFERENCE,
    };
  } catch {
    memoryState = getInitialState();
  }

  storage.setItem(STORAGE_KEY, JSON.stringify(memoryState));

  return memoryState;
}

function saveState(state: PersistedState) {
  memoryState = state;

  const storage = getStorage();

  if (storage) {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
}

function updateState(mutator: (state: PersistedState) => PersistedState) {
  const nextState = mutator(loadState());
  saveState(nextState);
  return nextState;
}

function sortEntries(entries: Entry[]) {
  return [...entries].sort((left, right) => {
    if (left.startDate !== right.startDate) {
      return right.startDate.localeCompare(left.startDate);
    }

    return right.createdAt.localeCompare(left.createdAt);
  });
}

export async function listCategories(filters: CategoryFilters = {}) {
  const includeArchived = filters.includeArchived ?? true;

  return loadState().categories
    .filter((category) => (includeArchived ? true : !category.archived))
    .filter((category) => (filters.kind ? category.kind === filters.kind : true))
    .sort(compareCategories);
}

export async function saveCategory(input: CategoryDraft) {
  const id = input.id ?? generateId('category');

  updateState((state) => {
    const existingCategory = input.id
      ? state.categories.find((category) => category.id === input.id) ?? null
      : null;
    const nextCategory: Category = {
      archived: existingCategory && isSavingsCategory(existingCategory) ? false : (input.archived ?? false),
      color: input.color,
      id,
      kind: input.kind,
      name: input.name.trim(),
    };
    const categories = [...state.categories];
    const existingIndex = categories.findIndex((category) => category.id === id);

    if (existingIndex >= 0) {
      categories[existingIndex] = nextCategory;
    } else {
      categories.push(nextCategory);
    }

    return {
      ...state,
      categories,
    };
  });

  return id;
}

export async function deleteCategory(id: string) {
  const state = loadState();
  const category = state.categories.find((candidate) => candidate.id === id);

  if (category && isSavingsCategory(category)) {
    throw new Error('The Savings category cannot be deleted.');
  }

  const isInUse = state.entries.some((entry) => entry.categoryId === id);

  if (isInUse) {
    throw new Error('This category is still used by saved entries.');
  }

  updateState((currentState) => ({
    ...currentState,
    categories: currentState.categories.filter((category) => category.id !== id),
  }));
}

export async function listEntries(filters: EntryFilters = {}) {
  const includeArchived = filters.includeArchived ?? true;
  const categoryMap = new Map(loadState().categories.map((category) => [category.id, category]));
  const searchText = filters.searchText?.trim().toLowerCase();

  return sortEntries(
    loadState().entries.filter((entry) => {
      const category = categoryMap.get(entry.categoryId);

      if (filters.kind && entry.kind !== filters.kind) {
        return false;
      }

      if (filters.categoryId && entry.categoryId !== filters.categoryId) {
        return false;
      }

      if (!includeArchived && category?.archived) {
        return false;
      }

      if (searchText) {
        const noteMatch = entry.note.toLowerCase().includes(searchText);
        const categoryMatch = category?.name.toLowerCase().includes(searchText);
        return Boolean(noteMatch || categoryMatch);
      }

      return true;
    })
  );
}

export async function saveEntry(input: EntryDraft) {
  if (input.isPrimaryIncome && (input.kind !== 'income' || input.recurrence === 'none')) {
    throw new Error('Primary recurring income entries must be recurring income.');
  }

  const id = input.id ?? generateId('entry');
  const timestamp = new Date().toISOString();

  updateState((state) => {
    const category = state.categories.find((candidate) => candidate.id === input.categoryId);

    if (category && isSavingsCategory(category)) {
      throw new Error('Savings is managed separately from dated income entries.');
    }

    const existing = state.entries.find((entry) => entry.id === id);
    const nextEntry: Entry = {
      amountCents: input.amountCents,
      categoryId: input.categoryId,
      createdAt: existing?.createdAt ?? timestamp,
      endDate: input.endDate,
      id,
      isPrimaryIncome: input.isPrimaryIncome,
      kind: input.kind,
      note: input.note.trim(),
      recurrence: input.recurrence,
      secondaryDayOfMonth: input.secondaryDayOfMonth,
      startDate: input.startDate,
      updatedAt: timestamp,
    };

    const entries = state.entries
      .filter((entry) => entry.id !== id)
      .map((entry) =>
        input.isPrimaryIncome && entry.isPrimaryIncome
          ? {
              ...entry,
              isPrimaryIncome: false,
              updatedAt: timestamp,
            }
          : entry
      );

    entries.push(nextEntry);

    return {
      ...state,
      entries,
    };
  });

  return id;
}

export async function deleteEntry(id: string) {
  updateState((state) => ({
    ...state,
    entries: state.entries.filter((entry) => entry.id !== id),
  }));
}

export async function getSavingsAmount() {
  return loadState().savingsAmountCents;
}

export async function saveSavingsAmount(amountCents: number) {
  updateState((state) => ({
    ...state,
    savingsAmountCents: normalizeSavingsAmountCents(amountCents),
  }));
}

export async function getBackupPayload(): Promise<BackupPayload> {
  const state = loadState();

  return {
    categories: [...state.categories],
    entries: [...state.entries],
    exportedAt: new Date().toISOString(),
    savingsAmountCents: state.savingsAmountCents,
    themeName: state.themeName,
    themePreference: state.themePreference,
    version: 2,
  };
}

export async function importBackupData(payload: BackupPayload) {
  if (payload.version !== 1 && payload.version !== 2) {
    throw new Error('Unsupported backup version.');
  }

  const categories = applyDefaultCategoryMigrations(payload.categories, 0);
  const normalizedSavingsState = normalizeSavingsState({
    categories,
    entries: payload.entries,
    savingsAmountCents: payload.version === 2 ? payload.savingsAmountCents : 0,
  });

  updateState((state) => ({
    ...state,
    categories,
    defaultCategoryVersion: DEFAULT_CATEGORY_VERSION,
    entries: normalizedSavingsState.entries,
    savingsAmountCents: normalizedSavingsState.savingsAmountCents,
    themeName: isThemeName(payload.themeName) ? payload.themeName : DEFAULT_THEME_NAME,
    themePreference: isThemePreference(payload.themePreference)
      ? payload.themePreference
      : DEFAULT_THEME_PREFERENCE,
  }));
}

export async function getSelectedTheme(): Promise<ThemeName> {
  return loadState().themeName;
}

export async function saveSelectedTheme(themeName: ThemeName) {
  updateState((state) => ({
    ...state,
    themeName,
  }));
}

export async function getThemePreference(): Promise<ThemePreference> {
  return loadState().themePreference;
}

export async function saveThemePreference(themePreference: ThemePreference) {
  updateState((state) => ({
    ...state,
    themePreference,
  }));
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
