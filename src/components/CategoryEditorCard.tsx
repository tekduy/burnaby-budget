import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ColorPicker from 'react-native-wheel-color-picker';

import { useAppTheme } from '../context/AppThemeContext';
import { useToast } from '../context/ToastContext';
import { CATEGORY_COLORS } from '../data/seed';
import { isSavingsCategory } from '../domain/categories';
import type { Category, CategoryDraft, EntryKind } from '../domain/types';
import type { AppTheme } from '../theme';
import { Button, SectionCard, SectionTitle, TextField, ToggleRow } from './ui';
import { CategoryAvatar } from './CategoryAvatar';

type FormState = {
  archived: boolean;
  color: string;
  name: string;
};

function buildState(category?: Category | null): FormState {
  return {
    archived: category?.archived ?? false,
    color: category?.color ?? CATEGORY_COLORS[0],
    name: category?.name ?? '',
  };
}

export function CategoryEditorCard({
  initialCategory,
  isSaving,
  kind,
  onCancel,
  onDelete,
  onSubmit,
}: {
  initialCategory?: Category | null;
  isSaving?: boolean;
  kind: EntryKind;
  onCancel?: () => void;
  onDelete?: () => void;
  onSubmit: (draft: CategoryDraft) => Promise<void> | void;
}) {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [formState, setFormState] = useState<FormState>(buildState(initialCategory));
  const [showPicker, setShowPicker] = useState(false);
  const isProtectedSavingsCategory = isSavingsCategory(initialCategory);

  useEffect(() => {
    setFormState(buildState(initialCategory));
    setShowPicker(false);
  }, [initialCategory]);

  const submit = async () => {
    if (!formState.name.trim()) {
      showToast({ message: 'Enter a category name.', tone: 'error' });
      return;
    }

    await onSubmit({
      archived: isProtectedSavingsCategory ? false : formState.archived,
      color: formState.color,
      id: initialCategory?.id,
      kind,
      name: formState.name,
    });
  };

  return (
    <SectionCard>
      <SectionTitle
        description={`These colors appear in the ${kind} list and the overview bars.`}
        title={initialCategory ? `Edit ${kind} category` : `New ${kind} category`}
      />
      <View style={styles.previewRow}>
        <CategoryAvatar color={formState.color} label={formState.name || kind} />
        <View style={styles.previewCopy}>
          <Text style={styles.previewTitle}>{formState.name || 'Preview category'}</Text>
          <Text style={styles.previewBody}>Start with swatches, then open the color picker if you need something custom.</Text>
        </View>
      </View>
      <TextField
        autoCapitalize="words"
        label="Category name"
        onChangeText={(name) => {
          setFormState((previous) => ({ ...previous, name }));
        }}
        placeholder={kind === 'income' ? 'Freelance' : 'Pokemon cards'}
        value={formState.name}
      />
      <View style={styles.swatches}>
        {CATEGORY_COLORS.map((color) => {
          const active = formState.color.toLowerCase() === color.toLowerCase();

          return (
            <Pressable
              key={color}
              onPress={() => {
                setFormState((previous) => ({ ...previous, color }));
              }}
              style={[styles.swatch, { backgroundColor: color }, active && styles.swatchActive]}
            />
          );
        })}
      </View>
      <Button
        disabled={isSaving}
        label={showPicker ? 'Hide custom picker' : 'Use custom color'}
        onPress={() => {
          setShowPicker((previous) => !previous);
        }}
        tone="secondary"
      />
      {showPicker ? (
        <View style={styles.pickerWrap}>
          <ColorPicker
            color={formState.color}
            noSnap
            onColorChange={(color) => {
              setFormState((previous) => ({ ...previous, color }));
            }}
            onColorChangeComplete={(color) => {
              setFormState((previous) => ({ ...previous, color }));
            }}
            palette={CATEGORY_COLORS}
            sliderSize={22}
            swatches={false}
            thumbSize={28}
            useNativeDriver={false}
            useNativeLayout={false}
          />
        </View>
      ) : null}
      {initialCategory && !isProtectedSavingsCategory ? (
        <ToggleRow
          description="Archived categories stay on past entries but drop out of new-entry pickers."
          onValueChange={(archived) => {
            setFormState((previous) => ({ ...previous, archived }));
          }}
          title="Archive this category"
          value={formState.archived}
        />
      ) : null}
      <View style={styles.actions}>
        <View style={styles.actionRow}>
          {onCancel ? (
            <View style={styles.actionCell}>
              <Button disabled={isSaving} label="Cancel" onPress={onCancel} tone="secondary" />
            </View>
          ) : null}
          <View style={styles.actionCell}>
            <Button
              disabled={isSaving}
              label={initialCategory ? 'Save category' : 'Create category'}
              onPress={() => void submit()}
            />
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
    pickerWrap: {
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 24,
      borderWidth: 1,
      minHeight: 300,
      overflow: 'hidden',
      padding: 12,
    },
    previewBody: {
      color: theme.textMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    previewCopy: {
      flex: 1,
      gap: 4,
    },
    previewRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
    },
    previewTitle: {
      color: theme.textPrimary,
      fontSize: 16,
      fontWeight: '700',
    },
    swatch: {
      borderColor: 'transparent',
      borderRadius: 14,
      borderWidth: 2,
      height: 28,
      width: 28,
    },
    swatchActive: {
      borderColor: theme.textPrimary,
    },
    swatches: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
  });
}
