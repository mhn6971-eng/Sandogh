/**
 * سربرگ واکنش‌گرای صفحه‌ها:
 * - موبایل (عرض < 720): عنوان تمام‌عرض + دکمه‌ها زیر هم → متن هرگز عمودی/فشرده نمی‌شود
 * - دسکتاپ: عنوان و دکمه‌ها در یک ردیف
 */

import { useWindowDimensions, StyleSheet, View, type ViewProps } from 'react-native';
import type { ReactNode } from 'react';

import { AmountText } from '@/shared/components/ui';
import { ThemedText } from '@/shared/components/themed-text';
import { Spacing } from '@/theme/theme';

export function ScreenHeader({
  title,
  subtitle,
  children,
  style,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** دکمه‌های سربرگ (PdfButton، SyncButton و…) */
  children?: ViewProps['children'];
  style?: ViewProps['style'];
}) {
  const { width } = useWindowDimensions();
  const narrow = width < 720;

  return (
    <View style={[styles.header, narrow ? styles.headerNarrow : null, style]}>
      <View style={narrow ? styles.titleNarrow : styles.titleWide}>
        <ThemedText type="subtitle" style={{ fontSize: narrow ? 22 : 32, lineHeight: narrow ? 32 : 42 }}>
          {title}
        </ThemedText>
        {subtitle ? (
          <ThemedText type="small" themeColor="textSecondary">
            {typeof subtitle === 'string' ? <AmountText text={subtitle} /> : subtitle}
          </ThemedText>
        ) : null}
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    // زیر dir=rtl: «row» یعنی از راست به چپ — عنوان راست، دکمه‌ها چپ و هرگز از لبه بیرون نمی‌زنند
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  headerNarrow: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  titleWide: {
    flex: 1,
    gap: 2,
  },
  titleNarrow: {
    width: '100%',
    gap: 2,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: '100%',
    justifyContent: 'flex-start',
    gap: Spacing.two,
  },
});
