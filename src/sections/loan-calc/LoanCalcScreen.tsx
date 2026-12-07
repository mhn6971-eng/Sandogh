/**
 * «ماشین‌حساب وام» — پیش‌نمایش سود، قسط ماهانه و جدول سررسیدها بدون ثبت وام.
 * فرمول همان قرارداد صندوق: سود = اصل × درصد ÷ ۱۰۰ و قسط = (اصل + سود) ÷ تعداد اقساط.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountField, Card, Money, TableHead, TextField, ZebraRow } from '@/shared/components/ui';
import { loanCalcPreview } from '@/shared/domain/loan-calc';
import { useApp } from '@/shared/domain/store';
import { formatNumber, formatRial, formatRialOnly, normalizeDigits, parseAmount, parsePositiveInt, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, isoToJalali, jalaliToISO, todayISO } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

function ResultBox({ label, value, highlight }: { label: string; value: ReactNode; highlight?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.resultBox, highlight ? { backgroundColor: 'rgba(15,118,110,0.10)' } : null]}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type={highlight ? 'subtitle' : 'smallBold'} style={{ color: highlight ? theme.primary : theme.text }}>
        {value}
      </ThemedText>
    </View>
  );
}

export default function LoanCalcScreen() {
  const theme = useTheme();
  const { data } = useApp();
  const today = isoToJalali(todayISO());

  const [principalText, setPrincipalText] = useState('');
  const [pctText, setPctText] = useState(String(data.settings.defaultLoanProfitRate));
  const [installmentsText, setInstallmentsText] = useState('12');
  const [startYear, setStartYear] = useState(today.jy);
  const [startMonth, setStartMonth] = useState(today.jm);

  const principal = parseAmount(normalizeDigits(principalText)) ?? 0;
  const pct = parseAmount(normalizeDigits(pctText)) ?? 0;
  const installments = parsePositiveInt(normalizeDigits(installmentsText)) ?? 0;

  const preview = useMemo(
    () =>
      loanCalcPreview({
        principal,
        profitPercent: pct,
        installments,
        disbursedAt: jalaliToISO({ jy: startYear, jm: startMonth, jd: 1 }),
      }),
    [principal, pct, installments, startYear, startMonth],
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="ماشین‌حساب وام" subtitle="محاسبهٔ سود، قسط ماهانه و جدول سررسید — بدون ثبت وام" />

        <Card style={{ gap: Spacing.two }}>
          <TextField
            label="اصل وام (ریال)"
            value={principalText ? toFaDigits(parseAmount(normalizeDigits(principalText)) ?? 0) : ''}
            onChangeText={setPrincipalText}
            keyboardType="number-pad"
            placeholder="مثلاً ۲۰۰٬۰۰۰٬۰۰۰"
          />
          <AmountField
            label="درصد سود قرارداد"
            value={pctText}
            onChangeText={setPctText}
            keyboardType="numeric"
            hint={`سود = اصل × درصد ÷ ۱۰۰ — پیش‌فرض تنظیمات: ${toFaDigits(data.settings.defaultLoanProfitRate)}٪`}
          />
          <TextField
            label="تعداد اقساط (ماه)"
            value={installmentsText}
            onChangeText={setInstallmentsText}
            keyboardType="number-pad"
          />
          <MonthYearPicker
            year={startYear}
            month={startMonth}
            onChange={(y, m) => {
              setStartYear(y);
              setStartMonth(m);
            }}
          />
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <ThemedText type="smallBold">نتیجه — شروع از {JALALI_MONTHS[startMonth - 1]} {toFaDigits(startYear)}</ThemedText>
          <View style={styles.resultGrid}>
            <ResultBox label="سود قرارداد" value=<Money value={preview.profit} /> />
            <ResultBox label="جمع بازپرداخت" value=<Money value={preview.total} /> />
            <ResultBox label="قسط ماهانه" value=<Money value={preview.installment} /> highlight />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {toFaDigits(installments)} قسط × {formatRialOnly(preview.installment)} = {formatRialOnly(preview.total)} · سود ساده (flat) طبق قرارداد
          </ThemedText>
        </Card>

        {preview.rows.length > 0 && (
          <Card style={{ gap: Spacing.one }}>
            <ThemedText type="smallBold">جدول سررسید قسط‌ها</ThemedText>
            <TableHead cells={['قسط', 'سررسید', 'مبلغ']} widths={[1, 3, 2.5]} />
            <ScrollView style={{ maxHeight: 360 }}>
              {preview.rows.map((r, i) => (
                <ZebraRow key={r.n} index={i}>
                  <ThemedText type="small" style={{ flex: 1 }}>
                    {toFaDigits(r.n)}
                  </ThemedText>
                  <ThemedText type="small" style={{ flex: 3 }}>
                    {toFaDigits(r.due.jd)} {JALALI_MONTHS[r.due.jm - 1]} {toFaDigits(r.due.jy)}
                  </ThemedText>
                  <ThemedText type="small" style={{ flex: 2.5 }}>
                    <Money value={r.amount} />
                  </ThemedText>
                </ZebraRow>
              ))}
            </ScrollView>
            <ThemedText type="small" themeColor="textSecondary">
              جمع {formatNumber(preview.rows.length)} سررسید. برای ثبت واقعی وام به صفحهٔ «وام‌ها» بروید.
            </ThemedText>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingBottom: Spacing.six,
  },
  resultGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: Spacing.two },
  resultBox: {
    flexGrow: 1,
    flexBasis: '30%',
    gap: 2,
    backgroundColor: 'rgba(127,127,127,0.06)',
    borderRadius: 10,
    padding: Spacing.two,
  },
});
