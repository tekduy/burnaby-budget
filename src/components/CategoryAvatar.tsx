import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../context/AppThemeContext';
import type { AppTheme } from '../theme';

export function CategoryAvatar({
  color,
  label,
  size = 42,
}: {
  color: string;
  label: string;
  size?: number;
}) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const initial = label.trim().charAt(0).toUpperCase() || '•';

  return (
    <View
      style={[
        styles.avatar,
        {
          backgroundColor: color,
          borderRadius: size / 2,
          height: size,
          width: size,
        },
      ]}
    >
      <Text style={styles.label}>{initial}</Text>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    avatar: {
      alignItems: 'center',
      borderColor: 'rgba(0, 0, 0, 0.24)',
      borderWidth: 1,
      justifyContent: 'center',
    },
    label: {
      color: theme.background,
      fontSize: 16,
      fontWeight: '800',
    },
  });
}
