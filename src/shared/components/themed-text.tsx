import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { useApp } from '@/shared/domain/store';
import { Fonts, ThemeColor } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  // در وب، شکستن خط با \n (مثل «ریال\nتومان») باید واقعاً خط جدید شود — نه فاصله
  const webLineBreak = Platform.OS === 'web' ? ({ whiteSpace: 'pre-line' } as unknown as typeof style) : null;

  // «حالت درشت» برای چشم‌های ضعیف — همهٔ اندازه‌های متن ۱.۲۲ برابر می‌شوند
  const { data } = useApp();
  const scale = data.settings.textSize === 'large' ? 1.22 : 1;

  const flat = (StyleSheet.flatten([styles.base, webLineBreak, { color: theme[themeColor ?? 'text'] }, styles[type], style]) ?? {}) as TextStyle;
  const scaled =
    scale === 1
      ? flat
      : {
          ...flat,
          fontSize: flat.fontSize ? flat.fontSize * scale : undefined,
          lineHeight: flat.lineHeight ? flat.lineHeight * scale : undefined,
        };

  return <Text style={scaled} {...rest} />;
}

const styles = StyleSheet.create({
  // متن‌های فارسی همیشه راست‌چین
  base: {
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  small: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 500,
  },
  smallBold: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 700,
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: 500,
  },
  title: {
    fontSize: 48,
    fontWeight: 600,
    lineHeight: 52,
  },
  subtitle: {
    fontSize: 32,
    lineHeight: 44,
    fontWeight: 600,
  },
  link: {
    lineHeight: 30,
    fontSize: 14,
  },
  linkPrimary: {
    lineHeight: 30,
    fontSize: 14,
    color: '#3c87f7',
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
