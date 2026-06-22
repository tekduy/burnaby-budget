import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Popover, { PopoverMode, PopoverPlacement } from 'react-native-popover-view';
import Svg, { Circle, G } from 'react-native-svg';

import { CategoryAvatar } from '../components/CategoryAvatar';
import { CategoryEditorCard } from '../components/CategoryEditorCard';
import { EntryEditorCard } from '../components/EntryEditorCard';
import { SavingsEditorCard } from '../components/SavingsEditorCard';
import {
  ChoiceChips,
  Button,
  Divider,
  EmptyState,
  InlineBadge,
  PopupModal,
  ScreenContainer,
  SectionCard,
  SectionTitle,
} from '../components/ui';
import { useAppTheme } from '../context/AppThemeContext';
import { useBudgetData } from '../context/BudgetDataContext';
import { useHeaderAction } from '../context/HeaderActionContext';
import { useToast } from '../context/ToastContext';
import { isSavingsCategory } from '../domain/categories';
import { addDays, compareIsoDates, formatIsoDate } from '../domain/date';
import { buildOccurrences } from '../domain/forecast';
import { formatCurrency, formatWholeCurrency } from '../domain/money';
import type {
  Category,
  Entry,
  EntryKind,
  Occurrence,
  OverviewSegment,
  OverviewSummary,
  PeriodFilter,
} from '../domain/types';
import type { AppTheme } from '../theme';

const PERIOD_OPTIONS: Array<{ label: string; value: PeriodFilter }> = [
  { label: 'Day', value: 'day' },
  { label: 'Week', value: 'week' },
  { label: 'Pay period', value: 'payPeriod' },
  { label: 'Month', value: 'month' },
  { label: 'Rest of Year', value: 'year' },
];
const CATEGORY_FILTER_OPTIONS = [
  { label: 'Active', value: 'active' },
  { label: 'Archived', value: 'archived' },
] as const;

const MAX_RADIAL_SEGMENTS = 6;
const RADIAL_CHART_SIZE = 300;
const RADIAL_CHART_CENTER = RADIAL_CHART_SIZE / 2;
const RADIAL_RING_STROKE = 28;
const RADIAL_RING_RADIUS = 110;

type ExpenseCategoryGroup = {
  amountCents: number;
  categoryColor: string;
  categoryId: string;
  categoryName: string;
  key: string;
  occurrences: Occurrence[];
  percentage: number;
  section: 'oneTime' | 'recurring';
};

function buildExpenseChartSegments(segments: OverviewSegment[]): OverviewSegment[] {
  if (segments.length <= MAX_RADIAL_SEGMENTS) {
    return segments;
  }

  const visibleSegments = segments.slice(0, MAX_RADIAL_SEGMENTS - 1);
  const otherAmountCents = segments
    .slice(MAX_RADIAL_SEGMENTS - 1)
    .reduce((total, segment) => total + segment.amountCents, 0);

  if (otherAmountCents <= 0) {
    return visibleSegments;
  }

  return [
    ...visibleSegments,
    {
      amountCents: otherAmountCents,
      categoryColor: '#7c7c7c',
      categoryId: 'other-expenses',
      categoryName: 'Other',
    },
  ];
}

function getExpenseSharePercent(amountCents: number, totalExpenses: number) {
  if (totalExpenses <= 0) {
    return 0;
  }

  return Math.round((amountCents / totalExpenses) * 100);
}

function buildExpenseCategoryGroups({
  occurrences,
  section,
  totalExpenses,
}: {
  occurrences: Occurrence[];
  section: 'oneTime' | 'recurring';
  totalExpenses: number;
}) {
  if (occurrences.length === 0 || totalExpenses <= 0) {
    return [];
  }

  const groups = new Map<string, Omit<ExpenseCategoryGroup, 'percentage'>>();

  for (const occurrence of occurrences) {
    const existingGroup = groups.get(occurrence.categoryId);

    if (existingGroup) {
      existingGroup.amountCents += occurrence.amountCents;
      existingGroup.occurrences.push(occurrence);
      continue;
    }

    groups.set(occurrence.categoryId, {
      amountCents: occurrence.amountCents,
      categoryColor: occurrence.categoryColor,
      categoryId: occurrence.categoryId,
      categoryName: occurrence.categoryName,
      key: `${section}:${occurrence.categoryId}`,
      occurrences: [occurrence],
      section,
    });
  }

  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      occurrences: group.occurrences.slice().sort((left, right) => {
        const dateComparison = compareIsoDates(right.date, left.date);

        if (dateComparison !== 0) {
          return dateComparison;
        }

        return right.amountCents - left.amountCents;
      }),
      percentage: getExpenseSharePercent(group.amountCents, totalExpenses),
    }))
    .sort((left, right) => {
      if (left.amountCents !== right.amountCents) {
        return right.amountCents - left.amountCents;
      }

      return left.categoryName.localeCompare(right.categoryName);
    });
}

function getExpenseGroupSectionLabel(section: ExpenseCategoryGroup['section']) {
  return section === 'oneTime' ? 'One-time expenses' : 'Recurring expenses';
}

function ExpenseRadialChart({
  currencyCode,
  locale,
  selectedPeriod,
  setSelectedPeriod,
  styles,
  summary,
  trackColor,
}: {
  currencyCode: string;
  locale: string;
  selectedPeriod: PeriodFilter;
  setSelectedPeriod: (period: PeriodFilter) => void;
  styles: ReturnType<typeof createStyles>;
  summary: OverviewSummary | null;
  trackColor: string;
}) {
  const chartSegments = buildExpenseChartSegments(summary?.expenseSegments ?? []);
  const isPayPeriodUnavailable = selectedPeriod === 'payPeriod' && summary && !summary.hasPrimaryIncome;
  const totalExpenses = summary?.totalExpenses ?? 0;
  const circumference = 2 * Math.PI * RADIAL_RING_RADIUS;
  let cumulativeLength = 0;

  return (
    <SectionCard>
      <SectionTitle title="Expense breakdown" />
      <ChoiceChips onChange={setSelectedPeriod} options={PERIOD_OPTIONS} selected={selectedPeriod} singleLine />
      {summary?.range ? <Text style={styles.rangeLabel}>{summary.range.label}</Text> : null}
      {isPayPeriodUnavailable ? (
        <EmptyState
          body="Mark one recurring income entry as the primary pay-period anchor in the Income tab to unlock this range."
          title="Pay period needs a primary income"
        />
      ) : totalExpenses > 0 ? (
        <>
          <View style={styles.radialChartWrap}>
            <View style={styles.radialChart}>
              <Svg height={RADIAL_CHART_SIZE} style={styles.radialSvg} width={RADIAL_CHART_SIZE}>
                <G origin={`${RADIAL_CHART_CENTER}, ${RADIAL_CHART_CENTER}`} rotation={-90}>
                  <Circle
                    cx={RADIAL_CHART_CENTER}
                    cy={RADIAL_CHART_CENTER}
                    fill="none"
                    r={RADIAL_RING_RADIUS}
                    stroke={trackColor}
                    strokeWidth={RADIAL_RING_STROKE}
                  />
                  {chartSegments.map((segment, index) => {
                    const dashLength =
                      index === chartSegments.length - 1
                        ? circumference - cumulativeLength
                        : circumference * (segment.amountCents / totalExpenses);
                    const dashOffset = -cumulativeLength;
                    cumulativeLength += dashLength;

                    return (
                      <Circle
                        key={segment.categoryId}
                        cx={RADIAL_CHART_CENTER}
                        cy={RADIAL_CHART_CENTER}
                        fill="none"
                        r={RADIAL_RING_RADIUS}
                        stroke={segment.categoryColor}
                        strokeDasharray={`${dashLength} ${circumference}`}
                        strokeDashoffset={dashOffset}
                        strokeLinecap={chartSegments.length === 1 ? 'round' : 'butt'}
                        strokeWidth={RADIAL_RING_STROKE}
                      />
                    );
                  })}
                </G>
              </Svg>
              <View style={styles.radialCenter}>
                <Text style={styles.radialCenterEyebrow}>Expenses</Text>
                <Text
                  adjustsFontSizeToFit
                  allowFontScaling={false}
                  minimumFontScale={0.7}
                  numberOfLines={1}
                  style={styles.radialCenterValue}
                >
                  {formatWholeCurrency(totalExpenses, currencyCode, locale)}
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.legend}>
            {chartSegments.map((segment) => (
              <View key={segment.categoryId} style={styles.legendRow}>
                <View style={styles.legendLeft}>
                  <View style={[styles.legendDot, { backgroundColor: segment.categoryColor }]} />
                  <Text style={styles.legendLabel}>
                    {segment.categoryName} ({getExpenseSharePercent(segment.amountCents, totalExpenses)}%)
                  </Text>
                </View>
                <Text style={styles.legendValue}>{formatCurrency(segment.amountCents, currencyCode, locale)}</Text>
              </View>
            ))}
          </View>
        </>
      ) : (
        <EmptyState
          body="There are no expense occurrences inside this range yet."
          title="No expenses in this period"
        />
      )}
    </SectionCard>
  );
}

function getRecurrenceLabel(entry: Entry, locale: string) {
  const startLabel = formatIsoDate(entry.startDate, locale);
  const endLabel = entry.endDate ? formatIsoDate(entry.endDate, locale) : null;
  const endSuffix = endLabel ? ` until ${endLabel}` : '';

  if (entry.recurrence === 'none') {
    return `One-time on ${startLabel}`;
  }

  if (entry.recurrence === 'weekly') {
    return `Weekly from ${startLabel}${endSuffix}`;
  }

  if (entry.recurrence === 'biweekly') {
    return `Every 2 weeks from ${startLabel}${endSuffix}`;
  }

  if (entry.recurrence === 'monthly') {
    return `Monthly from ${startLabel}${endSuffix}`;
  }

  const primaryDay = String(Number(entry.startDate.slice(-2)));
  const secondDay = entry.secondaryDayOfMonth ? ` and ${entry.secondaryDayOfMonth}` : '';
  return `Twice monthly on days ${primaryDay}${secondDay} from ${startLabel}${endSuffix}`;
}

function getRecurrenceBadgeLabel(entry: Entry) {
  if (entry.recurrence === 'none') {
    return 'One-time';
  }

  if (entry.recurrence === 'weekly') {
    return 'Weekly';
  }

  if (entry.recurrence === 'biweekly') {
    return 'Biweekly';
  }

  if (entry.recurrence === 'monthly') {
    return 'Monthly';
  }

  return 'Semimonthly';
}

export function LedgerScreen({ kind }: { kind: EntryKind }) {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { setAction } = useHeaderAction();
  const {
    currencyCode,
    deleteCategory,
    deleteEntry,
    entries,
    expenseCategories,
    incomeCategories,
    isMutating,
    locale,
    overviewSummary,
    saveCategory,
    saveEntry,
    saveSavingsAmount,
    selectedPeriod,
    setSelectedPeriod,
    savingsAmountCents,
  } = useBudgetData();
  const categories = kind === 'income' ? incomeCategories : expenseCategories;
  const ledgerEntries = useMemo(() => entries.filter((entry) => entry.kind === kind), [entries, kind]);
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories]
  );
  const savingsCategory = useMemo(
    () => incomeCategories.find((category) => isSavingsCategory(category)) ?? null,
    [incomeCategories]
  );
  const entryById = useMemo(() => new Map(ledgerEntries.map((entry) => [entry.id, entry])), [ledgerEntries]);
  const [preferredCategoryId, setPreferredCategoryId] = useState<string | null>(null);
  const [isCreatingEntry, setIsCreatingEntry] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<(typeof CATEGORY_FILTER_OPTIONS)[number]['value']>('active');
  const [selectedExpenseGroupKey, setSelectedExpenseGroupKey] = useState<string | null>(null);
  const [isSavingsModalVisible, setIsSavingsModalVisible] = useState(false);
  const [menuEntryId, setMenuEntryId] = useState<string | null>(null);
  const [menuEntry, setMenuEntry] = useState<Entry | null>(null);
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<Entry | null>(null);
  const [isCategoryDeleteModalVisible, setIsCategoryDeleteModalVisible] = useState(false);
  const [pendingDeleteCategory, setPendingDeleteCategory] = useState<Category | null>(null);
  const deleteDismissTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const categoryDeleteDismissTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuButtonRefs = useRef<Record<string, View | null>>({});
  const editingEntry = ledgerEntries.find((entry) => entry.id === editingEntryId) ?? null;
  const editingCategory = categories.find((category) => category.id === editingCategoryId) ?? null;
  const isEntryModalVisible = isCreatingEntry || Boolean(editingEntry);
  const isCategoryModalVisible = isCreatingCategory || Boolean(editingCategory);
  const expenseRange = kind === 'expense' ? overviewSummary?.range ?? null : null;
  const isPayPeriodUnavailable =
    kind === 'expense' && selectedPeriod === 'payPeriod' && overviewSummary?.hasPrimaryIncome === false;
  const expenseOccurrencesInRange = useMemo(() => {
    if (kind !== 'expense' || !expenseRange || isPayPeriodUnavailable) {
      return [];
    }

    return buildOccurrences(
      ledgerEntries,
      categories,
      expenseRange.startDate,
      addDays(expenseRange.endDate, 1),
      'expense'
    );
  }, [categories, expenseRange, isPayPeriodUnavailable, kind, ledgerEntries]);
  const oneTimeExpenseOccurrencesInRange = useMemo(
    () =>
      expenseOccurrencesInRange.filter((occurrence) => entryById.get(occurrence.entryId)?.recurrence === 'none'),
    [entryById, expenseOccurrencesInRange]
  );
  const recurringExpenseOccurrencesInRange = useMemo(
    () =>
      expenseOccurrencesInRange.filter((occurrence) => {
        const entry = entryById.get(occurrence.entryId);

        return Boolean(entry && entry.recurrence !== 'none');
      }),
    [entryById, expenseOccurrencesInRange]
  );
  const hasExistingPrimaryIncome =
    kind === 'income' &&
    entries.some((entry) => entry.kind === 'income' && entry.isPrimaryIncome && entry.id !== editingEntry?.id);
  const filteredCategories = useMemo(
    () => categories.filter((category) => (categoryFilter === 'archived' ? category.archived : !category.archived)),
    [categories, categoryFilter]
  );
  const totalSelectedExpenseAmount = kind === 'expense' ? (overviewSummary?.totalExpenses ?? 0) : 0;
  const oneTimeExpenseGroups = useMemo(
    () =>
      buildExpenseCategoryGroups({
        occurrences: oneTimeExpenseOccurrencesInRange,
        section: 'oneTime',
        totalExpenses: totalSelectedExpenseAmount,
      }),
    [oneTimeExpenseOccurrencesInRange, totalSelectedExpenseAmount]
  );
  const recurringExpenseGroups = useMemo(
    () =>
      buildExpenseCategoryGroups({
        occurrences: recurringExpenseOccurrencesInRange,
        section: 'recurring',
        totalExpenses: totalSelectedExpenseAmount,
      }),
    [recurringExpenseOccurrencesInRange, totalSelectedExpenseAmount]
  );
  const incomeEntries = useMemo(
    () =>
      ledgerEntries.filter((entry) => {
        const category = categoryById.get(entry.categoryId);

        return !isSavingsCategory(category);
      }),
    [categoryById, ledgerEntries]
  );
  const expenseGroups = useMemo(
    () => [...oneTimeExpenseGroups, ...recurringExpenseGroups],
    [oneTimeExpenseGroups, recurringExpenseGroups]
  );
  const selectedExpenseGroup =
    expenseGroups.find((group) => group.key === selectedExpenseGroupKey) ?? null;
  const selectedExpenseDateGroups = useMemo(() => {
    if (!selectedExpenseGroup) {
      return [];
    }

    const groups: Array<{ date: string; occurrences: Occurrence[] }> = [];

    for (const occurrence of selectedExpenseGroup.occurrences) {
      const previousGroup = groups[groups.length - 1];

      if (previousGroup?.date === occurrence.date) {
        previousGroup.occurrences.push(occurrence);
        continue;
      }

      groups.push({
        date: occurrence.date,
        occurrences: [occurrence],
      });
    }

    return groups;
  }, [selectedExpenseGroup]);

  const activeMenuAnchor = useMemo(() => {
    if (!menuEntryId) {
      return null;
    }

    const anchor = menuButtonRefs.current[menuEntryId];

    if (!anchor) {
      return null;
    }

    return { current: anchor } as RefObject<View>;
  }, [menuEntryId]);

  const closeEntryMenu = useCallback(() => {
    setMenuEntryId(null);
    setMenuEntry(null);
  }, []);

  const toggleEntryMenu = useCallback((entry: Entry, rowId: string) => {
    if (menuEntryId === rowId) {
      closeEntryMenu();
      return;
    }

    setMenuEntryId(rowId);
    setMenuEntry(entry);
  }, [closeEntryMenu, menuEntryId]);

  const openEntryModal = useCallback((entryId?: string) => {
    setPreferredCategoryId(null);
    setEditingCategoryId(null);
    setIsCreatingCategory(false);
    setIsSavingsModalVisible(false);
    closeEntryMenu();

    if (entryId) {
      setIsCreatingEntry(false);
      setEditingEntryId(entryId);
      return;
    }

    setEditingEntryId(null);
    setIsCreatingEntry(true);
  }, [closeEntryMenu]);

  const openCategoryModal = useCallback((categoryId?: string) => {
    setIsSavingsModalVisible(false);
    closeEntryMenu();

    if (categoryId) {
      setEditingCategoryId(categoryId);
      setIsCreatingCategory(false);
      return;
    }

    setEditingCategoryId(null);
    setIsCreatingCategory(true);
  }, [closeEntryMenu]);

  const openSavingsModal = useCallback(() => {
    setPreferredCategoryId(null);
    setEditingEntryId(null);
    setIsCreatingEntry(false);
    setEditingCategoryId(null);
    setIsCreatingCategory(false);
    closeEntryMenu();
    setIsSavingsModalVisible(true);
  }, [closeEntryMenu]);

  const closeSavingsModal = useCallback(() => {
    setIsSavingsModalVisible(false);
  }, []);

  const closeEntryModal = () => {
    setEditingEntryId(null);
    setIsCreatingEntry(false);
    setPreferredCategoryId(null);
  };

  const closeCategoryModal = () => {
    setEditingCategoryId(null);
    setIsCreatingCategory(false);
  };

  const closeExpenseGroupModal = useCallback(() => {
    closeEntryMenu();
    setSelectedExpenseGroupKey(null);
  }, [closeEntryMenu]);

  const requestDeleteEntry = useCallback((entry: Entry) => {
    if (deleteDismissTimeoutRef.current) {
      clearTimeout(deleteDismissTimeoutRef.current);
      deleteDismissTimeoutRef.current = null;
    }

    closeEntryMenu();
    setPendingDeleteEntry(entry);
    setIsDeleteModalVisible(true);
  }, [closeEntryMenu]);

  const handleEditMenuEntry = useCallback(() => {
    if (!menuEntry) {
      return;
    }

    const entryId = menuEntry.id;

    closeEntryMenu();
    openEntryModal(entryId);
  }, [closeEntryMenu, menuEntry, openEntryModal]);

  const handleDeleteMenuEntry = useCallback(() => {
    if (!menuEntry) {
      return;
    }

    const targetEntry = menuEntry;

    closeEntryMenu();
    requestDeleteEntry(targetEntry);
  }, [closeEntryMenu, menuEntry, requestDeleteEntry]);

  const renderEntryMenuPopover = () => {
    if (!menuEntry || !activeMenuAnchor) {
      return null;
    }

    return (
      <Popover
        arrowSize={{ height: 6, width: 12 }}
        backgroundStyle={styles.menuBackdrop}
        from={activeMenuAnchor}
        isVisible
        mode={PopoverMode.RN_MODAL}
        offset={6}
        onRequestClose={closeEntryMenu}
        placement={PopoverPlacement.BOTTOM}
        popoverStyle={styles.menuPanel}
      >
        <Pressable onPress={handleEditMenuEntry} style={styles.menuAction}>
          <Text style={styles.menuActionText}>Edit</Text>
        </Pressable>
        <Pressable onPress={handleDeleteMenuEntry} style={styles.menuAction}>
          <Text style={[styles.menuActionText, styles.menuActionTextDanger]}>Delete</Text>
        </Pressable>
      </Popover>
    );
  };

  const requestDeleteCategory = useCallback((category: Category) => {
    if (categoryDeleteDismissTimeoutRef.current) {
      clearTimeout(categoryDeleteDismissTimeoutRef.current);
      categoryDeleteDismissTimeoutRef.current = null;
    }

    setPendingDeleteCategory(category);
    setIsCategoryDeleteModalVisible(true);
  }, []);

  const closeDeleteModal = useCallback(() => {
    setIsDeleteModalVisible(false);

    deleteDismissTimeoutRef.current = setTimeout(() => {
      setPendingDeleteEntry(null);
      deleteDismissTimeoutRef.current = null;
    }, 180);
  }, []);

  const closeCategoryDeleteModal = useCallback(() => {
    setIsCategoryDeleteModalVisible(false);

    categoryDeleteDismissTimeoutRef.current = setTimeout(() => {
      setPendingDeleteCategory(null);
      categoryDeleteDismissTimeoutRef.current = null;
    }, 180);
  }, []);

  useEffect(() => {
    if (selectedExpenseGroupKey && !expenseGroups.some((group) => group.key === selectedExpenseGroupKey)) {
      setSelectedExpenseGroupKey(null);
    }
  }, [expenseGroups, selectedExpenseGroupKey]);

  const confirmDeleteEntry = useCallback(async () => {
    if (!pendingDeleteEntry) {
      return;
    }

    try {
      await deleteEntry(pendingDeleteEntry.id);
      showToast({
        message: `${pendingDeleteEntry.kind === 'income' ? 'Income' : 'Expense'} deleted.`,
        tone: 'success',
      });

      if (editingEntryId === pendingDeleteEntry.id) {
        closeEntryModal();
      }

      closeDeleteModal();
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : `Failed to delete ${pendingDeleteEntry.kind}.`,
        tone: 'error',
      });
    }
  }, [closeDeleteModal, deleteEntry, editingEntryId, pendingDeleteEntry, showToast]);

  const confirmDeleteCategory = useCallback(async () => {
    if (!pendingDeleteCategory) {
      return;
    }

    try {
      await deleteCategory(pendingDeleteCategory.id);
      showToast({
        message: 'Category deleted.',
        tone: 'success',
      });

      if (editingCategoryId === pendingDeleteCategory.id) {
        closeCategoryModal();
      }

      if (preferredCategoryId === pendingDeleteCategory.id) {
        setPreferredCategoryId(null);
      }

      closeCategoryDeleteModal();
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Failed to delete category.',
        tone: 'error',
      });
    }
  }, [
    closeCategoryDeleteModal,
    deleteCategory,
    editingCategoryId,
    pendingDeleteCategory,
    preferredCategoryId,
    showToast,
  ]);

  useEffect(() => {
    setAction({
      label: kind === 'income' ? 'Add income' : 'Add expense',
      onPress: () => {
        openEntryModal();
      },
    });

    return () => {
      setAction(null);

      if (deleteDismissTimeoutRef.current) {
        clearTimeout(deleteDismissTimeoutRef.current);
      }

      if (categoryDeleteDismissTimeoutRef.current) {
        clearTimeout(categoryDeleteDismissTimeoutRef.current);
      }
    };
  }, [kind, openEntryModal, setAction]);

  const renderEntryRow = (entry: Entry) => {
    const category = categoryById.get(entry.categoryId);

    return (
      <Pressable
        key={entry.id}
        onPress={() => {
          openEntryModal(entry.id);
        }}
        style={styles.row}
      >
        <View style={styles.rowMain}>
          <CategoryAvatar
            color={category?.color ?? theme.primary}
            label={category?.name ?? entry.kind}
          />
          <View style={styles.copy}>
            <Text style={styles.rowTitle}>{category?.name ?? 'Uncategorized'}</Text>
            <Text style={styles.amount}>
              {entry.kind === 'income' ? '+' : '-'}
              {formatCurrency(entry.amountCents, currencyCode, locale)}
            </Text>
            <Text style={styles.rowBody}>{getRecurrenceLabel(entry, locale)}</Text>
            {entry.note ? <Text style={styles.rowBody}>{entry.note}</Text> : null}
            <View style={styles.badgeRow}>
              <InlineBadge label={getRecurrenceBadgeLabel(entry)} />
              {entry.isPrimaryIncome ? <InlineBadge label="Primary pay-period" tone="positive" /> : null}
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  const renderEntryRows = (visibleEntries: Entry[]) => (
    <View style={styles.list}>{visibleEntries.map((entry) => renderEntryRow(entry))}</View>
  );

  const renderExpenseGroups = (groups: ExpenseCategoryGroup[]) => (
    <View style={styles.expenseGroupList}>
      {groups.map((group) => (
        <Pressable
          key={group.key}
          onPress={() => {
            setSelectedExpenseGroupKey(group.key);
          }}
          style={styles.expenseGroupCard}
        >
          <View style={styles.expenseGroupLeft}>
            <CategoryAvatar color={group.categoryColor} label={group.categoryName} />
            <Text style={styles.expenseGroupTitle}>{group.categoryName}</Text>
          </View>
          <Text style={styles.expenseGroupPercent}>{group.percentage}%</Text>
          <Text style={styles.expenseGroupValue}>
            {formatCurrency(group.amountCents, currencyCode, locale)}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <>
      <View style={styles.root}>
        <ScreenContainer>
          {kind === 'expense' ? (
            <ExpenseRadialChart
              currencyCode={currencyCode}
              locale={locale}
              selectedPeriod={selectedPeriod}
              setSelectedPeriod={setSelectedPeriod}
              styles={styles}
              summary={overviewSummary}
              trackColor={theme.surfaceAlt}
            />
          ) : null}
          <View style={[styles.sectionWrap, menuEntryId && styles.sectionWrapRaised]}>
            <SectionCard>
              <SectionTitle title={kind === 'income' ? 'Income list' : 'Expense list'} />
              {kind === 'expense' ? (
                ledgerEntries.length === 0 ? (
                  <EmptyState
                    body="Use the header button to add recurring bills, groceries, and one-time spending. Add categories from inside the modal when you need one."
                    title="No expense entries yet"
                  />
                ) : (
                isPayPeriodUnavailable ? (
                  <EmptyState
                    body="Mark one recurring income as the primary pay-period anchor to view expense groups for this range."
                    title="Pay period needs a primary income"
                  />
                ) : expenseGroups.length === 0 ? (
                  <EmptyState
                    body="There are no expense transactions inside this range yet."
                    title="No expenses in this period"
                  />
                ) : (
                  <View style={styles.entrySections}>
                    {expenseRange ? <Text style={styles.rangeLabel}>{expenseRange.label}</Text> : null}
                    <View style={styles.entrySection}>
                      <View style={styles.entrySectionCopy}>
                        <Text style={styles.entrySectionTitle}>One-time expenses</Text>
                      </View>
                      {oneTimeExpenseGroups.length === 0 ? (
                        <Text style={styles.sectionEmptyText}>No one-time expenses in this range.</Text>
                      ) : (
                        renderExpenseGroups(oneTimeExpenseGroups)
                      )}
                    </View>
                    <Divider />
                    <View style={styles.entrySection}>
                      <View style={styles.entrySectionCopy}>
                        <Text style={styles.entrySectionTitle}>Recurring expenses</Text>
                      </View>
                      {recurringExpenseGroups.length === 0 ? (
                        <Text style={styles.sectionEmptyText}>No recurring expenses in this range.</Text>
                      ) : (
                        renderExpenseGroups(recurringExpenseGroups)
                      )}
                    </View>
                  </View>
                )
              )) : (
                <View style={styles.entrySections}>
                  <View style={styles.entrySection}>
                    <View style={styles.entrySectionCopy}>
                      <Text style={styles.entrySectionTitle}>Income</Text>
                    </View>
                    {incomeEntries.length === 0 ? (
                      <Text style={styles.sectionEmptyText}>No income entries yet.</Text>
                    ) : (
                      renderEntryRows(incomeEntries)
                    )}
                  </View>
                  <Divider />
                  <View style={styles.entrySection}>
                    <View style={styles.entrySectionCopy}>
                      <Text style={styles.entrySectionTitle}>Savings</Text>
                    </View>
                    <Pressable onPress={openSavingsModal} style={styles.row}>
                      <View style={styles.rowMain}>
                        <CategoryAvatar
                          color={savingsCategory?.color ?? theme.primary}
                          label={savingsCategory?.name ?? 'Savings'}
                        />
                        <View style={styles.copy}>
                          <Text style={styles.rowTitle}>{savingsCategory?.name ?? 'Savings'}</Text>
                          <Text style={styles.rowBody}>
                            Standing balance. Not tied to a date or recurrence.
                          </Text>
                        </View>
                        <Text style={styles.amount}>
                          {formatCurrency(savingsAmountCents, currencyCode, locale)}
                        </Text>
                      </View>
                    </Pressable>
                  </View>
                </View>
              )}
            </SectionCard>
          </View>
          <View style={styles.sectionWrap}>
            <SectionCard>
              <SectionTitle
                action={
                  <Pressable
                    onPress={() => {
                      openCategoryModal();
                    }}
                    style={styles.categoryHeaderButton}
                  >
                    <Ionicons color={theme.primaryStrong} name="add" size={16} />
                    <Text style={styles.categoryHeaderButtonLabel}>Add</Text>
                  </Pressable>
                }
                title={kind === 'income' ? 'Income categories' : 'Expense categories'}
              />
              {categories.length === 0 ? (
                <EmptyState
                  action={
                    <View style={styles.emptyAction}>
                      <Button
                        label={`Add ${kind} category`}
                        onPress={() => {
                          openCategoryModal();
                        }}
                        tone="secondary"
                      />
                    </View>
                  }
                  body={`Create a ${kind} category here so new ${kind} entries have somewhere to go.`}
                  title={`No ${kind} categories yet`}
                />
              ) : (
                <View style={styles.categorySection}>
                  <ChoiceChips
                    onChange={setCategoryFilter}
                    options={[...CATEGORY_FILTER_OPTIONS]}
                    selected={categoryFilter}
                  />
                  {filteredCategories.length === 0 ? (
                    <EmptyState
                      body={
                        categoryFilter === 'archived'
                          ? `Archive a ${kind} category from its edit screen to see it here.`
                          : `Add a ${kind} category to start organizing your entries.`
                      }
                      title={
                        categoryFilter === 'archived'
                          ? `No archived ${kind} categories`
                          : `No active ${kind} categories`
                      }
                    />
                  ) : (
                    <View style={styles.categoryGrid}>
                      {filteredCategories.map((category) => {
                        return (
                          <Pressable
                            key={category.id}
                            onPress={() => {
                              openCategoryModal(category.id);
                            }}
                            style={[styles.row, styles.categoryGridItem]}
                          >
                            <View style={styles.categoryRowMain}>
                              <CategoryAvatar color={category.color} label={category.name} />
                              <View style={styles.categoryCopy}>
                                <Text style={styles.rowTitle}>{category.name}</Text>
                              </View>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              )}
            </SectionCard>
          </View>
        </ScreenContainer>
      </View>
      <PopupModal onClose={closeExpenseGroupModal} visible={Boolean(selectedExpenseGroup)}>
        {selectedExpenseGroup ? (
          <SectionCard>
            <SectionTitle
              description={
                expenseRange
                  ? `${getExpenseGroupSectionLabel(selectedExpenseGroup.section)} • ${expenseRange.label}`
                  : getExpenseGroupSectionLabel(selectedExpenseGroup.section)
              }
              title={selectedExpenseGroup.categoryName}
            />
            <View style={styles.expenseTransactionDateGroups}>
              {selectedExpenseDateGroups.map((dateGroup) => (
                <View key={dateGroup.date} style={styles.expenseTransactionDateGroup}>
                  <Text style={styles.expenseTransactionDateHeading}>
                    {formatIsoDate(dateGroup.date, locale, {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </Text>
                  <View style={styles.expenseTransactionList}>
                    {dateGroup.occurrences.map((occurrence) => {
                      const entry = entryById.get(occurrence.entryId);
                      const rowContent = (
                        <View style={styles.expenseTransactionCopy}>
                          <View style={styles.expenseTransactionHeader}>
                            <Text style={styles.expenseTransactionTitle}>
                              {occurrence.note || 'Expense'}
                            </Text>
                          </View>
                          <View style={styles.expenseTransactionMetaRow}>
                            <Text style={styles.amount}>
                              {formatCurrency(occurrence.amountCents, currencyCode, locale)}
                            </Text>
                            {entry && entry.recurrence !== 'none' ? (
                              <InlineBadge label={getRecurrenceBadgeLabel(entry)} />
                            ) : null}
                          </View>
                        </View>
                      );

                      if (entry) {
                        return (
                          <Pressable
                            key={`${occurrence.entryId}-${occurrence.date}`}
                            onPress={() => {
                              openEntryModal(entry.id);
                            }}
                            style={styles.expenseTransactionRow}
                          >
                            {rowContent}
                          </Pressable>
                        );
                      }

                      return (
                        <View key={`${occurrence.entryId}-${occurrence.date}`} style={styles.expenseTransactionRow}>
                          {rowContent}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          </SectionCard>
        ) : null}
      </PopupModal>
      {renderEntryMenuPopover()}
      <PopupModal onClose={closeEntryModal} visible={isEntryModalVisible}>
        <EntryEditorCard
          categories={categories}
          hasExistingPrimaryIncome={hasExistingPrimaryIncome}
          initialEntry={editingEntry}
          isSaving={isMutating}
          lockedKind={kind}
          onCancel={closeEntryModal}
          onCreateCategory={() => {
            openCategoryModal();
          }}
          onDelete={
            editingEntry
              ? () => {
                  requestDeleteEntry(editingEntry);
                }
              : undefined
          }
          onSubmit={async (draft) => {
            try {
              await saveEntry(draft);
              showToast({
                message: draft.id
                  ? `${kind === 'income' ? 'Income' : 'Expense'} saved.`
                  : `${kind === 'income' ? 'Income' : 'Expense'} added.`,
                tone: 'success',
              });
              closeEntryModal();
            } catch (error) {
              showToast({
                message: error instanceof Error ? error.message : `Failed to save ${kind}.`,
                tone: 'error',
              });
            }
          }}
          preferredCategoryId={preferredCategoryId}
          submitLabel={editingEntry ? 'Save' : `Add ${kind}`}
          title={editingEntry ? `Edit ${kind}` : `Add ${kind}`}
        />
      </PopupModal>
      <PopupModal centerContent hideCloseButton onClose={closeDeleteModal} visible={isDeleteModalVisible}>
        <SectionCard>
          <SectionTitle
            description="This action removes the entry from your budget."
            title={pendingDeleteEntry ? `Delete ${pendingDeleteEntry.kind}?` : 'Delete entry?'}
          />
          <View style={styles.deleteModalActions}>
            <View style={styles.deleteModalActionCell}>
              <Button disabled={isMutating} label="Cancel" onPress={closeDeleteModal} tone="secondary" />
            </View>
            <View style={styles.deleteModalActionCell}>
              <Button
                disabled={isMutating}
                label="Confirm delete"
                onPress={() => {
                  void confirmDeleteEntry();
                }}
                tone="danger"
              />
            </View>
          </View>
        </SectionCard>
      </PopupModal>
      <PopupModal onClose={closeCategoryModal} visible={isCategoryModalVisible}>
        <CategoryEditorCard
          initialCategory={editingCategory}
          isSaving={isMutating}
          kind={kind}
          onCancel={closeCategoryModal}
          onDelete={
            editingCategory && !isSavingsCategory(editingCategory)
              ? () => {
                  requestDeleteCategory(editingCategory);
                }
              : undefined
          }
          onSubmit={async (draft) => {
            try {
              const categoryId = await saveCategory(draft);

              if (isEntryModalVisible) {
                setPreferredCategoryId(categoryId);
              }

              showToast({
                message: draft.id ? 'Category saved.' : 'Category created.',
                tone: 'success',
              });
              closeCategoryModal();
            } catch (error) {
              showToast({
                message: error instanceof Error ? error.message : 'Failed to save category.',
                tone: 'error',
              });
            }
          }}
        />
      </PopupModal>
      <PopupModal onClose={closeSavingsModal} visible={isSavingsModalVisible}>
        <SavingsEditorCard
          amountCents={savingsAmountCents}
          isSaving={isMutating}
          onCancel={closeSavingsModal}
          onSubmit={async (amountCents) => {
            try {
              await saveSavingsAmount(amountCents);
              showToast({
                message: 'Savings updated.',
                tone: 'success',
              });
              closeSavingsModal();
            } catch (error) {
              showToast({
                message: error instanceof Error ? error.message : 'Failed to save savings.',
                tone: 'error',
              });
            }
          }}
        />
      </PopupModal>
      <PopupModal
        centerContent
        hideCloseButton
        onClose={closeCategoryDeleteModal}
        visible={isCategoryDeleteModalVisible}
      >
        <SectionCard>
          <SectionTitle
            description="This action removes the category from your budget."
            title={pendingDeleteCategory ? `Delete ${pendingDeleteCategory.kind} category?` : 'Delete category?'}
          />
          <View style={styles.deleteModalActions}>
            <View style={styles.deleteModalActionCell}>
              <Button
                disabled={isMutating}
                label="Cancel"
                onPress={closeCategoryDeleteModal}
                tone="secondary"
              />
            </View>
            <View style={styles.deleteModalActionCell}>
              <Button
                disabled={isMutating}
                label="Confirm delete"
                onPress={() => {
                  void confirmDeleteCategory();
                }}
                tone="danger"
              />
            </View>
          </View>
        </SectionCard>
      </PopupModal>
    </>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    amount: {
      color: theme.textPrimary,
      fontSize: 16,
      fontWeight: '800',
    },
    badgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    categoryHeaderButton: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 999,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    categoryHeaderButtonLabel: {
      color: theme.primaryStrong,
      fontSize: 13,
      fontWeight: '700',
    },
    categoryGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
      overflow: 'visible',
    },
    categoryGridItem: {
      width: '48%',
    },
    categoryCopy: {
      flex: 1,
      justifyContent: 'center',
    },
    categoryRowMain: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      overflow: 'visible',
    },
    categorySection: {
      gap: 12,
    },
    copy: {
      flex: 1,
      gap: 6,
      overflow: 'visible',
    },
    categoryGroup: {
      gap: 10,
    },
    categoryGroupHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    categoryGroupLeft: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
    },
    categoryGroupTitle: {
      color: theme.textPrimary,
      fontSize: 15,
      fontWeight: '800',
    },
    categoryGroupValue: {
      color: theme.textSecondary,
      fontSize: 13,
      fontWeight: '700',
    },
    deleteModalActionCell: {
      flex: 1,
    },
    deleteModalActions: {
      flexDirection: 'row',
      gap: 10,
    },
    entrySection: {
      gap: 12,
    },
    entrySectionCopy: {
      gap: 4,
    },
    entrySectionTitle: {
      color: theme.textPrimary,
      fontSize: 16,
      fontWeight: '800',
    },
    entrySections: {
      gap: 16,
    },
    expenseGroupCard: {
      alignItems: 'center',
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 22,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 12,
      padding: 16,
    },
    expenseGroupLeft: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      gap: 12,
      minWidth: 0,
    },
    expenseGroupList: {
      gap: 12,
    },
    expenseGroupPercent: {
      color: theme.textSecondary,
      fontSize: 15,
      fontWeight: '700',
      minWidth: 52,
      textAlign: 'right',
    },
    expenseGroupTitle: {
      color: theme.textPrimary,
      flexShrink: 1,
      fontSize: 16,
      fontWeight: '700',
    },
    expenseGroupValue: {
      color: theme.textPrimary,
      fontSize: 16,
      fontWeight: '800',
      minWidth: 88,
      textAlign: 'right',
    },
    expenseTransactionCopy: {
      flex: 1,
      gap: 6,
    },
    expenseTransactionDateGroup: {
      gap: 10,
    },
    expenseTransactionDateGroups: {
      gap: 16,
    },
    expenseTransactionDateHeading: {
      color: theme.textSecondary,
      fontSize: 15,
      fontWeight: '700',
    },
    expenseTransactionHeader: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
    },
    expenseTransactionHeaderRight: {
      alignItems: 'flex-end',
      flexDirection: 'column',
      gap: 8,
    },
    expenseTransactionList: {
      gap: 12,
    },
    expenseTransactionMetaRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    expenseTransactionRow: {
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 18,
      borderWidth: 1,
      padding: 14,
    },
    expenseTransactionTitle: {
      color: theme.textPrimary,
      flex: 1,
      fontSize: 15,
      fontWeight: '700',
    },
    emptyAction: {
      minWidth: 180,
    },
    groupedList: {
      gap: 16,
    },
    groupedRows: {
      gap: 12,
    },
    legend: {
      gap: 8,
    },
    legendDot: {
      borderRadius: 999,
      height: 10,
      width: 10,
    },
    legendLabel: {
      color: theme.textSecondary,
      fontSize: 13,
      fontWeight: '600',
    },
    legendLeft: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
    },
    legendRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    legendValue: {
      color: theme.textPrimary,
      fontSize: 13,
      fontWeight: '700',
    },
    headerRow: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 10,
      justifyContent: 'space-between',
      zIndex: 3,
    },
    list: {
      gap: 12,
      overflow: 'visible',
    },
    menuAction: {
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    menuActionText: {
      color: theme.textPrimary,
      fontSize: 14,
      fontWeight: '700',
    },
    menuActionTextDanger: {
      color: theme.danger,
    },
    menuBackdrop: {
      backgroundColor: 'transparent',
    },
    menuButton: {
      alignItems: 'center',
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 999,
      borderWidth: 1,
      height: 32,
      justifyContent: 'center',
      width: 32,
    },
    menuPanel: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 18,
      borderWidth: 1,
      minWidth: 128,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.22,
      shadowRadius: 18,
    },
    menuWrap: {
      alignItems: 'flex-end',
      overflow: 'visible',
      position: 'relative',
      zIndex: 900,
    },
    radialCenter: {
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 999,
      borderWidth: 1,
      gap: 6,
      height: 132,
      justifyContent: 'center',
      paddingHorizontal: 12,
      width: 132,
    },
    radialCenterEyebrow: {
      color: theme.textMuted,
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
    },
    radialCenterValue: {
      color: theme.textPrimary,
      fontSize: 24,
      fontWeight: '900',
      lineHeight: 28,
      textAlign: 'center',
      width: '100%',
    },
    radialChart: {
      alignItems: 'center',
      height: RADIAL_CHART_SIZE,
      justifyContent: 'center',
      position: 'relative',
      width: RADIAL_CHART_SIZE,
    },
    radialChartWrap: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 8,
    },
    radialSvg: {
      position: 'absolute',
    },
    root: {
      flex: 1,
    },
    rowMenuOpen: {
      elevation: 900,
      zIndex: 900,
    },
    row: {
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 22,
      borderWidth: 1,
      gap: 10,
      overflow: 'visible',
      padding: 14,
      position: 'relative',
      zIndex: 1,
    },
    rowBody: {
      color: theme.textMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    rowMain: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
      overflow: 'visible',
    },
    rowTitle: {
      color: theme.textPrimary,
      flex: 1,
      fontSize: 16,
      fontWeight: '700',
    },
    rangeLabel: {
      color: theme.textSecondary,
      fontSize: 13,
      fontWeight: '700',
    },
    sectionEmptyText: {
      color: theme.textMuted,
      fontSize: 14,
      lineHeight: 20,
    },
    sectionWrap: {
      overflow: 'visible',
      position: 'relative',
    },
    sectionWrapRaised: {
      elevation: 800,
      zIndex: 800,
    },
  });
}
