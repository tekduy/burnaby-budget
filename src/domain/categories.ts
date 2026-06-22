import type { Category } from './types';

type SavingsCategoryCandidate = Pick<Category, 'id' | 'kind' | 'name'>;

export function isSavingsCategory(category?: SavingsCategoryCandidate | null) {
  if (!category || category.kind !== 'income') {
    return false;
  }

  const normalizedName = category.name.trim().toLowerCase();

  return category.id === 'income-savings' || /\bsavings?\b/.test(normalizedName);
}

export function compareCategories(left: Category, right: Category) {
  if (left.archived !== right.archived) {
    return Number(left.archived) - Number(right.archived);
  }

  if (left.kind === 'income' && right.kind === 'income') {
    const leftIsSavings = isSavingsCategory(left);
    const rightIsSavings = isSavingsCategory(right);

    if (leftIsSavings !== rightIsSavings) {
      return leftIsSavings ? -1 : 1;
    }
  }

  return left.name.localeCompare(right.name);
}
