/**
 * صفحهٔ «هزینه‌ها» — شیت «۰۸-ثبت هزینه‌ها» اکسل.
 * فقط هزینه‌های جدیدِ خارج از ماندهٔ اعلامی حساب؛ وامِ پرداختی هزینه نیست.
 */

import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { JalaliDatePicker } from '@/shared/components/jalali-date-picker';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, SectionTitle, TextField } from '@/shared/components/ui';
import { ExportHeader, PdfButton, useExportRef } from '@/shared/components/pdf-button';
import { SyncButton } from '@/shared/components/sync-button';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { fundBalanceReport } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { confirmDialog } from '@/shared/utils/dialog';
import { formatRial, normalizeDigits, parseAmount } from '@/shared/utils/format';
import { formatJalaliShort, type ISODate } from '@/shared/utils/jalali';

export default function ExpensesScreen() {
  const { data, addExpense, deleteExpense } = useApp();
  const theme = useTheme();
  const exportRef = useExportRef();

  const [formOpen, setFormOpen] = useState(false);
  const [date, setDate] = useState<ISODate | null>(null);
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [category, setCategory] = useState('');
  const [tracking, setTracking] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const balance = useMemo(() => fundBalanceReport(data, 1405, 9), [data]);
  const total = data.expenses.reduce((s, e) => s + e.amount, 0);

  const handleSave = () => {
    const amount = parseAmount(normalizeDigits(amountText));
    if (!title.trim()) return setError('شرح هزینه لازم است.');
    if (!amount || amount <= 0) return setError('مبلغ هزینه را درست وارد کنید.');
    addExpense({
      date,
      title: title.trim(),
      amount,
      category: category.trim(),
      trackingNumber: tracking.trim() || null,
      notes: notes.trim(),
    });
    setFormOpen(false);
    setDate(null);
    setTitle('');
    setAmountText('');
    setCategory('');
    setTracking('');
    setNotes('');
    setError(null);
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader
          title="هزینه‌ها"
          subtitle="هزینه‌های جدیدِ خارج از ماندهٔ اعلامی حساب"
        >
          <View style={styles.headerButtons}>
            <SyncButton />
            <PdfButton captureRef={exportRef} filename="sandogh-expenses.pdf" />
          </View>
        </ScreenHeader>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>خلاصه</SectionTitle>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">جمع هزینه‌ها</ThemedText>
            <ThemedText type="smallBold">{formatRial(total)}</ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">ماندهٔ اعلامی حساب</ThemedText>
            <ThemedText type="smallBold">{formatRial(balance.announcedBalance)}</ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">موجودی پس از هزینه‌ها (حساب + اصل طلب − هزینه)</ThemedText>
            <ThemedText type="smallBold" style={{ color: theme.primary }}>{formatRial(balance.balancePlusReceivables)}</ThemedText>
          </View>
        </Card>

        <AppButton label={formOpen ? 'بستن فرم' : '＋ ثبت هزینه'} onPress={() => setFormOpen((v) => !v)} />

        {formOpen ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>ثبت هزینهٔ جدید</SectionTitle>
            <ThemedText type="small" themeColor="textSecondary">
              هزینه‌ای که قبلاً از موجودی اعلامی کسر شده ثبت نکنید؛ وامِ پرداختی هزینه نیست.
            </ThemedText>
            <JalaliDatePicker label="تاریخ هزینه (شمسی)" value={date} onChange={setDate} />
            <TextField label="شرح هزینه" value={title} onChangeText={setTitle} />
            <TextField label="مبلغ (ریال)" value={amountText} onChangeText={setAmountText} keyboardType="number-pad" />
            <TextField label="دسته" value={category} onChangeText={setCategory} />
            <TextField label="شماره پیگیری/فیش" value={tracking} onChangeText={setTracking} />
            <TextField label="یادداشت" value={notes} onChangeText={setNotes} />
            {error ? (
              <ThemedText type="small" style={{ color: theme.danger }}>
                {error}
              </ThemedText>
            ) : null}
            <View style={styles.formActions}>
              <AppButton label="ثبت هزینه" onPress={handleSave} style={{ flex: 1 }} />
              <AppButton label="انصراف" variant="ghost" onPress={() => setFormOpen(false)} style={{ flex: 1 }} />
            </View>
          </Card>
        ) : null}

        {data.expenses.length === 0 ? (
          <EmptyState title="هزینه‌ای ثبت نشده" message="طبق شیت ۰۸ اکسل، فعلاً هزینه‌ای ثبت نشده است." />
        ) : (
          <View style={{ gap: Spacing.two }}>
            {data.expenses.map((e) => (
              <Card key={e.id} style={{ gap: Spacing.one }}>
                <View style={styles.infoRow}>
                  <ThemedText type="smallBold" style={{ flex: 1 }}>{e.title}</ThemedText>
                  <ThemedText type="smallBold" style={{ color: theme.danger }}>{formatRial(e.amount)}</ThemedText>
                </View>
                <View style={styles.infoRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {e.date ? formatJalaliShort(e.date) : '—'} {e.category ? `· ${e.category}` : ''}
                  </ThemedText>
                  <AppButton
                    label="حذف"
                    variant="ghost"
                    onPress={() => confirmDialog('حذف هزینه', `${e.title} حذف شود؟`, () => deleteExpense(e.id), { confirmLabel: 'حذف' })}
                  />
                </View>
              </Card>
            ))}
          </View>
        )}

        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader title="ثبت هزینه‌ها" subtitle={`جمع هزینه‌ها: ${formatRial(total)}`} />
          {data.expenses.map((e) => (
            <View key={`x${e.id}`} style={styles.exportRow}>
              <ThemedText type="small" style={{ width: '18%' }}>{e.date ? formatJalaliShort(e.date) : '—'}</ThemedText>
              <ThemedText type="small" style={{ width: '32%' }}>{e.title}</ThemedText>
              <ThemedText type="small" style={{ width: '25%' }}>{formatRial(e.amount)}</ThemedText>
              <ThemedText type="small" style={{ width: '25%' }}>{e.category || '—'}</ThemedText>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row-reverse', alignItems: 'flex-start', flexWrap: 'wrap', gap: Spacing.two },
  headerButtons: { flexDirection: 'row-reverse', gap: Spacing.two, flexWrap: 'wrap' },
  infoRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  formActions: { flexDirection: 'row-reverse', gap: Spacing.two },
  exportArea: {
    position: 'absolute',
    top: 0,
    left: -10000,
    width: 800,
    backgroundColor: '#ffffff',
    padding: Spacing.four,
    gap: Spacing.two,
  },
  exportRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    paddingVertical: 6,
    width: '100%',
  },
});
