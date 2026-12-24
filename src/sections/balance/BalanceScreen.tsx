/**
 * صفحهٔ «موجودی» — همان شیت «۰۹-موجودی حساب» اکسل: نقد، طلب اقساط، موجودی کل و سود هر سهم.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BankBalanceForm } from '@/shared/components/bank-balance-form';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ExportHeader, PdfButton, SendPdfButton, SummaryTable, useExportRef } from '@/shared/components/pdf-button';
import { ScreenHeader } from '@/shared/components/screen-header';
import { SyncButton } from '@/shared/components/sync-button';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, Money, SectionTitle } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { contractualProfitOf, defaultShareMonth, fundPosition, loanReport, profitOfShares, profitPercent, scheduledPerShareThrough } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { useToday } from '@/shared/utils/clock';
import { formatPercent, formatRial, toFaDigits } from '@/shared/utils/format';
import { formatJalaliShort, isoToJalali, JALALI_MONTHS } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

interface Row {
  label: string;
  value: ReactNode;
  strong?: boolean;
  tone?: string;
}

function InfoRow({ label, value, strong, tone }: Row) {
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

export default function BalanceScreen() {
  const { data } = useApp();
  const { user } = useAuth();
  const theme = useTheme();
  const exportRef = useExportRef();
  const today = useToday();
  const t = isoToJalali(today);
  const [editing, setEditing] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  // ماه منتخب فقط «مقرر هر سهم» را عوض می‌کند (خانهٔ H4 شیت ۰۹)؛ پیش‌فرض: آخرین ماهی که همه واریز کرده‌اند
  const shareMonth = useMemo(() => defaultShareMonth(data, today), [data, today]);
  const [picked, setPicked] = useState<{ y: number; m: number } | null>(null);
  const selY = picked?.y ?? shareMonth.y;
  const selM = picked?.m ?? shareMonth.m;

  const position = useMemo(() => fundPosition(data, today), [data, today]);
  const loans = useMemo(() => loanReport(data, t.jy, t.jm, today), [data, t.jy, t.jm, today]);
  const scheduled = scheduledPerShareThrough(data.settings, selY, selM);
  const skipped = position.skipped.deposits + position.skipped.receipts + position.skipped.expenses;
  const money = (v: number) => <Money value={v} />;

  // سود کل = موجودی کل − واریزی همهٔ اعضا (خانهٔ F5 منهای کل واریزی، شیت ۰۹)؛ فقط حسابدار می‌بیند
  const fundPercent = profitPercent(position.surplus, position.totalDeposits);
  const fundProfitTone = position.surplus < 0 ? theme.danger : theme.success;
  const fundProfitRows: Row[] =
    user?.role === 'accountant'
      ? [
          { label: 'سود کل صندوق', value: money(position.surplus), strong: true, tone: fundProfitTone },
          ...(fundPercent === null ? [] : [{ label: 'درصد سود روی کل واریزی‌ها', value: formatPercent(fundPercent), tone: fundProfitTone }]),
        ]
      : [];

  const mainRows: Row[] = [
    { label: 'موجودی داخل حساب', value: money(position.cash), tone: position.cash < 0 ? theme.danger : undefined },
    { label: 'ماندهٔ اقساط نزد وام‌گیرندگان', value: money(position.receivables) },
    { label: 'موجودی کل صندوق', value: money(position.assets), strong: true, tone: theme.primary },
    ...fundProfitRows,
  ];
  const percent = profitPercent(position.profitPerShare, scheduled);
  const percentTone = percent !== null && percent < 0 ? theme.danger : theme.success;
  /** عضو تک‌سهمی، دوسهمی و … هر کدام چقدر سود کرده‌اند */
  const shareCounts = [...new Set(data.members.filter((m) => m.status === 'active' && m.shares > 0).map((m) => m.shares))].sort((a, b) => a - b);
  const profitRows: Row[] = shareCounts.map((n) => ({
    label: `سود عضو ${n === 1 ? 'تک‌سهمی' : n === 2 ? 'دوسهمی' : `${toFaDigits(n)} سهمی`}`,
    value: money(profitOfShares(position.surplus, position.totalShares, n)),
  }));
  const shareRows: Row[] = [
    { label: 'سود محاسباتی هر سهم', value: money(position.profitPerShare) },
    ...(percent === null ? [] : [{ label: 'درصد سود روی واریزی', value: formatPercent(percent), tone: percentTone }]),
    { label: `مقرر هر سهم تا ${JALALI_MONTHS[selM - 1]} ${toFaDigits(selY)}`, value: money(scheduled) },
    { label: 'کل محاسباتی هر سهم', value: money(scheduled + position.profitPerShare), strong: true, tone: theme.primary },
    ...profitRows,
  ];
  const detailRows: Row[] = [
    { label: position.bankBaseDate ? `ماندهٔ اعلامی بانک در ${formatJalaliShort(position.bankBaseDate)}` : 'ماندهٔ اعلامی بانک', value: money(position.bankBase) },
    { label: '+ واریزهای بعد از آن', value: money(position.depositsAfterBase) },
    { label: '+ وصول اقساط بعد از آن', value: money(position.installmentsAfterBase) },
    { label: '− هزینه‌های بعد از آن', value: money(position.expensesAfterBase) },
    { label: '− وام‌های پرداختی بعد از آن', value: money(position.loansPaidAfterBase) },
    { label: 'کل اصل وام‌ها', value: money(loans.principalTotal) },
    { label: 'کل سود قراردادی وام‌ها', value: money(contractualProfitOf(data)) },
    { label: 'معوق تا امروز', value: money(loans.overdueTotal), tone: loans.overdueTotal > 0 ? theme.danger : undefined },
    { label: 'جمع واریزی اعضا', value: money(position.totalDeposits) },
    { label: 'وام‌ها · اعضا · سهم‌ها', value: `${toFaDigits(loans.rows.length)} · ${toFaDigits(position.activeMembers)} · ${toFaDigits(position.totalShares)}` },
  ];

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="موجودی صندوق" subtitle={`تا ${formatJalaliShort(today)}`}>
          <View style={styles.headerButtons}>
            <SyncButton />
            <PdfButton captureRef={exportRef} label="چاپ / PDF" filename="sandogh-balance.pdf" />
            <SendPdfButton captureRef={exportRef} filename="sandogh-balance.pdf" caption="صندوق شب‌زنده‌داران — موجودی صندوق" />
          </View>
        </ScreenHeader>

        <Card style={{ gap: Spacing.two }}>
          {mainRows.map((r) => <InfoRow key={r.label} {...r} />)}
          {!position.bankBaseDate ? (
            <ThemedText type="small" style={{ color: theme.warning }}>
              ⚠ تاریخ ماندهٔ بانک ثبت نشده؛ تا آن را وارد نکنید، واریز و وصول تازه به موجودی اضافه نمی‌شود.
            </ThemedText>
          ) : null}
          {position.plannedLoanCount > 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {toFaDigits(position.plannedLoanCount)} وام برنامه‌ریزی‌شده ({formatRial(position.plannedLoanPrincipal)}) در این عددها نیست.
            </ThemedText>
          ) : null}
          {skipped > 0 ? (
            <ThemedText type="small" style={{ color: theme.warning }}>
              ⚠ {toFaDigits(skipped)} ردیف تاریخ یا شمارهٔ رسید ندارد و در موجودی حساب نیامده است.
            </ThemedText>
          ) : null}
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>هر سهم</SectionTitle>
          {shareRows.map((r) => <InfoRow key={r.label} {...r} />)}
        </Card>

        <AppButton label={showDetails ? 'بستن جزئیات' : 'جزئیات محاسبه'} variant="secondary" onPress={() => setShowDetails((v) => !v)} />
        {showDetails ? (
          <Card style={{ gap: Spacing.two }}>
            {detailRows.map((r) => <InfoRow key={r.label} {...r} />)}
            <ThemedText type="smallBold">مقرر هر سهم تا کدام ماه؟</ThemedText>
            <MonthYearPicker year={selY} month={selM} onChange={(y, m) => setPicked({ y, m })} />
          </Card>
        ) : null}

        {user?.role === 'accountant' ? (
          <AppButton label={editing ? 'بستن' : 'ویرایش ماندهٔ بانک'} variant="ghost" onPress={() => setEditing((v) => !v)} />
        ) : null}
        {editing ? (
          <Card>
            <BankBalanceForm onSaved={() => setEditing(false)} />
          </Card>
        ) : null}

        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader title="موجودی صندوق" subtitle={`تا ${formatJalaliShort(today)}`} />
          <SummaryTable rows={mainRows} />
          <SectionTitle>هر سهم</SectionTitle>
          <SummaryTable rows={shareRows} />
          <SectionTitle>جزئیات محاسبه</SectionTitle>
          <SummaryTable rows={detailRows} />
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
  header: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: Spacing.two },
  headerButtons: { flexDirection: 'row', width: '100%', gap: Spacing.two, flexWrap: 'wrap' },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: 4,
  },
  exportArea: {
    position: 'absolute',
    top: 0,
    left: -10000,
    width: 1120,
    backgroundColor: '#ffffff',
    padding: Spacing.four,
    gap: Spacing.two,
  },
});
