/** تقویم نرخ: مبلغ مقرر تازه از یک ماه به بعد؛ ماه‌های قبل از آن تغییر نمی‌کنند. */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountField, AppButton, Card, Money, SectionTitle } from '@/shared/components/ui';
import { compareYearMonth, ERA_START, rateOf } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { formatRial, normalizeDigits, parseAmount, toFaDigits } from '@/shared/utils/format';
import { isoToJalali, JALALI_MONTHS, todayISO } from '@/shared/utils/jalali';
import { Spacing } from '@/theme/theme';

export function RateCalendarCard() {
  const { data, updateSettings } = useApp();
  const now = isoToJalali(todayISO());
  const [year, setYear] = useState(now.jy);
  const [month, setMonth] = useState(now.jm);
  const [text, setText] = useState('');
  const changes = data.settings.monthlyRateChanges ?? [];
  const label = (y: number, m: number) => `${JALALI_MONTHS[m - 1]} ${toFaDigits(y)}`;

  const save = () => {
    const rate = parseAmount(normalizeDigits(text));
    if (rate === null || rate < 0) return alertDialog('مبلغ نامعتبر', 'مبلغ مقرر هر سهم را به ریال وارد کنید.');
    if (compareYearMonth(year, month, ERA_START.year, ERA_START.month) <= 0) {
      return alertDialog('ماه نامعتبر', `نرخ ${label(ERA_START.year, ERA_START.month)} همان «نرخ آغازین» در کارت مقادیر مالی است؛ ماه بعد از آن را انتخاب کنید.`);
    }
    const past = compareYearMonth(year, month, now.jy, now.jm) < 0;
    confirmDialog(
      'ثبت نرخ تازه',
      `از ${label(year, month)} به بعد، مبلغ مقرر هر سهم ${formatRial(rate)} شود؟ ماه‌های قبل از آن تغییر نمی‌کنند.${past ? '\n\nاین ماه گذشته است؛ مقرر و کسری از همان ماه تا امروز دوباره حساب می‌شود.' : ''}`,
      () => {
        updateSettings({
          monthlyRateChanges: [...changes.filter((c) => c.year !== year || c.month !== month), { year, month, rate }].sort((a, b) =>
            compareYearMonth(a.year, a.month, b.year, b.month),
          ),
        });
        setText('');
      },
      { confirmLabel: 'ثبت نرخ', destructive: false },
    );
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>📆 تقویم مبلغ مقرر هر سهم</SectionTitle>
      <View style={styles.row}>
        <ThemedText type="small">{label(ERA_START.year, ERA_START.month)} (نرخ آغازین)</ThemedText>
        <Money value={data.settings.monthlyRatePerShare} />
      </View>
      {changes.map((c) => (
        <View key={`${c.year}-${c.month}`} style={styles.row}>
          <ThemedText type="small">از {label(c.year, c.month)}</ThemedText>
          <Money value={c.rate} />
          <AppButton
            label="✕ حذف"
            variant="ghost"
            onPress={() =>
              confirmDialog(
                'حذف تغییر نرخ',
                `تغییر نرخ ${label(c.year, c.month)} حذف شود؟ نرخ قبلی ادامه پیدا می‌کند.`,
                () => updateSettings({ monthlyRateChanges: changes.filter((x) => x.year !== c.year || x.month !== c.month) }),
                { confirmLabel: 'حذف' },
              )
            }
          />
        </View>
      ))}
      <ThemedText type="small" themeColor="textSecondary">
        نرخ {label(year, month)} اکنون {formatRial(rateOf(data.settings, year, month))} برای هر سهم است.
      </ThemedText>
      <MonthYearPicker
        year={year}
        month={month}
        onChange={(y, m) => {
          setYear(y);
          setMonth(m);
        }}
      />
      <AmountField label="مبلغ تازهٔ هر سهم از این ماه (ریال)" value={text} onChangeText={setText} keyboardType="number-pad" />
      <AppButton label="ثبت نرخ از این ماه به بعد" onPress={save} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' },
});
