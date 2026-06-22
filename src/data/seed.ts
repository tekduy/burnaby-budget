import { isSavingsCategory } from '../domain/categories';
import type { Category } from '../domain/types';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'income-paycheque', name: 'Paycheque', kind: 'income', color: '#9b5cff', archived: false },
  { id: 'income-rental', name: 'Rental income', kind: 'income', color: '#6f7bff', archived: false },
  { id: 'income-savings', name: 'Savings', kind: 'income', color: '#d38cff', archived: false },
  { id: 'income-side', name: 'Side income', kind: 'income', color: '#63d8ff', archived: false },
  { id: 'expense-rent', name: 'Rent', kind: 'expense', color: '#ff7db8', archived: false },
  { id: 'expense-groceries', name: 'Groceries', kind: 'expense', color: '#ff9f7a', archived: false },
  { id: 'expense-bills', name: 'Bills', kind: 'expense', color: '#b078ff', archived: false },
  { id: 'expense-dining', name: 'Dining out', kind: 'expense', color: '#ffbf6f', archived: false },
  { id: 'expense-fun', name: 'Fun', kind: 'expense', color: '#7ef0c5', archived: false },
  { id: 'expense-transport', name: 'Transport', kind: 'expense', color: '#7aa7ff', archived: false },
];

export const CATEGORY_COLORS = [
  '#9b5cff',
  '#b078ff',
  '#d38cff',
  '#6f7bff',
  '#7aa7ff',
  '#63d8ff',
  '#7ef0c5',
  '#ffbf6f',
  '#ff9f7a',
  '#ff7db8',
];

export const DEFAULT_CATEGORY_VERSION = 2;

const SAVINGS_CATEGORY = DEFAULT_CATEGORIES.find((category) => category.id === 'income-savings');

export function getDefaultCategoryMigrationAdditions(
  categories: Array<Pick<Category, 'id' | 'kind' | 'name'>>,
  version: number
) {
  const normalizedVersion = Number.isFinite(version) ? Math.max(0, Math.floor(version)) : 0;
  const additions: Category[] = [];

  if (
    normalizedVersion < DEFAULT_CATEGORY_VERSION &&
    SAVINGS_CATEGORY &&
    !categories.some((category) => isSavingsCategory(category))
  ) {
    additions.push({ ...SAVINGS_CATEGORY });
  }

  return additions;
}

export function applyDefaultCategoryMigrations(categories: Category[], version: number) {
  return [...categories, ...getDefaultCategoryMigrationAdditions(categories, version)];
}
