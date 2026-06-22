import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useToast } from '../context/ToastContext';
import { formatAmountInput, parseAmountInput } from '../domain/money';
import { Button, SectionCard, SectionTitle, TextField } from './ui';

export function SavingsEditorCard({
  amountCents,
  isSaving,
  onCancel,
  onSubmit,
}: {
  amountCents: number;
  isSaving?: boolean;
  onCancel?: () => void;
  onSubmit: (amountCents: number) => Promise<void> | void;
}) {
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(), []);
  const [amount, setAmount] = useState(formatAmountInput(amountCents));

  useEffect(() => {
    setAmount(formatAmountInput(amountCents));
  }, [amountCents]);

  const submit = async () => {
    const nextAmountCents = parseAmountInput(amount);

    if (nextAmountCents === null || nextAmountCents < 0) {
      showToast({ message: 'Enter a savings amount of 0 or more.', tone: 'error' });
      return;
    }

    await onSubmit(nextAmountCents);
  };

  return (
    <SectionCard>
      <SectionTitle
        description="Savings is a standing balance. It is not tied to a date or recurrence."
        title="Edit savings"
      />
      <TextField
        keyboardType="decimal-pad"
        label="Savings amount"
        onChangeText={setAmount}
        placeholder="0.00"
        value={amount}
      />
      <View style={styles.actions}>
        <View style={styles.actionRow}>
          {onCancel ? (
            <View style={styles.actionCell}>
              <Button disabled={isSaving} label="Cancel" onPress={onCancel} tone="secondary" />
            </View>
          ) : null}
          <View style={styles.actionCell}>
            <Button disabled={isSaving} label="Save savings" onPress={() => void submit()} />
          </View>
        </View>
      </View>
    </SectionCard>
  );
}

function createStyles() {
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
  });
}
