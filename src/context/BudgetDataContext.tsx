import { getLocales } from 'expo-localization';
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';

import * as repository from '../data/repository';
import type {
  Category,
  CategoryDraft,
  Entry,
  EntryDraft,
  OverviewSummary,
  PeriodFilter,
} from '../domain/types';

type BudgetDataContextValue = {
  categories: Category[];
  currencyCode: string;
  deleteCategory: (id: string) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  entries: Entry[];
  expenseCategories: Category[];
  incomeCategories: Category[];
  isMutating: boolean;
  isReady: boolean;
  locale: string;
  overviewSummary: OverviewSummary | null;
  primaryIncome: Entry | null;
  refresh: () => Promise<void>;
  saveCategory: (input: CategoryDraft) => Promise<string>;
  saveEntry: (input: EntryDraft) => Promise<string>;
  saveSavingsAmount: (amountCents: number) => Promise<void>;
  selectedPeriod: PeriodFilter;
  setSelectedPeriod: (period: PeriodFilter) => void;
  savingsAmountCents: number;
};

type BudgetDataState = Omit<
  BudgetDataContextValue,
  | 'deleteCategory'
  | 'deleteEntry'
  | 'refresh'
  | 'saveCategory'
  | 'saveEntry'
  | 'saveSavingsAmount'
  | 'setSelectedPeriod'
>;

const localeInfo = getLocales()[0];
const defaultLocale = localeInfo?.languageTag ?? 'en-US';
const defaultCurrencyCode = localeInfo?.currencyCode ?? 'USD';

const BudgetDataContext = createContext<BudgetDataContextValue | null>(null);

export function BudgetDataProvider({ children }: PropsWithChildren) {
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodFilter>('month');
  const deferredPeriod = useDeferredValue(selectedPeriod);
  const [state, setState] = useState<BudgetDataState>({
    categories: [],
    currencyCode: defaultCurrencyCode,
    entries: [],
    expenseCategories: [],
    incomeCategories: [],
    isMutating: false,
    isReady: false,
    locale: defaultLocale,
    overviewSummary: null,
    primaryIncome: null,
    savingsAmountCents: 0,
    selectedPeriod: 'month',
  });

  const refresh = useCallback(async () => {
    const snapshot = await repository.getAppSnapshot(deferredPeriod);

    startTransition(() => {
      setState((previous) => ({
        ...previous,
        categories: snapshot.categories,
        currencyCode: snapshot.currencyCode,
        entries: snapshot.entries,
        expenseCategories: snapshot.categories.filter((category) => category.kind === 'expense'),
        incomeCategories: snapshot.categories.filter((category) => category.kind === 'income'),
        isReady: true,
        locale: snapshot.locale,
        overviewSummary: snapshot.overviewSummary,
        primaryIncome: snapshot.primaryIncome,
        selectedPeriod: deferredPeriod,
        savingsAmountCents: snapshot.savingsAmountCents,
      }));
    });
  }, [deferredPeriod]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runMutation = useCallback(
    async <T,>(action: () => Promise<T>) => {
      setState((previous) => ({ ...previous, isMutating: true }));

      try {
        return await action();
      } finally {
        await refresh();
        setState((previous) => ({ ...previous, isMutating: false }));
      }
    },
    [refresh]
  );

  const value = useMemo<BudgetDataContextValue>(
    () => ({
      ...state,
      deleteCategory: async (id) => {
        await runMutation(async () => {
          await repository.deleteCategory(id);
        });
      },
      deleteEntry: async (id) => {
        await runMutation(async () => {
          await repository.deleteEntry(id);
        });
      },
      refresh,
      saveCategory: async (input) => {
        return runMutation(async () => repository.saveCategory(input));
      },
      saveEntry: async (input) => {
        return runMutation(async () => repository.saveEntry(input));
      },
      saveSavingsAmount: async (amountCents) => {
        await runMutation(async () => {
          await repository.saveSavingsAmount(amountCents);
        });
      },
      selectedPeriod,
      setSelectedPeriod,
    }),
    [refresh, runMutation, selectedPeriod, state]
  );

  return <BudgetDataContext.Provider value={value}>{children}</BudgetDataContext.Provider>;
}

export function useBudgetData() {
  const context = useContext(BudgetDataContext);

  if (!context) {
    throw new Error('useBudgetData must be used inside BudgetDataProvider.');
  }

  return context;
}
