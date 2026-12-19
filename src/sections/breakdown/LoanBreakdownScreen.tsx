/**
 * «تفکیک وام‌ها» — درخواست حسابدار: وام‌های جاری · تسویه‌شده · عقب‌افتاده.
 * هر تفکیک خروجی PDF + ارسال به کانال بله دارد.
 */

import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { Card, EmptyState, Money, TableHead, ZebraRow } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, exportAreaStyle, useExportRef } from '@/shared/components/pdf-button';
import { SyncButton } from '@/shared/components/sync-button';
import { ERA_START, LOAN_STATE_LABELS, loanSchedule, loanStateFor, monthReceipts, type LoanState } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { useToday } from '@/shared/utils/clock';
import { formatNumber, formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, isoToJalali, todayISO } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const STATES: LoanState[] = ['active', 'overdue', 'settled'];

/** جدول خلاصهٔ همهٔ وام‌ها: جاری · عقب‌افتاده · تسویه‌شده · کلی (برای صفحه و خروجی PDF) */
function SummaryAllTable({ rows }: { rows: { label: string; count: number; remaining: number; overdue: number }[] }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <TableHead cells={['وضعیت', 'تعداد', 'جمع مانده', 'جمع معوق']} widths={[1.3, 0.8, 2, 2]} />
      {rows.map((r, i) => {
        const isTotal = r.label === 'کلی';
        return (
          <ZebraRow key={`sa-${r.label}`} index={i}>
            <View style={{ flex: 1.3 }}>
              <ThemedText type={isTotal ? 'smallBold' : 'small'}>{r.label}</ThemedText>
            </View>
            <View style={{ flex: 0.8 }}>
              <ThemedText type={isTotal ? 'smallBold' : 'small'}>{formatNumber(r.count)}</ThemedText>
            </View>
            <View style={{ flex: 2 }}>
              <ThemedText type={isTotal ? 'smallBold' : 'small'}>
                <Money value={r.remaining} />
              </ThemedText>
            </View>
            <View style={{ flex: 2 }}>
              <ThemedText type={isTotal ? 'smallBold' : 'small'} style={{ color: r.overdue > 0 ? theme.danger : undefined }}>
                <Money value={r.overdue} />
              </ThemedText>
            </View>
          </ZebraRow>
        );
      })}
    </View>
  );
}

export default function LoanBreakdownScreen() {
  const { data } = useApp();
  const today = useToday();
  const theme = useTheme();
  const exportRef = useExportRef();

  const t0 = isoToJalali(todayISO());
  const initial =
    t0.jy > ERA_START.year || (t0.jy === ERA_START.year && t0.jm >= ERA_START.month)
      ? { y: t0.jy, m: t0.jm }
      : { y: ERA_START.year, m: ERA_START.month };
  const [year, setYear] = useState(initial.y);
  const [month, setMonth] = useState(initial.m);
  const [state, setState] = useState<LoanState>('active');

  const rows = useMemo(() => {
    return data.loans
      .map((loan) => ({ loan, schedule: loanSchedule(loan, year, month, today), state: loanStateFor(loan, year, month, today) }))
      .filter((r) => r.state === state)
      .sort((a, b) => a.loan.id.localeCompare(b.loan.id));
  }, [data.loans, year, month, state, today]);

  const countByState = (s: LoanState) => data.loans.filter((l) => loanStateFor(l, year, month, today) === s).length;
  // خلاصهٔ همهٔ وام‌ها به تفکیک وضعیت + جمع کلی (مستقل از تب انتخاب‌شده)
  const summaryRows = useMemo(() => {
    const per = (st: LoanState) => {
      const list = data.loans
        .map((loan) => ({ loan, schedule: loanSchedule(loan, year, month, today), state: loanStateFor(loan, year, month, today) }))
        .filter((r) => r.state === st);
      return {
        label: LOAN_STATE_LABELS[st],
        count: list.length,
        // کل مانده واقعی همهٔ وام‌های این وضعیت (برای جمع «کلی»)
        fullRemaining: list.reduce((s, r) => s + r.schedule.remainingTotal, 0),
        // عقب‌افتاده: فقط واریزی همان ماه (نه کل مانده وام)؛ بقیه: کل مانده
        remaining:
          st === 'overdue'
            ? list.reduce((s, r) => s + monthReceipts(data.installmentReceipts, r.loan.id, year, month).total, 0)
            : list.reduce((s, r) => s + r.schedule.remainingTotal, 0),
        overdue: list.reduce((s, r) => s + r.schedule.overdueAmount, 0),
      };
    };
    const parts = (['active', 'overdue', 'settled'] as LoanState[]).map(per);
    const total = {
      label: 'کلی',
      count: parts.reduce((s, p) => s + p.count, 0),
      // جمع «کلی» = کل مانده همهٔ وام‌ها (شامل عقب‌افتاده‌ها)
      remaining: parts.reduce((s, p) => s + p.fullRemaining, 0),
      overdue: parts.reduce((s, p) => s + p.overdue, 0),
    };
    return [...parts, total];
  }, [data.loans, year, month, today, data.installmentReceipts]);
  const isOverdueTab = state === 'overdue';
  const paidThisMonth = (loanId: string) => monthReceipts(data.installmentReceipts, loanId, year, month).total;
  const totalRemaining = isOverdueTab
    ? rows.reduce((s, r) => s + paidThisMonth(r.loan.id), 0)
    : rows.reduce((s, r) => s + r.schedule.remainingTotal, 0);
  const totalOverdue = rows.reduce((s, r) => s + r.schedule.overdueAmount, 0);
  const title = `وام‌های ${LOAN_STATE_LABELS[state]}`;

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="تفکیک وام‌ها" subtitle="جاری · تسویه‌شده · عقب‌افتاده — با خروجی و ارسال">
          <PdfButton captureRef={exportRef} filename={`sandogh-loans-${state}.pdf`} />
          <SendPdfButton captureRef={exportRef} filename={`sandogh-loans-${state}.pdf`} caption={`صندوق شب‌زنده‌داران — ${title} ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`} />
          <SyncButton />
        </ScreenHeader>

        <MonthYearPicker
          year={year}
          month={month}
          onChange={(y, m) => {
            setYear(y);
            setMonth(m);
          }}
        />

        <View style={styles.filterRow}>
          {STATES.map((s) => (
            <Pressable
              key={s}
              accessibilityRole="button"
              onPress={() => setState(s)}
              style={({ pressed }) => [
                styles.filterChip,
                {
                  backgroundColor: state === s ? theme.primary : theme.backgroundElement,
                  borderColor: state === s ? theme.primary : theme.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <ThemedText type="smallBold" style={{ color: state === s ? '#fff' : theme.textSecondary }}>
                {LOAN_STATE_LABELS[s]} ({formatNumber(countByState(s))})
              </ThemedText>
            </Pressable>
          ))}
        </View>

        <Card style={{ gap: Spacing.two }}>
          <ThemedText type="smallBold">خلاصهٔ همهٔ وام‌ها — {JALALI_MONTHS[month - 1]} {toFaDigits(year)}</ThemedText>
          <SummaryAllTable rows={summaryRows} />
          <ThemedText type="small" themeColor="textSecondary">
            در ردیف «عقب‌افتاده»، «جمع مانده» فقط واریزی همان ماه است و «جمع معوق» معوقهٔ همان ماه.
          </ThemedText>
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <ThemedText type="smallBold">
            {title} — {JALALI_MONTHS[month - 1]} {toFaDigits(year)}
          </ThemedText>
          <View style={styles.summaryGrid}>
            <View style={styles.summaryBox}>
              <ThemedText type="small" themeColor="textSecondary">تعداد</ThemedText>
              <ThemedText type="smallBold">{formatNumber(rows.length)}</ThemedText>
            </View>
            <View style={styles.summaryBox}>
              <ThemedText type="small" themeColor="textSecondary">{isOverdueTab ? 'واریزی همین ماه' : 'جمع مانده'}</ThemedText>
              <ThemedText type="smallBold"><Money value={totalRemaining} /></ThemedText>
            </View>
            <View style={styles.summaryBox}>
              <ThemedText type="small" themeColor="textSecondary">جمع معوق</ThemedText>
              <ThemedText type="smallBold" style={{ color: totalOverdue > 0 ? theme.danger : undefined }}>
                <Money value={totalOverdue} />
              </ThemedText>
            </View>
          </View>
        </Card>

        {rows.length === 0 ? (
          <EmptyState title="وامی در این تفکیک نیست" message="تفکیک دیگری را انتخاب کنید." />
        ) : (
          <View style={{ gap: Spacing.two }}>
            {rows.map(({ loan, schedule }) => (
              <Card key={loan.id} style={{ gap: 2 }}>
                <ThemedText type="smallBold">
                  {loan.id} — {loan.borrowerName}
                  {loan.borrowerType === 'other' ? ' (غیرعضو)' : ''}
                </ThemedText>
                {isOverdueTab ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    قسط: <Money value={schedule.installment} />{'\n'}واریزی همین ماه: <Money value={paidThisMonth(loan.id)} />
                  </ThemedText>
                ) : (
                  <ThemedText type="small" themeColor="textSecondary">
                    اصل: <Money value={loan.principal} />{'\n'}مانده: <Money value={schedule.remainingTotal} />{'\n'}قسط:{' '}
                    <Money value={schedule.installment} />
                  </ThemedText>
                )}
                <ThemedText type="small" style={{ color: schedule.overdueAmount > 0 ? theme.danger : theme.textSecondary }}>
                  معوق تا روز بررسی: <Money value={schedule.overdueAmount} />{'\n'}اقساط پرداخت‌شده: {formatNumber(loan.paidInstallments)} از{' '}
                  {formatNumber(loan.installments)}
                </ThemedText>
              </Card>
            ))}
          </View>
        )}

        {/* ناحیهٔ خروجی */}
        <View ref={exportRef} style={exportAreaStyle.area} collapsable={false}>
          <ExportHeader
            title={`${title} — ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`}
            subtitle={`تعداد: ${formatNumber(rows.length)}\nجمع مانده: ${formatRial(totalRemaining)}\nجمع معوق: ${formatRial(totalOverdue)}`}
          />
          <View style={{ marginTop: 12 }}>
            <SummaryAllTable rows={summaryRows} />
          </View>
          {isOverdueTab ? (
            <TableHead cells={['شماره وام', 'وام‌گیرنده', 'واریزی همین ماه', 'قسط', 'معوق همین ماه', 'اقساط']} widths={[1.2, 2, 1.6, 1.4, 1.4, 1]} />
          ) : (
            <TableHead cells={['شماره وام', 'وام‌گیرنده', 'اصل', 'مانده', 'قسط', 'معوق', 'اقساط']} widths={[1.2, 2, 1.6, 1.6, 1.4, 1.4, 1]} />
          )}
          {rows.map(({ loan, schedule }, i) => (
            <ZebraRow key={`x${loan.id}`} index={i}>
              <View style={{ flex: 1.2 }}>
                <ThemedText type="smallBold">{loan.id}</ThemedText>
              </View>
              <View style={{ flex: 2 }}>
                <ThemedText type="small">{loan.borrowerName}</ThemedText>
              </View>
              {isOverdueTab ? null : (
                <View style={{ flex: 1.6 }}>
                  <ThemedText type="small"><Money value={loan.principal} /></ThemedText>
                </View>
              )}
              {isOverdueTab ? null : (
                <View style={{ flex: 1.6 }}>
                  <ThemedText type="small"><Money value={schedule.remainingTotal} /></ThemedText>
                </View>
              )}
              {isOverdueTab ? (
                <View style={{ flex: 1.6 }}>
                  <ThemedText type="small"><Money value={paidThisMonth(loan.id)} /></ThemedText>
                </View>
              ) : null}
              <View style={{ flex: 1.4 }}>
                <ThemedText type="small"><Money value={schedule.installment} /></ThemedText>
              </View>
              <View style={{ flex: 1.4 }}>
                <ThemedText type="small"><Money value={schedule.overdueAmount} /></ThemedText>
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText type="small">
                  {toFaDigits(loan.paidInstallments)}/{toFaDigits(loan.installments)}
                </ThemedText>
              </View>
            </ZebraRow>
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
  summaryGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: Spacing.two },
  summaryBox: {
    flexGrow: 1,
    flexBasis: '30%',
    gap: 2,
    backgroundColor: 'rgba(127,127,127,0.06)',
    borderRadius: 10,
    padding: Spacing.two,
  },
});
