/**
 * صفحهٔ «پول همین ماه» — شیت «۰۹-پول همین ماه» اکسل (بدون دوباره‌شماری).
 * ماندهٔ اعلامی حساب، دریافت و پرداخت همین ماه را در خود دارد؛
 * واریزی اعضا، اقساط وصولی و وام تازه به آن دوباره اضافه/کم نمی‌شود.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { Card, Money, SectionTitle } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, SummaryTable, useExportRef } from '@/shared/components/pdf-button';
import { SyncButton } from '@/shared/components/sync-button';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { ERA_START, cashThisMonthReport } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';

function InfoRow({ label, value, strong, tone }: { label: string; value: ReactNode; strong?: boolean; tone?: string }) {
  return (
    <View style={styles.infoRow}>
      <ThemedText type={strong ? 'smallBold' : 'small'} themeColor={strong ? 'text' : 'textSecondary'}>
        {label}
      </ThemedText>
      <ThemedText type="smallBold" style={tone ? { color: tone } : undefined}>
        {value}
      </ThemedText>
    </View>
  );
}

export default function CashScreen() {
  const { data } = useApp();
  const theme = useTheme();
  const exportRef = useExportRef();
  const [year, setYear] = useState<number>(ERA_START.year);
  const [month, setMonth] = useState<number>(ERA_START.month);

  const report = useMemo(() => cashThisMonthReport(data, year, month), [data, year, month]);
  const monthName = `${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`;

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader
          title="پول همین ماه"
          subtitle="بدون دوباره‌شماری — ریز ماه فقط برای اطلاع است"
        >
          <View style={styles.headerButtons}>
            <SyncButton />
            <PdfButton captureRef={exportRef} filename={`sandogh-cash-${year}-${String(month).padStart(2, '0')}.pdf`} />
            <SendPdfButton captureRef={exportRef} filename={`sandogh-cash-${year}-${String(month).padStart(2, '0')}.pdf`} />
          </View>
        </ScreenHeader>

        <MonthYearPicker
          year={year}
          month={month}
          onChange={(y, m) => {
            setYear(y);
            setMonth(m);
          }}
        />

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>پولِ داخل حساب و ریز {monthName}</SectionTitle>
          <InfoRow label="ماندهٔ اعلامی حساب (مبنای ثابت)" value=<Money value={report.announcedBalance} /> strong />
          <InfoRow label="واریزی ثبت‌شدهٔ اعضا در ماه (اطلاعات)" value=<Money value={report.depositsThisMonth} /> />
          <InfoRow
            label="در انتظار تأیید همان ماه (شمرده نمی‌شود)"
            value={report.depositsPendingThisMonth > 0 ? <Money value={report.depositsPendingThisMonth} /> : '—'}
            tone={report.depositsPendingThisMonth > 0 ? theme.warning : undefined}
          />
          <InfoRow
            label="وصول واقعی اقساط با فیش تاریخ‌دار"
            value={report.collectedWithReceipt === null ? 'ثبت نشده' : <Money value={report.collectedWithReceipt} />}
          />
          <InfoRow label="وام‌های پرداختی همین ماه" value=<Money value={report.loansDisbursedThisMonth} /> />
          <InfoRow label="اقساط سررسید همین ماه (نه وصول واقعی)" value=<Money value={report.installmentsDueThisMonth} /> />
          <InfoRow label="هزینه‌های ثبت‌شدهٔ خارج از مانده" value=<Money value={report.expensesTotal} /> />
          <InfoRow
            label="قسط ماهانهٔ وام صندوق"
            value={report.fundLoanInstallmentThisMonth > 0 ? <Money value={report.fundLoanInstallmentThisMonth} /> : '—'}
            tone={report.fundLoanInstallmentThisMonth > 0 ? theme.danger : undefined}
          />
          <ThemedText type="small" themeColor="textSecondary">
            اعداد واریزی، وصول فیش‌دار و وامِ ماه فقط برای نمایش‌اند و در ماندهٔ اعلامی حساب دوباره شمرده نمی‌شوند. برای وصول بدون
            فیش، مبلغ ماهانه را حدس نمی‌زنیم.
          </ThemedText>
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>نتیجهٔ قابل استفاده برای تصمیم</SectionTitle>
          <InfoRow label="پول حساب بر اساس ماندهٔ اعلامی" value=<Money value={report.announcedBalance} /> />
          <InfoRow label="اصل طلبِ هنوز بازپرداخت‌نشده (جدا)" value=<Money value={report.unpaidPrincipalTotal} /> tone={theme.danger} />
          <InfoRow label="حساب + اصل طلب − هزینه جدید" value=<Money value={report.balancePlusReceivables} /> strong tone={theme.primary} />
          <InfoRow label="کل اقساط باقی‌مانده تا پایان قراردادها" value=<Money value={report.remainingInstallmentsTotal} /> />
          <InfoRow label="حساب احتمالی اگر همه اقساط مانده برسند" value=<Money value={report.accountIfAllRemainingArrive} /> />
          <ThemedText type="small" themeColor="textSecondary">
            وصول اقساط گذشته/آینده «برآورد» است؛ نقدِ امروز نیست. ماندهٔ اعلامی هنوز با بانک تطبیق نشده و تاریخ دقیق مرجع آن ثبت
            نیست.
          </ThemedText>
        </Card>

        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader title={`پول همین ماه — ${monthName}`} subtitle="بدون دوباره‌شماری" />
          <SummaryTable
            rows={[
              { label: 'ماندهٔ اعلامی حساب (مبنای ثابت)', value: <Money value={report.announcedBalance} />, strong: true },
              { label: 'واریزی ثبت‌شدهٔ اعضا در ماه', value: <Money value={report.depositsThisMonth} /> },
              { label: 'وصول واقعی اقساط با فیش', value: report.collectedWithReceipt === null ? 'ثبت نشده' : <Money value={report.collectedWithReceipt} /> },
              { label: 'وام‌های پرداختی همین ماه', value: <Money value={report.loansDisbursedThisMonth} /> },
              { label: 'اقساط سررسید همین ماه', value: <Money value={report.installmentsDueThisMonth} /> },
              { label: 'هزینه‌های ثبت‌شده', value: <Money value={report.expensesTotal} /> },
              { label: 'قسط ماهانهٔ وام صندوق', value: report.fundLoanInstallmentThisMonth > 0 ? <Money value={report.fundLoanInstallmentThisMonth} /> : '—' },
              { label: 'اصل طلبِ بازپرداخت‌نشده', value: <Money value={report.unpaidPrincipalTotal} /> },
              { label: 'حساب + اصل طلب − هزینه', value: <Money value={report.balancePlusReceivables} /> },
              { label: 'حساب احتمالی اگر همه اقساط مانده برسند (برآورد)', value: <Money value={report.accountIfAllRemainingArrive} />, strong: true },
            ]}
          />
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
  headerButtons: { flexDirection: 'row', width: '100%', gap: Spacing.two, flexWrap: 'wrap' },
  infoRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: 4,
  },
  exportArea: {
    position: 'absolute',
    top: 0,
    left: -10000,
    width: 900,
    backgroundColor: '#ffffff',
    padding: Spacing.four,
    gap: Spacing.two,
  },
});
