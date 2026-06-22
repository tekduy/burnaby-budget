export type ThemeName = 'donald' | 'courtney';
export type ThemeMode = 'light' | 'dark';
export type ThemePreference = 'system' | ThemeMode;

export type AppTheme = {
  background: string;
  border: string;
  danger: string;
  isDark: boolean;
  positive: string;
  positiveBorder: string;
  positiveSurface: string;
  positiveText: string;
  primary: string;
  primaryStrong: string;
  surface: string;
  surfaceAccent: string;
  surfaceAlt: string;
  textMuted: string;
  textPrimary: string;
  textSecondary: string;
  warning: string;
  warningBorder: string;
  warningSurface: string;
  warningText: string;
};

export const DEFAULT_THEME_NAME: ThemeName = 'donald';
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'system';

export const THEMES: Record<ThemeName, Record<ThemeMode, AppTheme>> = {
  donald: {
    dark: {
      background: '#04060a',
      border: '#393350',
      danger: '#ff7b97',
      isDark: true,
      positive: '#b79aff',
      positiveBorder: '#5c4a87',
      positiveSurface: '#1f1930',
      positiveText: '#efe6ff',
      primary: '#8d7cff',
      primaryStrong: '#b3a1ff',
      surface: '#11141b',
      surfaceAccent: '#1d1830',
      surfaceAlt: '#171c26',
      textMuted: '#8a95ad',
      textPrimary: '#f3f8ff',
      textSecondary: '#d4ddf3',
      warning: '#f2ce5c',
      warningBorder: '#72603a',
      warningSurface: '#312816',
      warningText: '#ffe89a',
    },
    light: {
      background: '#f7f3ff',
      border: '#d8ccef',
      danger: '#d8607a',
      isDark: false,
      positive: '#7b5fd0',
      positiveBorder: '#d8cef8',
      positiveSurface: '#f1edff',
      positiveText: '#4f388e',
      primary: '#8b6ef0',
      primaryStrong: '#6951c7',
      surface: '#ffffff',
      surfaceAccent: '#f0eaff',
      surfaceAlt: '#f4efff',
      textMuted: '#736d8f',
      textPrimary: '#151923',
      textSecondary: '#433a60',
      warning: '#c79b1f',
      warningBorder: '#e5cf8a',
      warningSurface: '#fff4d5',
      warningText: '#765806',
    },
  },
  courtney: {
    dark: {
      background: '#120d16',
      border: '#654b68',
      danger: '#ff79ab',
      isDark: true,
      positive: '#8fe2ff',
      positiveBorder: '#436c86',
      positiveSurface: '#142d39',
      positiveText: '#d1f4ff',
      primary: '#ff96c4',
      primaryStrong: '#89dbff',
      surface: '#221721',
      surfaceAccent: '#382435',
      surfaceAlt: '#2d1d2d',
      textMuted: '#d0adc2',
      textPrimary: '#fff9fb',
      textSecondary: '#f6dce8',
      warning: '#f6d4a1',
      warningBorder: '#83616e',
      warningSurface: '#3a252d',
      warningText: '#ffebc8',
    },
    light: {
      background: '#fffafc',
      border: '#eccfe0',
      danger: '#e26697',
      isDark: false,
      positive: '#51afd0',
      positiveBorder: '#b2e4f4',
      positiveSurface: '#ebf9ff',
      positiveText: '#1a6782',
      primary: '#ff98bf',
      primaryStrong: '#78d8fb',
      surface: '#ffffff',
      surfaceAccent: '#fff1f6',
      surfaceAlt: '#fff6df',
      textMuted: '#99778e',
      textPrimary: '#341f2f',
      textSecondary: '#6d5064',
      warning: '#d6a553',
      warningBorder: '#efd8ad',
      warningSurface: '#fff6e1',
      warningText: '#7f5d27',
    },
  },
};

export const THEME_OPTIONS: Array<{ label: string; value: ThemeName }> = [
  { label: 'Donald', value: 'donald' },
  { label: 'Courtney', value: 'courtney' },
];

export const THEME_MODE_OPTIONS: Array<{ label: string; value: ThemePreference }> = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

export function isThemeName(value: unknown): value is ThemeName {
  return value === 'donald' || value === 'courtney';
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function getTheme(name: ThemeName, mode: ThemeMode) {
  return THEMES[name][mode];
}

export function getDeviceThemeMode(colorScheme: string | null | undefined): ThemeMode {
  return colorScheme === 'light' ? 'light' : 'dark';
}

export function resolveThemeMode(preference: ThemePreference, deviceMode: ThemeMode): ThemeMode {
  return preference === 'system' ? deviceMode : preference;
}
