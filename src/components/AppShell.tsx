import type { PropsWithChildren } from 'react';
import { useMemo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '../context/AppThemeContext';
import { useHeaderAction } from '../context/HeaderActionContext';
import type { AppTheme } from '../theme';

const NAV_ITEMS = [
  { href: '/overview', label: 'Overview' },
  { href: '/expenses', label: 'Expenses' },
  { href: '/income', label: 'Income' },
  { href: '/settings', label: 'Settings' },
];

function getTitle(pathname: string) {
  if (pathname.includes('/income')) {
    return {
      eyebrow: 'Money In',
      title: 'Income',
    };
  }

  if (pathname.includes('/expenses')) {
    return {
      eyebrow: 'Money Out',
      title: 'Expenses',
    };
  }

  if (pathname.includes('/settings')) {
    return {
      eyebrow: 'App control',
      title: 'Settings',
    };
  }

  return {
    eyebrow: 'Burnaby Budget',
    title: 'Overview',
  };
}

export function AppShell({ children, pathname }: PropsWithChildren<{ pathname: string }>) {
  const { theme } = useAppTheme();
  const { action } = useHeaderAction();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const title = getTitle(pathname);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>{title.eyebrow}</Text>
            <Text style={styles.title}>{title.title}</Text>
          </View>
          {action ? (
            <Pressable onPress={action.onPress} style={styles.headerAction}>
              <View style={styles.headerActionIcon}>
                <Ionicons color={theme.background} name="add" size={16} />
              </View>
              <Text style={styles.headerActionLabel}>{action.label}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.content}>{children}</View>
      <View style={styles.navigation}>
        {NAV_ITEMS.map((item) => {
          const isActive = pathname.endsWith(item.href);

          return (
            <Pressable
              key={item.href}
              onPress={() => {
                router.replace(item.href);
              }}
              style={[styles.navItem, isActive && styles.navItemActive]}
            >
              <Text style={[styles.navLabel, isActive && styles.navLabelActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    content: {
      flex: 1,
    },
    eyebrow: {
      color: theme.textMuted,
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: 1,
      textTransform: 'uppercase',
    },
    headerAction: {
      alignItems: 'center',
      backgroundColor: theme.primary,
      borderRadius: 999,
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    headerActionIcon: {
      alignItems: 'center',
      backgroundColor: 'rgba(255,255,255,0.18)',
      borderRadius: 999,
      height: 20,
      justifyContent: 'center',
      width: 20,
    },
    headerActionLabel: {
      color: theme.background,
      fontSize: 13,
      fontWeight: '800',
    },
    headerCopy: {
      flex: 1,
      gap: 6,
    },
    headerRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
    },
    header: {
      backgroundColor: theme.background,
      borderBottomColor: theme.border,
      borderBottomWidth: 1,
      paddingBottom: 18,
      paddingHorizontal: 20,
      paddingTop: 8,
    },
    navItem: {
      alignItems: 'center',
      borderColor: 'transparent',
      borderRadius: 18,
      borderWidth: 1,
      flex: 1,
      paddingVertical: 12,
    },
    navItemActive: {
      backgroundColor: theme.primary,
      borderColor: theme.primary,
    },
    navLabel: {
      color: theme.textMuted,
      fontSize: 14,
      fontWeight: '700',
    },
    navLabelActive: {
      color: theme.background,
    },
    navigation: {
      backgroundColor: theme.surface,
      borderTopColor: theme.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 8,
      paddingBottom: 10,
      paddingHorizontal: 12,
      paddingTop: 12,
    },
    safeArea: {
      backgroundColor: theme.background,
      flex: 1,
    },
    title: {
      color: theme.textPrimary,
      fontSize: 30,
      fontWeight: '800',
    },
  });
}
