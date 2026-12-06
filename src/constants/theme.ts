/**
 * رنگ‌ها و مقیاس‌های ظاهری «صندوق شب زنده‌داران» — ساده، روشن و فارسی/راست‌چین.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#1F2937',
    textSecondary: '#6B7280',
    background: '#F4F6F9',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#E8F3F0',
    border: '#E5E7EB',
    primary: '#0F766E',
    onPrimary: '#FFFFFF',
    success: '#15803D',
    warning: '#B45309',
    danger: '#DC2626',
    stripe: '#F8FAFC',
  },
  dark: {
    text: '#F9FAFB',
    textSecondary: '#9CA3AF',
    background: '#0B1220',
    backgroundElement: '#151C2C',
    backgroundSelected: '#1D2A3F',
    border: '#243044',
    primary: '#2DD4BF',
    onPrimary: '#042F2E',
    success: '#4ADE80',
    warning: '#FBBF24',
    danger: '#F87171',
    stripe: '#101828',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', mono: 'ui-monospace' },
  default: { sans: 'normal', mono: 'monospace' },
  web: { sans: 'var(--font-display)', mono: 'var(--font-mono)' },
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

export const MaxContentWidth = 960;
