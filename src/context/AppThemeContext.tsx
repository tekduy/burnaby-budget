import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { useColorScheme } from 'react-native';

import * as repository from '../data/repository';
import {
  DEFAULT_THEME_NAME,
  DEFAULT_THEME_PREFERENCE,
  getDeviceThemeMode,
  getTheme,
  resolveThemeMode,
  type AppTheme,
  type ThemeMode,
  type ThemeName,
  type ThemePreference,
} from '../theme';

type AppThemeContextValue = {
  deviceMode: ThemeMode;
  resolvedMode: ThemeMode;
  selectedTheme: ThemeName;
  setSelectedTheme: (themeName: ThemeName) => Promise<void>;
  setThemePreference: (themePreference: ThemePreference) => Promise<void>;
  theme: AppTheme;
  themePreference: ThemePreference;
};

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export function AppThemeProvider({ children }: PropsWithChildren) {
  const [selectedTheme, setSelectedThemeState] = useState<ThemeName>(DEFAULT_THEME_NAME);
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(DEFAULT_THEME_PREFERENCE);
  const colorScheme = useColorScheme();
  const deviceMode = getDeviceThemeMode(colorScheme);
  const resolvedMode = resolveThemeMode(themePreference, deviceMode);

  useEffect(() => {
    let isActive = true;

    void Promise.all([repository.getSelectedTheme(), repository.getThemePreference()]).then(
      ([themeName, nextThemePreference]) => {
        if (!isActive) {
          return;
        }

        startTransition(() => {
          setSelectedThemeState(themeName);
          setThemePreferenceState(nextThemePreference);
        });
      }
    );

    return () => {
      isActive = false;
    };
  }, []);

  const setSelectedTheme = useCallback(async (themeName: ThemeName) => {
    startTransition(() => {
      setSelectedThemeState(themeName);
    });

    await repository.saveSelectedTheme(themeName);
  }, []);

  const setThemePreference = useCallback(async (nextThemePreference: ThemePreference) => {
    startTransition(() => {
      setThemePreferenceState(nextThemePreference);
    });

    await repository.saveThemePreference(nextThemePreference);
  }, []);

  const value = useMemo<AppThemeContextValue>(
    () => ({
      deviceMode,
      resolvedMode,
      selectedTheme,
      setSelectedTheme,
      setThemePreference,
      theme: getTheme(selectedTheme, resolvedMode),
      themePreference,
    }),
    [deviceMode, resolvedMode, selectedTheme, setSelectedTheme, setThemePreference, themePreference]
  );

  return <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>;
}

export function useAppTheme() {
  const context = useContext(AppThemeContext);

  if (!context) {
    throw new Error('useAppTheme must be used inside AppThemeProvider.');
  }

  return context;
}
