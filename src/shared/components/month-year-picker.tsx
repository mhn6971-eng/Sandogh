/**
 * انتخاب ماه و سال شمسی — از آذر ۱۴۰۵ به بعد (دورهٔ واریز ماهانه).
 */

import { Pressable, StyleSheet, View } from 'react-native';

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

  return (
    <View style={{ gap: Spacing.two }}>
      {/* انتخاب سال */}
      <View style={styles.yearRow}>
        <Pressable
          accessibilityRole="button"
          disabled={year <= ERA_START.year}
          onPress={() => onChange(year - 1, month)}
          style={[styles.yearButton, { borderColor: theme.border, opacity: year <= ERA_START.year ? 0.4 : 1 }]}>
          <ThemedText type="smallBold" style={{ color: theme.primary }}>
            ‹ سال قبل
          </ThemedText>
        </Pressable>
        <ThemedText type="default" style={{ fontWeight: '700' }}>
          {toFaDigits(year)}
        </ThemedText>
        <Pressable
          accessibilityRole="button"
          disabled={year >= MAX_YEAR}
          onPress={() => onChange(year + 1, month)}
          style={[styles.yearButton, { borderColor: theme.border, opacity: year >= MAX_YEAR ? 0.4 : 1 }]}>
          <ThemedText type="smallBold" style={{ color: theme.primary }}>
            سال بعد ›
          </ThemedText>
        </Pressable>
      </View>

      {/* انتخاب ماه */}
      <View style={styles.monthsWrap}>
        {JALALI_MONTHS.map((name, i) => {
          const m = i + 1;
          const enabled = isMonthEnabled(m);
          const active = m === month;
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              disabled={!enabled}
              onPress={() => onChange(year, m)}
              style={[
                styles.monthPill,
                {
                  backgroundColor: active ? theme.primary : theme.backgroundElement,
                  borderColor: active ? theme.primary : theme.border,
                  opacity: enabled ? 1 : 0.35,
                },
              ]}>
              <ThemedText type="smallBold" style={{ color: active ? theme.onPrimary : theme.textSecondary }}>
                {name}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  yearRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  yearButton: {
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
  },
  monthsWrap: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: Spacing.one + 2,
  },
  monthPill: {
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two + 4,
    paddingVertical: Spacing.one + 2,
  },
});
