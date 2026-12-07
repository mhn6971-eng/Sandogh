/** نمودار میله‌ای ساده (افقی، راست‌به‌چپ) — بدون کتابخانه، سازگار با وب/موبایل */

import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import type { BarDatum } from '@/shared/domain/charts';
import { formatNumber } from '@/shared/utils/format';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export function BarChart({
  data,
  unit = 'ریال',
  maxRows = 8,
}: {
  data: BarDatum[];
  unit?: string;
  maxRows?: number;
}) {
  const theme = useTheme();
  const rows = data.slice(0, maxRows);
  const max = Math.max(1, ...rows.map((d) => d.value));
  return (
    <View style={{ gap: Spacing.one }}>
      {rows.map((d) => (
        <View key={d.label} style={styles.row}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.label} numberOfLines={1}>
            {d.label}
          </ThemedText>
          <View style={styles.track}>
            <View
              style={[
                styles.bar,
                {
                  width: `${Math.max(2, Math.round((d.value / max) * 100))}%`,
                  backgroundColor: theme.primary,
                },
              ]}
            />
          </View>
          <ThemedText type="small" style={styles.value}>
            {formatNumber(d.value)} {unit}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.one,
  },
  label: { width: '22%', textAlign: 'right' },
  track: {
    flex: 1,
    height: 12,
    backgroundColor: 'rgba(127,127,127,0.15)',
    borderRadius: Radius.two,
    overflow: 'hidden',
  },
  bar: { height: '100%', borderRadius: Radius.two },
  value: { width: '26%', textAlign: 'left' },
});
