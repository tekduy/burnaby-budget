import { isSavingsCategory } from '../domain/categories';
import type { Category, Entry } from '../domain/types';

export const SAVINGS_AMOUNT_KEY = 'savings_amount_cents';

type SavingsCategoryCandidate = Pick<Category, 'id' | 'kind' | 'name'>;
type SavingsEntryCandidate = Pick<Entry, 'id' | 'amountCents' | 'categoryId' | 'kind'>;

export function normalizeSavingsAmountCents(value?: number | null) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.round(value));
}

export function normalizeSavingsState<T extends SavingsEntryCandidate>({
  categories,
  entries,
  savingsAmountCents,
}: {
  categories: SavingsCategoryCandidate[];
  entries: T[];
  savingsAmountCents?: number | null;
}) {
  const savingsCategoryIds = new Set(
    categories.filter((category) => isSavingsCategory(category)).map((category) => category.id)
  );
  const migratedEntryIds: string[] = [];
  const nextEntries: T[] = [];
  let nextSavingsAmountCents = normalizeSavingsAmountCents(savingsAmountCents);

  for (const entry of entries) {
    if (entry.kind === 'income' && savingsCategoryIds.has(entry.categoryId)) {
      migratedEntryIds.push(entry.id);
      nextSavingsAmountCents += Math.max(0, entry.amountCents);
      continue;
    }

    nextEntries.push(entry);
  }

  return {
    entries: nextEntries,
    migratedEntryIds,
    savingsAmountCents: nextSavingsAmountCents,
  };
}
