/**
 * انتخاب ماه و سال شمسی — از آذر ۱۴۰۵ به بعد (دورهٔ واریز ماهانه).
 * ماه به‌صورت کشویی (SelectField) انتخاب می‌شود تا صفحه شلوغ نشود.
 */

import { Pressable, StyleSheet, View } from 'react-native';

import { SelectField } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { Radius, Spacing } from '@/theme/theme';
import { ERA_START } from '@/shared/domain/calc';
import { useTheme } from '@/theme/use-theme';
import { toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';

const MAX_YEAR = ERA_START.year + 10;

export function MonthYearPicker({
  year,
  month,
  onChange,
}: {
  year: number;
  month: number;
  onChange: (year: number, month: number) => void;
}) {
  const theme = useTheme();

  const isMonthEnabled = (m: number) => year > ERA_START.year || m >= ERA_START.month;
  const monthOptions = JALALI_MONTHS.map((name, i) => ({ key: String(i + 1), label: name })).filter((o) =>
    isMonthEnabled(Number(o.key)),
  );

  return (
    <View style={styles.row}>
      {/* انتخاب سال */}
      <View style={styles.yearCol}>
        <ThemedText type="small" themeColor="textSecondary">
          سال
        </ThemedText>
        <View style={styles.yearRow}>
          <Pressable
            accessibilityRole="button"
            disabled={year <= ERA_START.year}
            onPress={() => onChange(year - 1, month)}
            style={[styles.yearButton, { borderColor: theme.border, opacity: year <= ERA_START.year ? 0.4 : 1 }]}>
            <ThemedText type="smallBold" style={{ color: theme.primary }}>
              ›
            </ThemedText>
          </Pressable>
          <ThemedText type="smallBold">{toFaDigits(year)}</ThemedText>
          <Pressable
            accessibilityRole="button"
            disabled={year >= MAX_YEAR}
            onPress={() => onChange(year + 1, month)}
            style={[styles.yearButton, { borderColor: theme.border, opacity: year >= MAX_YEAR ? 0.4 : 1 }]}>
            <ThemedText type="smallBold" style={{ color: theme.primary }}>
              ‹
            </ThemedText>
          </Pressable>
        </View>
      </View>

      {/* انتخاب ماه — کشویی */}
      <View style={{ flex: 1 }}>
        <SelectField
          label="ماه"
          value={String(month)}
          options={monthOptions}
          onSelect={(key) => onChange(year, Number(key))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  yearCol: {
    gap: Spacing.one,
    alignItems: 'center',
  },
  yearRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.two,
    paddingHorizontal: Spacing.two,
    minHeight: 46,
  },
  yearButton: {
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.one,
  },
});
