import type { CSSProperties, ReactNode } from 'react';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  UIManager,
  View,
  findNodeHandle,
  type KeyboardTypeOptions,
} from 'react-native';

import { useAppTheme } from '../context/AppThemeContext';
import { ToastHost, ToastViewport } from '../context/ToastContext';
import type { AppTheme } from '../theme';

const visibleModalIds: string[] = [];
const modalStackSubscribers = new Set<(topModalId: string | null) => void>();
const ModalScrollContext = createContext<{
  scrollToField: (field: TextInput | null) => void;
} | null>(null);

function getTopModalId() {
  return visibleModalIds.length > 0 ? visibleModalIds[visibleModalIds.length - 1] : null;
}

function notifyModalStackSubscribers() {
  const topModalId = getTopModalId();

  for (const subscriber of modalStackSubscribers) {
    subscriber(topModalId);
  }
}

function addVisibleModal(id: string) {
  const existingIndex = visibleModalIds.indexOf(id);

  if (existingIndex >= 0) {
    visibleModalIds.splice(existingIndex, 1);
  }

  visibleModalIds.push(id);
  notifyModalStackSubscribers();
}

function removeVisibleModal(id: string) {
  const existingIndex = visibleModalIds.indexOf(id);

  if (existingIndex < 0) {
    return;
  }

  visibleModalIds.splice(existingIndex, 1);
  notifyModalStackSubscribers();
}

function subscribeToModalStack(subscriber: (topModalId: string | null) => void) {
  modalStackSubscribers.add(subscriber);
  subscriber(getTopModalId());

  return () => {
    modalStackSubscribers.delete(subscriber);
  };
}

function useUiTheme() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return { styles, theme };
}

export function ScreenContainer({ children }: { children: ReactNode }) {
  const { styles } = useUiTheme();

  return (
    <ScrollView
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled"
      style={styles.scroll}
    >
      {children}
    </ScrollView>
  );
}

export function SectionCard({
  children,
  tone = 'default',
}: {
  children: ReactNode;
  tone?: 'default' | 'accent' | 'warning';
}) {
  const { styles } = useUiTheme();

  return (
    <View
      style={[
        styles.card,
        tone === 'accent' && styles.cardAccent,
        tone === 'warning' && styles.cardWarning,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionTitle({
  action,
  description,
  title,
}: {
  action?: ReactNode;
  description?: string;
  title: string;
}) {
  const { styles } = useUiTheme();

  return (
    <View style={styles.sectionTitleRow}>
      <View style={styles.sectionTitleCopy}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {description ? <Text style={styles.sectionDescription}>{description}</Text> : null}
      </View>
      {action}
    </View>
  );
}

function buildLocalDate(value?: string | null) {
  if (!value) {
    return new Date();
  }

  const [year, month, day] = value.split('-').map(Number);

  if (!year || !month || !day) {
    return new Date();
  }

  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

function toLocalIsoDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function formatDateLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(buildLocalDate(value));
}

function buildHiddenWebDateInputStyle(): CSSProperties {
  return {
    height: 1,
    opacity: 0,
    pointerEvents: 'none',
    position: 'absolute',
    width: 1,
  };
}

export function TextField({
  autoCapitalize = 'none',
  error,
  helper,
  keyboardType,
  label,
  multiline,
  onChangeText,
  placeholder,
  value,
}: {
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  error?: string;
  helper?: string;
  keyboardType?: KeyboardTypeOptions;
  label: string;
  multiline?: boolean;
  onChangeText: (value: string) => void;
  placeholder?: string;
  value: string;
}) {
  const { styles, theme } = useUiTheme();
  const modalScrollContext = useContext(ModalScrollContext);
  const inputRef = useRef<TextInput | null>(null);

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        multiline={multiline}
        onChangeText={onChangeText}
        onFocus={() => {
          modalScrollContext?.scrollToField(inputRef.current);
        }}
        placeholder={placeholder}
        placeholderTextColor={theme.textMuted}
        ref={inputRef}
        selectionColor={theme.primary}
        style={[styles.input, multiline && styles.inputMultiline, error && styles.inputError]}
        value={value}
      />
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : helper ? (
        <Text style={styles.helperText}>{helper}</Text>
      ) : null}
    </View>
  );
}

export function DateField({
  allowClear,
  error,
  helper,
  label,
  maximumDate,
  minimumDate,
  onChangeText,
  placeholder,
  value,
}: {
  allowClear?: boolean;
  error?: string;
  helper?: string;
  label: string;
  maximumDate?: string;
  minimumDate?: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  value: string;
}) {
  const { styles, theme } = useUiTheme();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const webInputRef = useRef<HTMLInputElement | null>(null);
  const pickerDate = buildLocalDate(value);
  const pickerMinimumDate = minimumDate ? buildLocalDate(minimumDate) : undefined;
  const pickerMaximumDate = maximumDate ? buildLocalDate(maximumDate) : undefined;

  const helperNode = error ? (
    <Text style={styles.errorText}>{error}</Text>
  ) : helper ? (
    <Text style={styles.helperText}>{helper}</Text>
  ) : null;

  if (Platform.OS === 'web') {
    return (
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <View style={styles.webDateInputWrap}>
          <Pressable
            onPress={() => {
              const input = webInputRef.current;

              if (!input) {
                return;
              }

              if ('showPicker' in input && typeof input.showPicker === 'function') {
                input.showPicker();
                return;
              }

              input.focus();
              input.click();
            }}
            style={[styles.input, styles.dateButton, error && styles.inputError]}
          >
            <View style={styles.dateButtonRow}>
              <Text
                style={[
                  styles.dateButtonValue,
                  !value && styles.dateButtonPlaceholder,
                ]}
              >
                {value ? formatDateLabel(value) : placeholder ?? 'Select a date'}
              </Text>
              <Ionicons color={theme.textMuted} name="calendar-outline" size={18} />
            </View>
          </Pressable>
          <input
            aria-label={label}
            max={maximumDate}
            min={minimumDate}
            onChange={(event) => {
              onChangeText(event.currentTarget.value);
            }}
            placeholder={placeholder}
            ref={webInputRef}
            style={buildHiddenWebDateInputStyle()}
            type="date"
            value={value}
          />
        </View>
        {allowClear && value ? (
          <Pressable
            onPress={() => {
              onChangeText('');
            }}
            style={styles.dateAction}
          >
            <Text style={styles.dateActionText}>Clear date</Text>
          </Pressable>
        ) : null}
        {helperNode}
      </View>
    );
  }

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        onPress={() => {
          setIsPickerOpen(true);
        }}
        style={[styles.input, styles.dateButton, error && styles.inputError]}
      >
        <View style={styles.dateButtonRow}>
          <Text
            style={[
              styles.dateButtonValue,
              !value && styles.dateButtonPlaceholder,
            ]}
          >
            {value ? formatDateLabel(value) : placeholder ?? 'Select a date'}
          </Text>
          <Ionicons color={theme.textMuted} name="calendar-outline" size={18} />
        </View>
      </Pressable>
      {allowClear && value ? (
        <Pressable
          onPress={() => {
            onChangeText('');
          }}
          style={styles.dateAction}
        >
          <Text style={styles.dateActionText}>Clear date</Text>
        </Pressable>
      ) : null}
      {helperNode}
      {isPickerOpen ? (
        <View style={styles.datePickerWrap}>
          <DateTimePicker
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            maximumDate={pickerMaximumDate}
            minimumDate={pickerMinimumDate}
            mode="date"
            onChange={(event: DateTimePickerEvent, nextDate?: Date) => {
              if (Platform.OS !== 'ios') {
                setIsPickerOpen(false);
              }

              if (event.type !== 'set' || !nextDate) {
                return;
              }

              onChangeText(toLocalIsoDate(nextDate));
            }}
            value={pickerDate}
          />
          {Platform.OS === 'ios' ? (
            <Button
              label="Done"
              onPress={() => {
                setIsPickerOpen(false);
              }}
              tone="secondary"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function ChoiceChips<T extends string>({
  onChange,
  options,
  selected,
  singleLine,
}: {
  onChange: (value: T) => void;
  options: Array<{ dotColor?: string; label: string; value: T }>;
  selected: T;
  singleLine?: boolean;
}) {
  const { styles } = useUiTheme();
  const scrollRef = useRef<ScrollView | null>(null);
  const chipLayoutsRef = useRef<Record<string, { width: number; x: number }>>({});
  const [contentWidth, setContentWidth] = useState(0);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);

  useEffect(() => {
    if (!singleLine || viewportWidth === 0) {
      return;
    }

    const selectedChipLayout = chipLayoutsRef.current[selected];

    if (!selectedChipLayout) {
      return;
    }

    const maxScrollX = Math.max(contentWidth - viewportWidth, 0);
    const targetX = Math.min(
      Math.max(selectedChipLayout.x - (viewportWidth - selectedChipLayout.width) / 2, 0),
      maxScrollX,
    );
    const frameId = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ animated: true, x: targetX });
    });

    return () => {
      cancelAnimationFrame(frameId);
    };
  }, [contentWidth, layoutVersion, selected, singleLine, viewportWidth]);

  const content = (
    <>
      {options.map((option) => {
        const active = option.value === selected;

        return (
          <Pressable
            key={option.value}
            onLayout={(event) => {
              if (!singleLine) {
                return;
              }

              const nextLayout = event.nativeEvent.layout;
              const currentLayout = chipLayoutsRef.current[option.value];

              if (currentLayout?.width === nextLayout.width && currentLayout.x === nextLayout.x) {
                return;
              }

              chipLayoutsRef.current[option.value] = {
                width: nextLayout.width,
                x: nextLayout.x,
              };
              setLayoutVersion((current) => current + 1);
            }}
            onPress={() => {
              onChange(option.value);
            }}
            style={[styles.chip, active && styles.chipActive]}
          >
            {option.dotColor ? <ColorDot color={option.dotColor} /> : null}
            <Text
              numberOfLines={1}
              style={[styles.chipLabel, active && styles.chipLabelActive]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </>
  );

  if (singleLine) {
    return (
      <ScrollView
        contentContainerStyle={[styles.chipWrap, styles.chipWrapSingleLine]}
        horizontal
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={(width) => {
          setContentWidth(width);
        }}
        onLayout={(event) => {
          setViewportWidth(event.nativeEvent.layout.width);
        }}
        ref={scrollRef}
        showsHorizontalScrollIndicator={false}
      >
        {content}
      </ScrollView>
    );
  }

  return <View style={styles.chipWrap}>{content}</View>;
}

export function ToggleRow({
  description,
  disabled,
  onValueChange,
  title,
  value,
}: {
  description?: string;
  disabled?: boolean;
  onValueChange: (value: boolean) => void;
  title: string;
  value: boolean;
}) {
  const { styles, theme } = useUiTheme();

  return (
    <View style={[styles.toggleRow, disabled && styles.toggleRowDisabled]}>
      <View style={styles.toggleCopy}>
        <Text style={styles.toggleTitle}>{title}</Text>
        {description ? <Text style={styles.toggleDescription}>{description}</Text> : null}
      </View>
      <Switch
        disabled={disabled}
        onValueChange={onValueChange}
        thumbColor={theme.textPrimary}
        trackColor={{ false: theme.border, true: theme.primary }}
        value={value}
      />
    </View>
  );
}

export function Button({
  disabled,
  label,
  onPress,
  tone = 'primary',
}: {
  disabled?: boolean;
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'secondary' | 'danger';
}) {
  const { styles } = useUiTheme();

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        tone === 'secondary' && styles.secondaryButton,
        tone === 'danger' && styles.dangerButton,
        disabled && styles.buttonDisabled,
      ]}
    >
      <Text
        style={[
          styles.buttonLabel,
          tone === 'secondary' && styles.secondaryButtonLabel,
          disabled && styles.buttonLabelDisabled,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Pill({ label, value }: { label: string; value: string }) {
  const { styles } = useUiTheme();

  return (
    <View style={styles.pill}>
      <Text style={styles.pillLabel}>{label}</Text>
      <Text style={styles.pillValue}>{value}</Text>
    </View>
  );
}

export function EmptyState({
  action,
  body,
  title,
}: {
  action?: ReactNode;
  body: string;
  title: string;
}) {
  const { styles } = useUiTheme();

  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      {action}
    </View>
  );
}

export function PopupModal({
  centerContent = true,
  children,
  hideCloseButton = false,
  onClose,
  visible,
}: {
  centerContent?: boolean;
  children: ReactNode;
  hideCloseButton?: boolean;
  onClose: () => void;
  visible: boolean;
}) {
  const { styles, theme } = useUiTheme();
  const toastHostId = useRef(`popup-modal-${Math.random().toString(36).slice(2, 10)}`);
  const modalId = useRef(`modal-${Math.random().toString(36).slice(2, 10)}`);
  const [topModalId, setTopModalId] = useState<string | null>(null);
  const [latchedChildren, setLatchedChildren] = useState<ReactNode>(children);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const scrollRef = useRef<ScrollView | null>(null);
  const focusedFieldRef = useRef<TextInput | null>(null);
  const keyboardHeightRef = useRef(0);
  const scrollOffsetYRef = useRef(0);

  useEffect(() => subscribeToModalStack(setTopModalId), []);

  useEffect(() => {
    if (!visible) {
      removeVisibleModal(modalId.current);
      return;
    }

    addVisibleModal(modalId.current);

    return () => {
      removeVisibleModal(modalId.current);
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    setLatchedChildren(children);
  }, [children, visible]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, (event) => {
      keyboardHeightRef.current = event.endCoordinates.height;
      setIsKeyboardVisible(true);
    });
    const hideSubscription = Keyboard.addListener(hideEvent, () => {
      keyboardHeightRef.current = 0;
      setIsKeyboardVisible(false);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const scrollToField = useCallback((field: TextInput | null) => {
    focusedFieldRef.current = field;

    if (!field || !scrollRef.current) {
      return;
    }

    requestAnimationFrame(() => {
      field.measureInWindow((_fieldX, fieldY, _fieldWidth, fieldHeight) => {
        const scrollNode = findNodeHandle(scrollRef.current);

        if (!scrollNode) {
          return;
        }

        UIManager.measureInWindow(scrollNode, (_scrollX: number, scrollY: number, _scrollWidth: number, scrollHeight: number) => {
          const topPadding = 24;
          const bottomPadding = 32;
          const visibleTop = scrollY + topPadding;
          const visibleBottom = scrollY + scrollHeight - keyboardHeightRef.current - bottomPadding;

          if (fieldY + fieldHeight > visibleBottom) {
            const nextOffset = scrollOffsetYRef.current + (fieldY + fieldHeight - visibleBottom);

            scrollRef.current?.scrollTo({ animated: true, y: Math.max(nextOffset, 0) });
            return;
          }

          if (fieldY < visibleTop) {
            const nextOffset = scrollOffsetYRef.current - (visibleTop - fieldY);

            scrollRef.current?.scrollTo({ animated: true, y: Math.max(nextOffset, 0) });
          }
        });
      });
    });
  }, []);

  useEffect(() => {
    if (!visible || !isKeyboardVisible || !focusedFieldRef.current) {
      return;
    }

    scrollToField(focusedFieldRef.current);
  }, [isKeyboardVisible, scrollToField, visible]);

  const isTopModal = visible && topModalId === modalId.current;
  const content = visible ? children : latchedChildren;

  return (
    <Modal
      animationType="fade"
      onRequestClose={() => {
        if (isTopModal) {
          onClose();
        }
      }}
      transparent
      visible={visible}
    >
      <ModalScrollContext.Provider value={{ scrollToField }}>
        <ToastHost enabled={visible} hostId={toastHostId.current}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalRoot}
          >
            <View style={[styles.modalBackdrop, !isTopModal && styles.modalBackdropInactive]} />
            <Pressable
              disabled={!isTopModal}
              onPress={onClose}
              style={[styles.modalFrame, styles.modalFrameCentered]}
            >
              <ScrollView
                automaticallyAdjustKeyboardInsets
                contentContainerStyle={[
                  styles.modalContent,
                  centerContent && !isKeyboardVisible && styles.modalContentCentered,
                ]}
                keyboardShouldPersistTaps="handled"
                onScroll={(event) => {
                  scrollOffsetYRef.current = event.nativeEvent.contentOffset.y;
                }}
                ref={scrollRef}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
              >
                <Pressable onPress={(event) => event.stopPropagation()} style={styles.modalShell}>
                  {!hideCloseButton ? (
                    <View style={styles.modalTopBar}>
                      <Pressable disabled={!isTopModal} onPress={onClose} style={styles.modalClose}>
                        <Ionicons color={theme.textPrimary} name="close" size={22} />
                      </Pressable>
                    </View>
                  ) : null}
                  <View style={styles.modalPanel}>{content}</View>
                </Pressable>
              </ScrollView>
            </Pressable>
            <ToastViewport />
          </KeyboardAvoidingView>
        </ToastHost>
      </ModalScrollContext.Provider>
    </Modal>
  );
}

export function InlineBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'positive' | 'warning';
}) {
  const { styles } = useUiTheme();

  return (
    <View
      style={[
        styles.inlineBadge,
        tone === 'positive' && styles.inlineBadgePositive,
        tone === 'warning' && styles.inlineBadgeWarning,
      ]}
    >
      <Text
        style={[
          styles.inlineBadgeText,
          tone === 'positive' && styles.inlineBadgeTextPositive,
          tone === 'warning' && styles.inlineBadgeTextWarning,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function ColorDot({ color }: { color: string }) {
  const { styles } = useUiTheme();

  return <View style={[styles.colorDot, { backgroundColor: color }]} />;
}

export function Divider() {
  const { styles } = useUiTheme();

  return <View style={styles.divider} />;
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    button: {
      alignItems: 'center',
      backgroundColor: theme.primary,
      borderRadius: 18,
      justifyContent: 'center',
      minHeight: 50,
      paddingHorizontal: 18,
      paddingVertical: 14,
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    buttonLabel: {
      color: theme.background,
      fontSize: 15,
      fontWeight: '800',
    },
    buttonLabelDisabled: {
      color: theme.background,
    },
    card: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 28,
      borderWidth: 1,
      gap: 16,
      padding: 18,
    },
    cardAccent: {
      backgroundColor: theme.surfaceAccent,
      borderColor: theme.primary,
    },
    cardWarning: {
      backgroundColor: theme.warningSurface,
      borderColor: theme.warningBorder,
    },
    chip: {
      alignItems: 'center',
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 999,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    chipActive: {
      backgroundColor: theme.primary,
      borderColor: theme.primary,
    },
    chipLabel: {
      color: theme.textSecondary,
      fontSize: 13,
      fontWeight: '700',
    },
    chipLabelActive: {
      color: theme.background,
    },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    chipWrapSingleLine: {
      flexWrap: 'nowrap',
      paddingRight: 8,
    },
    colorDot: {
      borderRadius: 999,
      height: 12,
      width: 12,
    },
    dangerButton: {
      backgroundColor: theme.danger,
    },
    dateAction: {
      alignSelf: 'flex-start',
      paddingVertical: 2,
    },
    dateActionText: {
      color: theme.primaryStrong,
      fontSize: 13,
      fontWeight: '700',
    },
    dateButton: {
      justifyContent: 'center',
    },
    dateButtonPlaceholder: {
      color: theme.textMuted,
    },
    dateButtonRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
    },
    dateButtonValue: {
      color: theme.textPrimary,
      flex: 1,
      fontSize: 16,
    },
    datePickerWrap: {
      gap: 10,
    },
    divider: {
      backgroundColor: theme.border,
      height: 1,
    },
    emptyBody: {
      color: theme.textMuted,
      fontSize: 15,
      lineHeight: 22,
      textAlign: 'center',
    },
    emptyState: {
      alignItems: 'center',
      gap: 10,
      paddingVertical: 8,
    },
    emptyTitle: {
      color: theme.textPrimary,
      fontSize: 20,
      fontWeight: '800',
      textAlign: 'center',
    },
    errorText: {
      color: theme.danger,
      fontSize: 13,
      fontWeight: '700',
    },
    fieldGroup: {
      gap: 8,
    },
    fieldLabel: {
      color: theme.textSecondary,
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    helperText: {
      color: theme.textMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    inlineBadge: {
      alignSelf: 'flex-start',
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    inlineBadgePositive: {
      backgroundColor: theme.positiveSurface,
      borderColor: theme.positiveBorder,
    },
    inlineBadgeText: {
      color: theme.textSecondary,
      fontSize: 12,
      fontWeight: '700',
    },
    inlineBadgeTextPositive: {
      color: theme.positiveText,
    },
    inlineBadgeTextWarning: {
      color: theme.warningText,
    },
    inlineBadgeWarning: {
      backgroundColor: theme.warningSurface,
      borderColor: theme.warningBorder,
    },
    input: {
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 18,
      borderWidth: 1,
      color: theme.textPrimary,
      fontSize: 16,
      minHeight: 52,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    inputError: {
      borderColor: theme.danger,
    },
    inputMultiline: {
      minHeight: 100,
      textAlignVertical: 'top',
    },
    modalBackdrop: {
      backgroundColor: 'rgba(7, 3, 13, 0.72)',
      bottom: 0,
      left: 0,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    modalBackdropInactive: {
      backgroundColor: 'transparent',
    },
    modalClose: {
      alignItems: 'center',
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 999,
      borderWidth: 1,
      height: 34,
      justifyContent: 'center',
      width: 34,
    },
    modalContent: {
      flexGrow: 1,
      paddingBottom: 24,
      paddingTop: 24,
    },
    modalContentCentered: {
      justifyContent: 'center',
    },
    modalFrame: {
      flex: 1,
      paddingHorizontal: 16,
      width: '100%',
    },
    modalFrameCentered: {
      overflow: 'visible',
    },
    modalPanel: {
      position: 'relative',
      width: '100%',
    },
    modalRoot: {
      flex: 1,
    },
    modalShell: {
      alignSelf: 'center',
      maxWidth: 720,
      overflow: 'visible',
      width: '100%',
    },
    modalTopBar: {
      alignItems: 'flex-end',
      marginBottom: 10,
      paddingRight: 6,
    },
    pill: {
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderRadius: 20,
      borderWidth: 1,
      gap: 4,
      minWidth: 110,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    pillLabel: {
      color: theme.textMuted,
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    pillValue: {
      color: theme.textPrimary,
      fontSize: 15,
      fontWeight: '800',
    },
    screenContent: {
      gap: 16,
      paddingBottom: 120,
      paddingHorizontal: 16,
      paddingTop: 16,
    },
    scroll: {
      backgroundColor: theme.background,
      flex: 1,
    },
    secondaryButton: {
      backgroundColor: theme.surfaceAlt,
      borderColor: theme.border,
      borderWidth: 1,
    },
    secondaryButtonLabel: {
      color: theme.textPrimary,
    },
    sectionDescription: {
      color: theme.textMuted,
      fontSize: 14,
      lineHeight: 20,
    },
    sectionTitle: {
      color: theme.textPrimary,
      fontSize: 22,
      fontWeight: '800',
    },
    sectionTitleCopy: {
      flex: 1,
      gap: 6,
    },
    sectionTitleRow: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
    },
    toggleCopy: {
      flex: 1,
      gap: 4,
    },
    toggleDescription: {
      color: theme.textMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    toggleRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 16,
    },
    toggleRowDisabled: {
      opacity: 0.55,
    },
    toggleTitle: {
      color: theme.textPrimary,
      fontSize: 15,
      fontWeight: '700',
    },
    webDateInputWrap: {
      position: 'relative',
    },
  });
}
