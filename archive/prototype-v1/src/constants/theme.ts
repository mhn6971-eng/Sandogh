/**
 * رنگ‌ها و فاصله‌گذاری اپ «صندوق».
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#111827',
    background: '#F6F7F9',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#E6F4F1',
    textSecondary: '#6B7280',
    primary: '#0F766E',
    onPrimary: '#FFFFFF',
    success: '#16A34A',
    warning: '#D97706',
    danger: '#DC2626',
    border: '#E5E7EB',
  },
  dark: {
    text: '#F9FAFB',
    background: '#0B1220',
    backgroundElement: '#151C2C',
    backgroundSelected: '#1D2A3F',
    textSecondary: '#9CA3AF',
    primary: '#2DD4BF',
    onPrimary: '#042F2E',
    success: '#4ADE80',
    warning: '#FBBF24',
    danger: '#F87171',
    border: '#243044',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  two: 8,
  three: 12,
  four: 16,
  full: 999,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 64;
export const MaxContentWidth = 800;
