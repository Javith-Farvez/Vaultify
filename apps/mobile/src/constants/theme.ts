export interface ThemePalette {
  mode: 'dark' | 'light';
  background: string;
  backgroundElevated: string;
  surface: string;
  surfaceAlt: string;
  cardBorder: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  primary: string;
  primaryDark: string;
  primarySoft: string;
  accentViolet: string;
  accentVioletSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  successSoft: string;
  inputBg: string;
  inputBorder: string;
  tabBarBg: string;
  onPrimary: string;
}

export const DARK_PALETTE: ThemePalette = {
  mode: 'dark',
  background: '#101713',
  backgroundElevated: '#131D17',
  surface: '#17221B',
  surfaceAlt: '#1D2B23',
  cardBorder: '#26382E',
  text: '#F3F7F4',
  textMuted: '#A7B8AE',
  textSubtle: '#73887C',
  primary: '#43D17D',
  primaryDark: '#279B58',
  primarySoft: 'rgba(67, 209, 125, 0.14)',
  accentViolet: '#A78BFA',
  accentVioletSoft: 'rgba(167, 139, 250, 0.14)',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.15)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.15)',
  success: '#43D17D',
  successSoft: 'rgba(67, 209, 125, 0.15)',
  inputBg: '#0E1511',
  inputBorder: '#2A3F33',
  tabBarBg: '#121B16',
  onPrimary: '#08150E',
};

export const LIGHT_PALETTE: ThemePalette = {
  mode: 'light',
  background: '#F4F8F5',
  backgroundElevated: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceAlt: '#EBF2ED',
  cardBorder: '#D2E0D7',
  text: '#101713',
  textMuted: '#42594C',
  textSubtle: '#6D8276',
  primary: '#199A53',
  primaryDark: '#127640',
  primarySoft: 'rgba(25, 154, 83, 0.12)',
  accentViolet: '#7C3AED',
  accentVioletSoft: 'rgba(124, 58, 237, 0.12)',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  success: '#199A53',
  successSoft: 'rgba(25, 154, 83, 0.12)',
  inputBg: '#F8FBF9',
  inputBorder: '#C5D6CC',
  tabBarBg: '#FFFFFF',
  onPrimary: '#FFFFFF',
};

export function getPalette(mode: 'dark' | 'light'): ThemePalette {
  return mode === 'light' ? LIGHT_PALETTE : DARK_PALETTE;
}

