/**
 * «تفکیک واریزها» — درخواست حسابدار:
 * ۱) تفکیک ماه و اعضا و پرداختی‌ها · ۲) ریز واریزها به تفکیک ماه و سال · ۳) واریزی‌های عقب‌افتاده.
 * هر نما خروجی PDF + ارسال به کانال بله دارد.
 */

import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ScreenHeader } from '@/shared/components/screen-header';
import { SelectField } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { Card, EmptyState, Money, TableHead, ZebraRow } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, exportAreaStyle, useExportRef } from '@/shared/components/pdf-button';
import { StatusPill } from '@/shared/components/status-pill';
import { SyncButton } from '@/shared/components/sync-button';
import { ERA_START, isPaymentLate, monthlyReport, overdueDeposits } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { formatNumber, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, formatJalaliShort, isoToJalali, todayISO } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

type ViewKey = 'monthly' | 'list' | 'overdue';

const VIEWS: [ViewKey, string][] = [
  ['monthly', 'تفکیک ماه'],
  ['list', 'ریز واریزها (ماه/سال)'],
  ['overdue', 'واریزی‌های عقب‌افتاده'],
];

/** یک سطر مبلغ: برچسب در راست، مبلغ (ریال + تومان زیرش) در چپ — بدون قاطی‌شدن */
function AmountLine({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.two }}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <Money value={value} style={danger ? { color: theme.danger } : undefined} />
    </View>
  );
}

export default function PaymentBreakdownScreen() {
  const { data } = useApp();
  const theme = useTheme();
  const exportRef = useExportRef();

  const t0 = isoToJalali(todayISO());
  const initial =
    t0.jy > ERA_START.year || (t0.jy === ERA_START.year && t0.jm >= ERA_START.month)
      ? { y: t0.jy, m: t0.jm }
      : { y: ERA_START.year, m: ERA_START.month };

  const [view, setView] = useState<ViewKey>('monthly');
  const [year, setYear] = useState(initial.y);
  const [month, setMonth] = useState(initial.m);
  // ریز واریزها: سال + ماه («همه»)
  const [listYear, setListYear] = useState(initial.y);
  const [listMonth, setListMonth] = useState<number | 0>(0); // 0 = همهٔ ماه‌ها

  const report = useMemo(() => monthlyReport(data, year, month), [data, year, month]);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([initial.y, ERA_START.year]);
    for (const p of data.payments) years.add(p.year);
    return [...years].sort((a, b) => b - a).map((y) => ({ key: String(y), label: toFaDigits(y) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.payments]);

  const monthOptions = useMemo(
    () => [{ key: '0', label: 'همهٔ ماه‌ها' }, ...JALALI_MONTHS.map((label, i) => ({ key: String(i + 1), label }))],
    [],
  );

  const listRows = useMemo(() => {
    return data.payments
      .filter((p) => p.year === listYear && (listMonth === 0 || p.month === listMonth))
      // مرتب‌سازی: ماه، سپس کد عضو (N001، N002 …)
      .sort((a, b) => {
        if (a.month !== b.month) return a.month - b.month;
        const codeA = data.members.find((m) => m.id === a.memberId)?.code ?? '';
        const codeB = data.members.find((m) => m.id === b.memberId)?.code ?? '';
        return codeA.localeCompare(codeB, undefined, { numeric: true });
      });
  }, [data.payments, data.members, listYear, listMonth]);

  const listTotal = listRows.reduce((s, p) => s + p.amount, 0);
  const memberName = (id: string) => data.members.find((m) => m.id === id)?.fullName ?? '—';

  const overdueRows = useMemo(() => overdueDeposits(data), [data]);
  const overdueTotal = overdueRows.reduce((s, r) => s + r.shortage, 0);

  const exportTitle =
    view === 'monthly'
      ? `تفکیک واریز ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`
      : view === 'list'
        ? `ریز واریزهای ${toFaDigits(listYear)}${listMonth ? ` — ${JALALI_MONTHS[listMonth - 1]}` : ''}`
        : 'واریزی‌های عقب‌افتاده';

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="تفکیک واریزها" subtitle="ماه و اعضا و پرداختی‌ها — با خروجی و ارسال">
          <PdfButton captureRef={exportRef} filename={`sandogh-payments-${view}.pdf`} />
          <SendPdfButton captureRef={exportRef} filename={`sandogh-payments-${view}.pdf`} caption={`صندوق شب‌زنده‌داران — ${exportTitle}`} />
          <SyncButton />
        </ScreenHeader>

        <View style={styles.filterRow}>
          {VIEWS.map(([key, label]) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => setView(key)}
              style={({ pressed }) => [
                styles.filterChip,
                {
                  backgroundColor: view === key ? theme.primary : theme.backgroundElement,
                  borderColor: view === key ? theme.primary : theme.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <ThemedText type="smallBold" style={{ color: view === key ? '#fff' : theme.textSecondary }}>
                {label}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        {view === 'monthly' ? (
          <>
            <MonthYearPicker
              year={year}
              month={month}
              onChange={(y, m) => {
                setYear(y);
                setMonth(m);
              }}
            />
            <Card style={{ gap: Spacing.two }}>
              <ThemedText type="smallBold">
                {JALALI_MONTHS[month - 1]} {toFaDigits(year)} — {formatNumber(report.memberCount)} عضو /{' '}
                {formatNumber(report.shareCount)} سهم
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                سهم: {formatNumber(report.shareCount)}
              </ThemedText>
              <AmountLine label="مقرر" value={report.totalDue} />
              <AmountLine label="واریزی" value={report.totalPaid} />
              <AmountLine label="کسری" value={report.totalShortage} />
            </Card>
            {report.rows.map((r) => (
              <Card key={r.member.id} style={{ gap: 2 }}>
                <View style={styles.rowHeader}>
                  <ThemedText type="smallBold" style={{ flex: 1 }}>
                    {r.member.fullName} ({r.member.username})
                  </ThemedText>
                  <StatusPill status={r.status} />
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  سهم: {formatNumber(r.member.shares)}
                </ThemedText>
                <AmountLine label="مقرر" value={r.due} />
                <AmountLine label="واریزی" value={r.paid} />
                <AmountLine label="کسری" value={r.shortage} />
              </Card>
            ))}
          </>
        ) : null}

        {view === 'list' ? (
          <>
            <View style={styles.rowHeader}>
              <View style={{ flex: 1 }}>
                <SelectField label="سال" value={String(listYear)} options={yearOptions} onSelect={(k) => setListYear(Number(k))} />
              </View>
              <View style={{ flex: 1.4 }}>
                <SelectField
                  label="ماه"
                  value={String(listMonth)}
                  options={monthOptions}
                  onSelect={(k) => setListMonth(Number(k))}
                />
              </View>
            </View>
            <Card style={{ gap: Spacing.two }}>
              <ThemedText type="smallBold">
                {formatNumber(listRows.length)} رکورد{'\n'}جمع: <Money value={listTotal} />
              </ThemedText>
            </Card>
            {listRows.length === 0 ? (
              <EmptyState title="واریزی در این بازه نیست" message="ماه یا سال دیگری را انتخاب کنید." />
            ) : (
              listRows.map((p) => (
                <Card key={p.id} style={{ gap: 2 }}>
                  <ThemedText type="smallBold">{memberName(p.memberId)}</ThemedText>
                  <Money value={p.amount} />
                  <ThemedText type="small" themeColor="textSecondary">
                    {JALALI_MONTHS[p.month - 1]} {toFaDigits(p.year)}{'\n'}واریز: {p.depositDate ? formatJalaliShort(p.depositDate) : '—'} ·{' '}
                    {p.review === 'confirmed' ? 'تأیید شد' : p.review === 'pending' ? 'در حال بررسی' : 'برگشت خورد'}
                    {isPaymentLate(p) ? ' · با تأخیر' : ''}
                  </ThemedText>
                  {p.notes ? <ThemedText type="small">توضیحات: {p.notes}</ThemedText> : null}
                </Card>
              ))
            )}
          </>
        ) : null}

        {view === 'overdue' ? (
          <>
            <Card style={{ gap: Spacing.two }}>
              <ThemedText type="smallBold">
                {formatNumber(overdueRows.length)} مورد کسری{'\n'}جمع کسری: <Money value={overdueTotal} />
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                ماه‌های گذشته که واریزی‌شان کامل نشده است. کسری ماه جاری «در انتظار» است و در تب «تفکیک ماه» دیده می‌شود.
              </ThemedText>
            </Card>
            {overdueRows.length === 0 ? (
              <EmptyState title="واریزی عقب‌افتاده‌ای نیست" message="ماه گذشته‌ای با کسری وجود ندارد 🎉" />
            ) : (
              overdueRows.map((r) => (
                <Card key={`${r.member.id}-${r.year}-${r.month}`} style={{ gap: 2 }}>
                  <ThemedText type="smallBold">
                    {r.member.fullName} ({r.member.username}) — {JALALI_MONTHS[r.month - 1]} {toFaDigits(r.year)}
                  </ThemedText>
                  <AmountLine label="مقرر" value={r.due} />
                  <AmountLine label="واریزی" value={r.paid} />
                  <AmountLine label="کسری" value={r.shortage} danger />
                </Card>
              ))
            )}
          </>
        ) : null}

        {/* ناحیهٔ خروجی — مطابق نمای فعال */}
        <View ref={exportRef} style={exportAreaStyle.area} collapsable={false}>
          <ExportHeader title={exportTitle} subtitle={`تعداد: ${formatNumber(view === 'monthly' ? report.rows.length : view === 'list' ? listRows.length : overdueRows.length)}`} />
          {view === 'monthly' ? (
            <>
              <TableHead cells={['نام عضو', 'سهم', 'مقرر', 'واریزی', 'کسری', 'وضعیت']} widths={[2.2, 0.7, 1.6, 1.6, 1.4, 1.2]} />
              {report.rows.map((r, i) => (
                <ZebraRow key={`m${r.member.id}`} index={i}>
                  <View style={{ flex: 2.2 }}>
                    <ThemedText type="smallBold">{r.member.fullName}</ThemedText>
                  </View>
                  <View style={{ flex: 0.7 }}>
                    <ThemedText type="small">{formatNumber(r.member.shares)}</ThemedText>
                  </View>
                  <View style={{ flex: 1.6 }}>
                    <ThemedText type="small"><Money value={r.due} /></ThemedText>
                  </View>
                  <View style={{ flex: 1.6 }}>
                    <ThemedText type="small"><Money value={r.paid} /></ThemedText>
                  </View>
                  <View style={{ flex: 1.4 }}>
                    <ThemedText type="small"><Money value={r.shortage} /></ThemedText>
                  </View>
                  <View style={{ flex: 1.2 }}>
                    <ThemedText type="small">
                      {r.status === 'paid' ? 'تکمیل' : r.status === 'partial' ? 'ناقص' : r.status === 'review' ? 'در حال بررسی' : r.status === 'overdue' ? 'معوق' : r.status === 'future' ? 'آینده' : 'واریز نکرده'}
                    </ThemedText>
                  </View>
                </ZebraRow>
              ))}
            </>
          ) : null}
          {view === 'list' ? (
            <>
              <TableHead cells={['عضو', 'ماه', 'مبلغ', 'تاریخ واریز', 'شماره پیگیری', 'توضیحات', 'تأیید']} widths={[1.8, 1.1, 1.5, 1.2, 1.2, 1.6, 1]} />
              {listRows.map((p, i) => (
                <ZebraRow key={`l${p.id}`} index={i}>
                  <View style={{ flex: 1.8 }}>
                    <ThemedText type="smallBold">{memberName(p.memberId)}</ThemedText>
                  </View>
                  <View style={{ flex: 1.1 }}>
                    <ThemedText type="small">
                      {JALALI_MONTHS[p.month - 1]} {toFaDigits(p.year)}
                    </ThemedText>
                  </View>
                  <View style={{ flex: 1.5 }}>
                    <ThemedText type="small"><Money value={p.amount} /></ThemedText>
                  </View>
                  <View style={{ flex: 1.2 }}>
                    <ThemedText type="small">{p.depositDate ? formatJalaliShort(p.depositDate) : '—'}</ThemedText>
                  </View>
                  <View style={{ flex: 1.2 }}>
                    <ThemedText type="small">{p.trackingNumber ?? '—'}</ThemedText>
                  </View>
                  <View style={{ flex: 1.6 }}>
                    <ThemedText type="small">{p.notes || '—'}</ThemedText>
                  </View>
                  <View style={{ flex: 1 }}>
                    <ThemedText type="small">
                      {p.review === 'confirmed' ? 'تأیید شد' : p.review === 'pending' ? 'در حال بررسی' : 'برگشت خورد'}
                      {isPaymentLate(p) ? ' · با تأخیر' : ''}
                    </ThemedText>
                  </View>
                </ZebraRow>
              ))}
            </>
          ) : null}
          {view === 'overdue' ? (
            <>
              <TableHead cells={['نام عضو', 'ماه', 'مقرر', 'واریزی', 'کسری']} widths={[2.4, 1.4, 1.7, 1.7, 1.7]} />
              {overdueRows.map((r, i) => (
                <ZebraRow key={`o${r.member.id}-${r.year}-${r.month}`} index={i}>
                  <View style={{ flex: 2.4 }}>
                    <ThemedText type="smallBold">{r.member.fullName}</ThemedText>
                  </View>
                  <View style={{ flex: 1.4 }}>
                    <ThemedText type="small">
                      {JALALI_MONTHS[r.month - 1]} {toFaDigits(r.year)}
                    </ThemedText>
                  </View>
                  <View style={{ flex: 1.7 }}>
                    <ThemedText type="small"><Money value={r.due} /></ThemedText>
                  </View>
                  <View style={{ flex: 1.7 }}>
                    <ThemedText type="small"><Money value={r.paid} /></ThemedText>
                  </View>
                  <View style={{ flex: 1.7 }}>
                    <ThemedText type="small"><Money value={r.shortage} /></ThemedText>
                  </View>
                </ZebraRow>
              ))}
            </>
          ) : null}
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
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingBottom: Spacing.six,
  },
  filterRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: Spacing.one },
  filterChip: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowHeader: { flexDirection: 'row-reverse', alignItems: 'center', gap: Spacing.two },
});
