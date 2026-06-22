import { useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../context/AppThemeContext';
import { useToast } from '../context/ToastContext';
import { isSavingsCategory } from '../domain/categories';
import { getDayOfMonth, getTodayIsoDate, isIsoDate } from '../domain/date';
import { formatAmountInput, parseAmountInput } from '../domain/money';
import type { Category, Entry, EntryDraft, EntryKind, Recurrence } from '../domain/types';
import type { AppTheme } from '../theme';
import { Button, ChoiceChips, DateField, SectionCard, SectionTitle, TextField, ToggleRow } from './ui';

const RECURRENCE_OPTIONS: Array<{ label: string; value: Recurrence }> = [
  { label: 'One-time', value: 'none' },
  { label: 'Weekly', value: 'weekly' },
  { label: 'Biweekly', value: 'biweekly' },
  { label: 'Monthly', value: 'monthly' },
  { label: 'Semimonthly', value: 'semimonthly' },
];

const KIND_OPTIONS: Array<{ label: string; value: EntryKind }> = [
  { label: 'Expense', value: 'expense' },
  { label: 'Income', value: 'income' },
];

type FormState = {
  amount: string;
  categoryId: string;
  endDate: string;
  isPrimaryIncome: boolean;
  kind: EntryKind;
  note: string;
  recurrence: Recurrence;
  secondaryDayOfMonth: string;
  startDate: string;
};

function buildState(entry?: Entry, kind: EntryKind = 'expense', categoryId = ''): FormState {
  return {
    amount: entry ? formatAmountInput(entry.amountCents) : '',
    categoryId: entry?.categoryId ?? categoryId,
    endDate: entry?.endDate ?? '',
    isPrimaryIncome: entry?.isPrimaryIncome ?? false,
    kind: entry?.kind ?? kind,
    note: entry?.note ?? '',
    recurrence: entry?.recurrence ?? 'none',
    secondaryDayOfMonth: entry?.secondaryDayOfMonth ? String(entry.secondaryDayOfMonth) : '',
    startDate: entry?.startDate ?? getTodayIsoDate(),
  };
}

export function EntryEditorCard({
  categories,
  hasExistingPrimaryIncome,
  initialEntry,
  isSaving,
  lockedKind,
  onCancel,
  onCreateCategory,
  onDelete,
  onSubmit,
  preferredCategoryId,
  requireRecurring,
  submitLabel,
  title,
}: {
  categories: Category[];
  hasExistingPrimaryIncome?: boolean;
  initialEntry?: Entry | null;
  isSaving?: boolean;
  lockedKind?: EntryKind;
  onCancel?: () => void;
  onCreateCategory?: () => void;
  onDelete?: () => void;
  onSubmit: (entry: EntryDraft) => Promise<void> | void;
  preferredCategoryId?: string | null;
  requireRecurring?: boolean;
  submitLabel: string;
  title: string;
}) {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const firstCategoryByKind = useMemo(
    () => ({
      expense: categories.find((category) => category.kind === 'expense' && !category.archived)?.id ?? '',
      income:
        categories.find(
          (category) => category.kind === 'income' && !category.archived && !isSavingsCategory(category)
        )?.id ?? '',
    }),
    [categories]
  );
  const [formState, setFormState] = useState<FormState>(
    buildState(initialEntry ?? undefined, lockedKind ?? 'expense', firstCategoryByKind.expense)
  );
  const [isPrimaryIncomeHelpOpen, setIsPrimaryIncomeHelpOpen] = useState(false);
  const resetKey = `${initialEntry?.id ?? 'new'}:${lockedKind ?? 'unlocked'}`;
  const lastResetKeyRef = useRef(resetKey);
  const appliedPreferredCategoryIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (lastResetKeyRef.current === resetKey) {
      return;
    }

    lastResetKeyRef.current = resetKey;
    setFormState(
      buildState(
        initialEntry ?? undefined,
        lockedKind ?? initialEntry?.kind ?? 'expense',
        firstCategoryByKind[lockedKind ?? initialEntry?.kind ?? 'expense']
      )
    );
    setIsPrimaryIncomeHelpOpen(false);
    appliedPreferredCategoryIdRef.current = null;
  }, [firstCategoryByKind, initialEntry, lockedKind, resetKey]);

  const activeKind = lockedKind ?? formState.kind;
  const availableCategories = useMemo(
    () =>
      categories.filter(
        (category) =>
          category.kind === activeKind &&
          !isSavingsCategory(category) &&
          (!category.archived || category.id === formState.categoryId)
      ),
    [activeKind, categories, formState.categoryId]
  );
  const isPrimaryIncomeDisabled =
    activeKind === 'income' && Boolean(hasExistingPrimaryIncome) && !initialEntry?.isPrimaryIncome;

  useEffect(() => {
    const defaultCategoryId = firstCategoryByKind[activeKind];

    if (formState.categoryId || !defaultCategoryId) {
      return;
    }

    setFormState((previous) => {
      if (previous.categoryId) {
        return previous;
      }

      return {
        ...previous,
        categoryId: defaultCategoryId,
      };
    });
  }, [activeKind, firstCategoryByKind, formState.categoryId]);

  useEffect(() => {
    if (!preferredCategoryId) {
      appliedPreferredCategoryIdRef.current = null;
      return;
    }

    if (!availableCategories.some((category) => category.id === preferredCategoryId)) {
      appliedPreferredCategoryIdRef.current = null;
      return;
    }

    if (appliedPreferredCategoryIdRef.current === preferredCategoryId) {
      return;
    }

    appliedPreferredCategoryIdRef.current = preferredCategoryId;
    setFormState((previous) => ({
      ...previous,
      categoryId: preferredCategoryId,
    }));
  }, [availableCategories, preferredCategoryId]);

  useEffect(() => {
    if (!isPrimaryIncomeDisabled) {
      setIsPrimaryIncomeHelpOpen(false);
    }
  }, [isPrimaryIncomeDisabled]);

  const submit = async () => {
    const showValidationError = (message: string) => {
      showToast({ message, tone: 'error' });
    };

    const amountCents = parseAmountInput(formState.amount);

    if (amountCents === null || amountCents <= 0) {
      showValidationError('Enter an amount greater than zero.');
      return;
    }

    if (!formState.startDate) {
      showValidationError('Choose a start date.');
      return;
    }

    if (!isIsoDate(formState.startDate)) {
      showValidationError('Choose a valid start date.');
      return;
    }

    if (formState.endDate && !isIsoDate(formState.endDate)) {
      showValidationError('Choose a valid end date or leave it blank.');
      return;
    }

    if (!formState.categoryId) {
      showValidationError('Choose a category.');
      return;
    }

    if (requireRecurring && formState.recurrence === 'none') {
      showValidationError('This entry needs a recurring schedule.');
      return;
    }

    let secondaryDayOfMonth: number | null = null;

    if (formState.recurrence === 'semimonthly') {
      secondaryDayOfMonth = Number(formState.secondaryDayOfMonth);

      if (!Number.isInteger(secondaryDayOfMonth) || secondaryDayOfMonth < 1 || secondaryDayOfMonth > 31) {
        showValidationError('Enter the second semimonthly day as a number from 1 to 31.');
        return;
      }

      if (secondaryDayOfMonth === getDayOfMonth(formState.startDate)) {
        showValidationError('Pick a second semimonthly day that differs from the first date.');
        return;
      }
    }

    await onSubmit({
      amountCents,
      categoryId: formState.categoryId,
      endDate: formState.endDate || null,
      id: initialEntry?.id,
      isPrimaryIncome: activeKind === 'income' ? formState.isPrimaryIncome : false,
      kind: activeKind,
      note: formState.note,
      recurrence: formState.recurrence,
      secondaryDayOfMonth,
      startDate: formState.startDate,
    });
  };

  return (
    <SectionCard>
      <SectionTitle
        description="Track one-time and recurring items directly from this tab."
        title={title}
      />
      {!lockedKind ? (
        <ChoiceChips
          onChange={(kind) => {
            setFormState((previous) => ({
              ...previous,
              categoryId:
                previous.kind === kind && previous.categoryId
                  ? previous.categoryId
                  : firstCategoryByKind[kind],
              isPrimaryIncome: kind === 'income' ? previous.isPrimaryIncome : false,
              kind,
            }));
          }}
          options={KIND_OPTIONS}
          selected={formState.kind}
        />
      ) : null}
      <TextField
        keyboardType="decimal-pad"
        label="Amount"
        onChangeText={(amount) => {
          setFormState((previous) => ({ ...previous, amount }));
        }}
        placeholder="0.00"
        value={formState.amount}
      />
      <View style={styles.group}>
        <Text style={styles.label}>Category</Text>
        <ChoiceChips
          onChange={(categoryId) => {
            setFormState((previous) => ({ ...previous, categoryId }));
          }}
          options={availableCategories.map((category) => ({
            dotColor: category.color,
            label: category.name,
            value: category.id,
          }))}
          selected={formState.categoryId}
        />
        {availableCategories.length === 0 ? (
          <Text style={styles.helperText}>
            Add a {activeKind} category below before saving this entry.
          </Text>
        ) : null}
        {onCreateCategory ? (
          <Pressable
            onPress={onCreateCategory}
            style={styles.categoryActionButton}
          >
            <View style={styles.categoryActionIcon}>
              <Ionicons color={theme.primaryStrong} name="add" size={14} />
            </View>
            <Text style={styles.categoryActionLabel}>Add new category</Text>
          </Pressable>
        ) : null}
      </View>
      <TextField
        label="Note"
        multiline
        onChangeText={(note) => {
          setFormState((previous) => ({ ...previous, note }));
        }}
        placeholder="Optional note"
        value={formState.note}
      />
      <DateField
        label={formState.recurrence === 'none' ? 'Date' : 'First date'}
        onChangeText={(startDate) => {
          setFormState((previous) => ({ ...previous, startDate }));
        }}
        value={formState.startDate}
      />
      <View style={styles.group}>
        <Text style={styles.label}>Recurrence</Text>
        <ChoiceChips
          onChange={(recurrence) => {
            setFormState((previous) => ({
              ...previous,
              isPrimaryIncome:
                recurrence === 'none' && previous.isPrimaryIncome ? false : previous.isPrimaryIncome,
              recurrence,
            }));
          }}
          options={
            requireRecurring
              ? RECURRENCE_OPTIONS.filter((option) => option.value !== 'none')
              : RECURRENCE_OPTIONS
          }
          selected={formState.recurrence}
        />
      </View>
      {formState.recurrence === 'semimonthly' ? (
        <TextField
          helper="Use the second day of the month, like 15 or 30."
          keyboardType="number-pad"
          label="Second day of month"
          onChangeText={(secondaryDayOfMonth) => {
            setFormState((previous) => ({ ...previous, secondaryDayOfMonth }));
          }}
          placeholder="15"
          value={formState.secondaryDayOfMonth}
        />
      ) : null}
      {formState.recurrence !== 'none' ? (
        <DateField
          allowClear
          helper="Optional. Leave blank for ongoing recurring items."
          label="End date"
          minimumDate={formState.startDate}
          onChangeText={(endDate) => {
            setFormState((previous) => ({ ...previous, endDate }));
          }}
          placeholder="No end date"
          value={formState.endDate}
        />
      ) : null}
      {activeKind === 'income' ? (
        <>
          <ToggleRow
            description="Use one recurring income source as the anchor for pay-period calculations."
            disabled={isPrimaryIncomeDisabled}
            onValueChange={(isPrimaryIncome) => {
              setFormState((previous) => ({ ...previous, isPrimaryIncome }));
            }}
            title="Use as primary pay-period income"
            value={formState.isPrimaryIncome}
          />
          {isPrimaryIncomeDisabled ? (
            <View style={styles.primaryHelpWrap}>
              <Pressable
                onPress={() => {
                  setIsPrimaryIncomeHelpOpen((previous) => !previous);
                }}
                style={styles.primaryHelpToggle}
              >
                <View style={styles.primaryHelpIcon}>
                  <Ionicons
                    color={theme.textSecondary}
                    name={isPrimaryIncomeHelpOpen ? 'help-circle' : 'help-circle-outline'}
                    size={15}
                  />
                </View>
                <Text style={styles.primaryHelpLabel}>
                  {isPrimaryIncomeHelpOpen ? 'Hide why this is disabled' : 'Why is this disabled?'}
                </Text>
              </Pressable>
              {isPrimaryIncomeHelpOpen ? (
                <View style={styles.primaryHelpPanel}>
                  <Text style={styles.primaryHelpText}>
                    Only one recurring income can act as the pay-period anchor at a time. Edit the
                    current primary income entry if you want to move that role here.
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}
      <View style={styles.actions}>
        <View style={styles.actionRow}>
          {onCancel ? (
            <View style={styles.actionCell}>
              <Button disabled={isSaving} label="Cancel" onPress={onCancel} tone="secondary" />
            </View>
          ) : null}
          <View style={styles.actionCell}>
            <Button disabled={isSaving} label={submitLabel} onPress={() => void submit()} />
          </View>
        </View>
        {onDelete ? <Button disabled={isSaving} label="Delete" onPress={onDelete} tone="danger" /> : null}
      </View>
    </SectionCard>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    actionCell: {
      flex: 1,
    },
    actionRow: {
      flexDirection: 'row',
      gap: 10,
    },
    actions: {
      gap: 10,
    },
    categoryActionButton: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      flexDirection: 'row',
      gap: 8,
      paddingVertical: 4,
    },
    categoryActionIcon: {
      alignItems: 'center',
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 999,
      borderWidth: 1,
      height: 18,
      justifyContent: 'center',
      width: 18,
    },
    categoryActionLabel: {
      color: theme.primaryStrong,
      fontSize: 13,
      fontWeight: '700',
    },
    group: {
      gap: 10,
    },
    helperText: {
      color: theme.textMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    label: {
      color: theme.textSecondary,
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    primaryHelpIcon: {
      alignItems: 'center',
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 999,
      borderWidth: 1,
      height: 22,
      justifyContent: 'center',
      width: 22,
    },
    primaryHelpLabel: {
      color: theme.textMuted,
      fontSize: 13,
      fontWeight: '700',
    },
    primaryHelpPanel: {
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 18,
      borderWidth: 1,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    primaryHelpText: {
      color: theme.textSecondary,
      fontSize: 13,
      lineHeight: 18,
    },
    primaryHelpToggle: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      flexDirection: 'row',
      gap: 8,
    },
    primaryHelpWrap: {
      gap: 10,
    },
  });
}
