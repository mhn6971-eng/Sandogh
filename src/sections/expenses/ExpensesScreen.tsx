/**
 * صفحهٔ «هزینه‌ها» — شیت «۰۸-ثبت هزینه‌ها» اکسل.
 * فقط هزینه‌های جدیدِ خارج از ماندهٔ اعلامی حساب؛ وامِ پرداختی هزینه نیست.
 */

import { useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';

import { JalaliDatePicker } from '@/shared/components/jalali-date-picker';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountField, AppButton, Card, EmptyState, Money, SectionTitle, TextField } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, useExportRef } from '@/shared/components/pdf-button';
import { SyncButton } from '@/shared/components/sync-button';
import { downloadExcel } from '@/shared/utils/excel';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { fundBalanceReport } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { formatNumber, normalizeDigits, parseAmount, toFaDigits } from '@/shared/utils/format';
import { addJalaliMonths, formatJalaliShort, JALALI_MONTHS, type ISODate } from '@/shared/utils/jalali';

/** سقف اندازهٔ عکس فیش (کاراکتر data URL) — مثل فرم واریز */
const MAX_IMAGE_CHARS = 1_500_000;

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
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const balance = useMemo(() => fundBalanceReport(data, 1405, 9), [data]);
  const total = data.expenses.reduce((s, e) => s + e.amount, 0);

  // جستجو در فهرست هزینه‌ها (شرح، دسته، شماره پیگیری)
  const [query, setQuery] = useState('');
  const visibleExpenses = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.expenses;
    return data.expenses.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.trackingNumber ?? '').toLowerCase().includes(q),
    );
  }, [data.expenses, query]);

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
      receiptImage,
    });
    setFormOpen(false);
    setDate(null);
    setTitle('');
    setAmountText('');
    setCategory('');
    setTracking('');
    setNotes('');
    setReceiptImage(null);
    setError(null);
  };

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.5,
        base64: true,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const uri = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
      if (uri.length > MAX_IMAGE_CHARS) {
        alertDialog('حجم عکس زیاد است', 'عکس فیش حجم زیادی دارد؛ لطفاً عکس کوچک‌تری انتخاب کنید.');
        return;
      }
      setReceiptImage(uri);
    } catch {
      alertDialog('خطا', 'انتخاب عکس ممکن نشد.');
    }
  };
  // جدول اقساط وام صندوق — از ماه شروع (دی ۱۴۰۵) به بعد
  const installmentRows = useMemo(() => {
    const rows: { key: string; label: string; amount: number; paid: boolean }[] = [];
    for (let k = 0; k < data.settings.fundLoanMonths; k += 1) {
      const mm = addJalaliMonths({ jy: data.settings.fundLoanStartYear, jm: data.settings.fundLoanStartMonth, jd: 1 }, k);
      const entry = data.settings.fundLoanInstallments[k];
      const amount = entry ? entry.amount : data.settings.fundLoanMonthlyInstallment;
      const paid = entry ? entry.paid : k < data.settings.fundLoanPaidMonths;
      rows.push({ key: `inst-${k}`, label: `${JALALI_MONTHS[mm.jm - 1]} ${toFaDigits(mm.jy)}`, amount, paid });
    }
    return rows;
  }, [data.settings]);
  const installmentsPaidSum = installmentRows.filter((r) => r.paid).reduce((s2, r) => s2 + r.amount, 0);
  const installmentsLeftSum = installmentRows.filter((r) => !r.paid).reduce((s2, r) => s2 + r.amount, 0);
  const startMonthLabel = `${JALALI_MONTHS[data.settings.fundLoanStartMonth - 1]} ${toFaDigits(data.settings.fundLoanStartYear)}`;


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
            <SendPdfButton captureRef={exportRef} filename="sandogh-expenses.pdf" />
            <AppButton
              label="📊 خروجی اکسل"
              variant="secondary"
              onPress={() =>
                downloadExcel('sandogh-expenses', [
                  {
                    title: 'ثبت هزینه‌ها',
                    headers: ['تاریخ', 'شرح', 'مبلغ (ریال)', 'دسته', 'فیش'],
                    rows: [
                      ...visibleExpenses.map((e) => [e.date ?? '', e.title, String(e.amount), e.category || '', e.receiptImage ? 'دارد' : '']),
                      ['', 'جمع کل', String(total), '', ''],
                    ],
                  },
                ])
              }
            />
          </View>
        </ScreenHeader>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>هزینهٔ ماهانهٔ ثابت</SectionTitle>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">قسط ماهانهٔ وام صندوق</ThemedText>
            <ThemedText type="smallBold">
              {data.settings.fundLoanMonthlyInstallment > 0 ? <Money value={data.settings.fundLoanMonthlyInstallment} /> : '—'}
            </ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">اقساط پرداخت‌شده</ThemedText>
            <ThemedText type="smallBold">
              {toFaDigits(data.settings.fundLoanPaidMonths)} از {toFaDigits(data.settings.fundLoanMonths)} ماه
            </ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">باقیماندهٔ بدهی وام صندوق</ThemedText>
            <ThemedText type="smallBold" style={{ color: theme.danger }}>
              <Money value={balance.fundLoanRemainingTotal} />
            </ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            این قسط به‌صورت خودکار در پیش‌بینی ماه بعد («موجودی») کم می‌شود. ویرایش مقادیر در «تنظیمات».
          </ThemedText>
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>
            📅 جدول اقساط — {toFaDigits(installmentRows.length)} ماهه (از {startMonthLabel})
          </SectionTitle>
          <View style={styles.schedRow}>
            <ThemedText type="smallBold" style={styles.schedMonth}>ماه</ThemedText>
            <ThemedText type="smallBold" style={styles.schedAmount}>مبلغ قسط (ریال)</ThemedText>
            <ThemedText type="smallBold" style={styles.schedStatus}>وضعیت</ThemedText>
          </View>
          {installmentRows.map((r) => (
            <View key={r.key} style={styles.schedRow}>
              <ThemedText type="small" style={styles.schedMonth}>{r.label}</ThemedText>
              <ThemedText type="small" style={styles.schedAmount}>{r.amount > 0 ? formatNumber(r.amount) : '—'}</ThemedText>
              <ThemedText type="small" style={styles.schedStatus} themeColor={r.paid ? 'success' : 'textSecondary'}>
                {r.paid ? '✓ پرداخت‌شده' : '—'}
              </ThemedText>
            </View>
          ))}
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">جمع پرداخت‌شده</ThemedText>
            <ThemedText type="smallBold"><Money value={installmentsPaidSum} /></ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">جمع باقی‌مانده</ThemedText>
            <ThemedText type="smallBold" style={{ color: theme.danger }}><Money value={installmentsLeftSum} /></ThemedText>
          </View>
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>خلاصه</SectionTitle>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">جمع هزینه‌ها</ThemedText>
            <ThemedText type="smallBold"><Money value={total} /></ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">ماندهٔ اعلامی حساب</ThemedText>
            <ThemedText type="smallBold"><Money value={balance.announcedBalance} /></ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">موجودی پس از هزینه‌ها (حساب + اصل طلب − هزینه)</ThemedText>
            <ThemedText type="smallBold" style={{ color: theme.primary }}><Money value={balance.balancePlusReceivables} /></ThemedText>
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
            <AmountField label="مبلغ (ریال)" value={amountText} onChangeText={setAmountText} keyboardType="number-pad" />
            <TextField label="دسته" value={category} onChangeText={setCategory} />
            <TextField label="شماره پیگیری/فیش" value={tracking} onChangeText={setTracking} />
            <TextField label="یادداشت" value={notes} onChangeText={setNotes} />
            {receiptImage ? (
              <View style={{ gap: Spacing.one }}>
                <Image source={{ uri: receiptImage }} style={styles.receiptThumb} resizeMode="cover" />
                <AppButton label="حذف عکس فیش" variant="ghost" onPress={() => setReceiptImage(null)} />
              </View>
            ) : (
              <AppButton label="📎 انتخاب عکس فیش" variant="secondary" onPress={pickImage} />
            )}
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
            <TextField label="جستجو" value={query} onChangeText={setQuery} placeholder="جستجوی شرح، دسته یا شماره پیگیری…" />
            {visibleExpenses.length === 0 ? (
              <EmptyState title="هزینه‌ای پیدا نشد" message="عبارت دیگری جستجو کنید." />
            ) : null}
            {visibleExpenses.map((e) => (
              <Card key={e.id} style={{ gap: Spacing.one }}>
                <View style={styles.infoRow}>
                  <ThemedText type="smallBold" style={{ flex: 1 }}>{e.title}</ThemedText>
                  <ThemedText type="smallBold" style={{ color: theme.danger }}><Money value={e.amount} /></ThemedText>
                </View>
                <View style={styles.infoRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {e.date ? formatJalaliShort(e.date) : '—'} {e.category ? `· ${e.category}` : ''} {e.receiptImage ? '· 📎 فیش' : ''}
                  </ThemedText>
                  <AppButton
                    label="حذف"
                    variant="ghost"
                    onPress={() => confirmDialog('حذف هزینه', `${e.title} حذف شود؟`, () => deleteExpense(e.id), { confirmLabel: 'حذف' })}
                  />
                </View>
                {e.receiptImage ? (
                  <Image source={{ uri: e.receiptImage }} style={styles.receiptThumbSmall} resizeMode="cover" />
                ) : null}
              </Card>
            ))}
          </View>
        )}

        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader title="ثبت هزینه‌ها" subtitle={`جمع هزینه‌ها: ${formatNumber(total)} ریال`} />
          <View style={styles.exportHeadRow}>
            <ThemedText type="smallBold" style={{ width: '16%' }}>تاریخ</ThemedText>
            <ThemedText type="smallBold" style={{ width: '28%' }}>شرح</ThemedText>
            <ThemedText type="smallBold" style={{ width: '22%' }}>مبلغ (ریال)</ThemedText>
            <ThemedText type="smallBold" style={{ width: '20%' }}>دسته</ThemedText>
            <ThemedText type="smallBold" style={{ width: '14%' }}>فیش</ThemedText>
          </View>
          {data.expenses.map((e, i) => (
            <View key={`x${e.id}`} style={[styles.exportRow, i % 2 === 1 ? { backgroundColor: 'rgba(127,127,127,0.08)' } : null]}>
              <ThemedText type="small" style={{ width: '16%' }}>{e.date ? formatJalaliShort(e.date) : '—'}</ThemedText>
              <ThemedText type="small" style={{ width: '28%' }} numberOfLines={1}>{e.title}</ThemedText>
              <ThemedText type="small" style={{ width: '22%' }}>{formatNumber(e.amount)}</ThemedText>
              <ThemedText type="small" style={{ width: '20%' }}>{e.category || '—'}</ThemedText>
              <ThemedText type="small" style={{ width: '14%' }}>{e.receiptImage ? 'فیش دارد' : '—'}</ThemedText>
            </View>
          ))}
          <ThemedText type="small" themeColor="textSecondary">مبالغ به ریال</ThemedText>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  schedRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: Spacing.one },
  schedMonth: { flex: 2, textAlign: 'right' },
  schedAmount: { flex: 2, textAlign: 'center' },
  schedStatus: { flex: 1.5, textAlign: 'left' },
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
  headerButtons: { flexDirection: 'row', width: '100%', gap: Spacing.two, flexWrap: 'wrap' },
  infoRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  formActions: { flexDirection: 'row-reverse', gap: Spacing.two },
  receiptThumb: { width: '100%', height: 160, borderRadius: 10 },
  receiptThumbSmall: { width: 72, height: 72, borderRadius: 8 },
  exportArea: {
    position: 'absolute',
    top: 0,
    left: -10000,
    width: 900,
    backgroundColor: '#ffffff',
    padding: Spacing.four,
    gap: Spacing.two,
  },
  exportHeadRow: {
    flexDirection: 'row-reverse',
    gap: 4,
    borderBottomWidth: 1.5,
    borderBottomColor: '#444',
    paddingBottom: 4,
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
