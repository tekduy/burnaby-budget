import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../context/AppThemeContext';
import type { AppTheme } from '../theme';

export function LoadingScreen({ label }: { label: string }) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={styles.container}>
      <ActivityIndicator color={theme.primary} size="large" />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    container: {
      alignItems: 'center',
      backgroundColor: theme.background,
      flex: 1,
      gap: 14,
      justifyContent: 'center',
    },
    label: {
      color: theme.textSecondary,
      fontSize: 16,
      fontWeight: '600',
    },
  });
}
