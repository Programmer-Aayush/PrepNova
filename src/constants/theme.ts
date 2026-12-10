export type ThemeMode = 'light' | 'dark' | 'system';

export interface ThemeColors {
  orange: string;
  orangeDark: string;
  background: string;
  surfaceSecondary: string;
  card: string;
  charcoal: string;
  text: string;
  textSecondary: string;
  lightOrange: string;
  lightOrangeSoft: string;
  lightOrangeText: string;
  border: string;
  borderWarm: string;
  inputBg: string;
  tabBarBg: string;
  todayCardBg: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  modalOverlay: string;
}

export const LightColors: ThemeColors = {
  orange: '#F97316',
  orangeDark: '#EA580C',
  background: '#FFF8F0',
  surfaceSecondary: '#FFEDD5',
  card: '#FFFFFF',
  charcoal: '#1C1C1E',
  text: '#1C1C1E',
  textSecondary: '#6B7280',
  lightOrange: '#FED7AA',
  lightOrangeSoft: '#FFEDD5',
  lightOrangeText: '#1C1C1E',
  border: '#E5E7EB',
  borderWarm: '#F3E8DC',
  inputBg: '#FFF8F0',
  tabBarBg: '#FFFFFF',
  todayCardBg: '#FFFDF9',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  modalOverlay: 'rgba(28, 28, 30, 0.45)',
};

export const DarkColors: ThemeColors = {
  orange: '#F97316',
  orangeDark: '#EA580C',
  background: '#121212',
  surfaceSecondary: '#1C1C1E',
  card: '#252525',
  charcoal: '#F9FAFB',
  text: '#F9FAFB',
  textSecondary: '#A1A1AA',
  lightOrange: '#FED7AA',
  lightOrangeSoft: '#3A2616',
  lightOrangeText: '#1C1C1E',
  border: '#3F3F46',
  borderWarm: '#3F3F46',
  inputBg: '#1C1C1E',
  tabBarBg: '#1C1C1E',
  todayCardBg: '#2A221B',
  danger: '#F87171',
  dangerSoft: '#3B1D1D',
  success: '#4ADE80',
  successSoft: '#163321',
  modalOverlay: 'rgba(0, 0, 0, 0.72)',
};

// Kept for convenience where static defaults are referenced outside hooks.
export const Palette = LightColors;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const CardShadow = {
  shadowColor: '#000000',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.08,
  shadowRadius: 8,
  elevation: 2,
} as const;
