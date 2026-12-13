/**
 * صفحهٔ «موجودی ماه بعد» — شیت «۰۵-موجودی ماه بعد» اکسل.
 * پول داخل حساب با طلب از وام‌گیرندگان فرق دارد؛ عدد ماه بعد «پیش‌بینی» است، نه وصول قطعی.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountText, AmountField, AppButton, Card, Money, SectionTitle, TextField } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, SummaryTable, useExportRef } from '@/shared/components/pdf-button';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { SyncButton } from '@/shared/components/sync-button';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import {
  ERA_START,
  cashReconciliation,
  fundBalanceReport,
  fundLoanDueInMonth,
  memberSettlement,
  monthlyProfitPool,
  monthlyReport,
  onLoanDueInMonth,
} from '@/shared/domain/calc';
import { annualReport } from '@/shared/domain/charts';
import { fundLedger, groupLedgerByMonth, type FundLedgerReport } from '@/shared/domain/ledger';
import { downloadExcel } from '@/shared/utils/excel';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { formatNumber, formatRial, normalizeDigits, parseAmount, toFaDigits } from '@/shared/utils/format';
import { alertDialog } from '@/shared/utils/dialog';
import { formatJalaliShort, isoToJalali, JALALI_MONTHS, todayISO } from '@/shared/utils/jalali';

function InfoRow({ label, value, strong, tone }: { label: string; value: ReactNode; strong?: boolean; tone?: string }) {
  return (
    <View style={styles.infoRow}>
      <ThemedText type={strong ? 'smallBold' : 'small'} themeColor={strong ? 'text' : 'textSecondary'}>
        {label}
      </ThemedText>
      <ThemedText type="smallBold" style={tone ? { color: tone } : undefined}>
        {typeof value === 'string' ? <AmountText text={value} /> : value}
      </ThemedText>
    </View>
  );
}

export default function BalanceScreen() {
  const { data, setAnnouncedBalance, setPlannedExpense, addBalanceReview } = useApp();
  const { user } = useAuth();
  const [reviewNote, setReviewNote] = useState('');
  const theme = useTheme();
  const exportRef = useExportRef();
  const [editing, setEditing] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [balanceText, setBalanceText] = useState('');
  const [editingPlanned, setEditingPlanned] = useState(false);
  const [plannedText, setPlannedText] = useState('');
  const [ledgerOpen, setLedgerOpen] = useState(false);

  const report = useMemo(() => fundBalanceReport(data, ERA_START.year, ERA_START.month), [data]);
  // «داشبورد ماه» — ماه واقعی امروز
  const todayStr = todayISO();
  const fundTx: FundLedgerReport = useMemo(() => fundLedger(data, todayStr), [data, todayStr]);
  // انتخاب ماه تراکنش‌ها: null = همهٔ ماه‌ها؛ در غیر این صورت فقط همان ماه
  const fundTxGroups = useMemo(() => groupLedgerByMonth(fundTx.rows), [fundTx]);
  const [txYear, setTxYear] = useState<number>(() => fundTxGroups[fundTxGroups.length - 1]?.year ?? ERA_START.year);
  const [txMonth, setTxMonth] = useState<number>(() => fundTxGroups[fundTxGroups.length - 1]?.month ?? ERA_START.month);
  const [txOnlyMonth, setTxOnlyMonth] = useState<boolean>(false);
  const shownFundGroups = txOnlyMonth ? fundTxGroups.filter((g) => g.year === txYear && g.month === txMonth) : fundTxGroups;
  const shownFundRows = shownFundGroups.flatMap((g) => g.rows);
  const t = isoToJalali(todayStr);
  const month = useMemo(() => monthlyReport(data, t.jy, t.jm, todayStr), [data, t.jy, t.jm, todayStr]);
  const monthPool = monthlyProfitPool(data.settings, t.jy, t.jm);
  const monthBankDue = fundLoanDueInMonth(data.settings, t.jy, t.jm);
  const monthOnLoanDue = onLoanDueInMonth(data.settings, t.jy, t.jm);
  const riskTotal = useMemo(() => {
    let sum = 0;
    for (const m of data.members) {
      if ((m.status ?? 'active') !== 'active') continue;
      const st = memberSettlement(data, m.id, t.jy, t.jm, todayStr);
      if (st) sum += st.netPayout;
    }
    return sum;
  }, [data, t.jy, t.jm, todayStr]);
  const totalShares = data.members.reduce((s2, m) => s2 + m.shares, 0);
  // کل واریزیِ هر سهم تا این ماه = پایه (۹۵٬۵۰۰) + ماهانه (۴٬۰۰۰) × ماه‌های پس از آذر (آذر = صفر) — طبق قاعدهٔ صندوق
  const monthsSinceAzar = Math.max(0, t.jy * 12 + t.jm - (ERA_START.year * 12 + ERA_START.month));
  const perShareBase = data.settings.basePerShareUntilAban1405 + data.settings.monthlyRatePerShare;
  const perShareContrib = perShareBase + data.settings.monthlyRatePerShare * monthsSinceAzar;
  // ارزش هر سهم = (موجودی حساب + طلب اقساط باقی‌مانده) ÷ تعداد سهم — بدون کسر هزینه‌ها
  const perShareValue = totalShares > 0 ? Math.round((report.announcedBalance + report.remainingInstallmentsTotal) / totalShares) : 0;
  // سود هر سهم = ارزش هر سهم − کل واریزی هر سهم
  const perShareNetProfit = perShareValue - perShareContrib;
  const activeMembers = data.members.filter((m) => m.status === 'active').length;
  /** ریال → نمایش به تومان (با جداکنندهٔ هزارگان) */
  const toman = (rial: number) => `${formatNumber(Math.round(rial / 10))} تومان`;
  // اقساط باقی‌ماندهٔ وام‌ها = اصل + سودِ پرداخت‌نشده
  const loansGiven = report.remainingInstallmentsTotal;
  const fundTotal = report.announcedBalance + loansGiven;
  const showReconciliation = () => {
    const rec = cashReconciliation(data, todayStr);
    alertDialog(
      '🔄 تطبیق حساب',
      `ماندهٔ اعلامی شما: ${formatRial(rec.announced)}\n\n` +
        `ماندهٔ محاسبه‌شده (مدل «دارایی صندوق»):\n` +
        `• ماندهٔ پایهٔ اعضا (سرمایهٔ اولیه): ${formatRial(rec.openingFromMembers)}\n` +
        `• + واریزی‌های تأییدشده: ${formatRial(rec.depositsConfirmed)}\n` +
        `• + سودِ اقساط پرداخت‌شده تا امروز: ${formatRial(rec.profitPortionPaid)}\n` +
        `• − هزینه‌ها: ${formatRial(rec.expenses)}\n` +
        `• − اقساط بانکِ پرداخت‌شده: ${formatRial(rec.bankPaid)}\n` +
        `• = ماندهٔ محاسبه‌شده: ${formatRial(rec.computed)}\n\n` +
        `مغایرت (اعلامی − محاسبه‌شده): ${formatRial(rec.diff)}\n` +
        `ℹ️ وصول نقدی اقساط با فیش (اطلاعاتی): ${formatRial(rec.collectedWithReceipt)}\n\n` +
        (rec.diff === 0
          ? '✅ حساب‌ها می‌خواند.'
          : 'طبق انتخاب شما، وام‌های داده‌شده جز دارایی صندوق‌اند و از مانده کم نمی‌شوند؛ اصل قسط‌های برگشتی تبدیل دارایی است و فقط سودشان اضافه می‌شود. اگر باز هم تفاوت ماند، مواردی خارج از ثبتِ برنامه دخیل‌اند (مثل ماندهٔ اولیهٔ بانک یا تسویه‌های نقدی ثبت‌نشده).'),
    );
  };
  const nextMonthName = JALALI_MONTHS[ERA_START.month]; // ماه بعد آذر = دی

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader
          title="جمع‌بندی صندوق"
          subtitle="فقط اعداد مهم — پول حساب، وام‌ها و سود"
        >
          <View style={styles.headerButtons}>
            <SyncButton />
            <PdfButton captureRef={exportRef} filename="sandogh-balance.pdf" />
            <SendPdfButton captureRef={exportRef} filename="sandogh-balance.pdf" />
          </View>
        </ScreenHeader>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>💰 موجودی صندوق</SectionTitle>
          <InfoRow label="مانده در حساب صندوق" value=<Money value={report.announcedBalance} /> />
          <AppButton
            label={editing ? 'ذخیرهٔ مانده در حساب' : 'ویرایش مانده در حساب'}
            variant="secondary"
            onPress={() => {
              if (editing) {
                const v = parseAmount(normalizeDigits(balanceText));
                if (v !== null && v >= 0) setAnnouncedBalance(v);
                setEditing(false);
              } else {
                setBalanceText(String(report.announcedBalance));
                setEditing(true);
              }
            }}
          />
          {editing ? (
            <AmountField label="مانده در حساب صندوق (ریال)" value={balanceText} onChangeText={setBalanceText} keyboardType="number-pad" />
          ) : null}
          <InfoRow label="وام‌های داده‌شده (اصل + سود)" value=<Money value={loansGiven} /> />
          <InfoRow label="مجموع (موجودی صندوق)" value=<Money value={fundTotal} /> strong tone={theme.primary} />
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>📅 اقساط ماهانه — {JALALI_MONTHS[t.jm - 1]} {toFaDigits(t.jy)}</SectionTitle>
          <InfoRow label="واریز اعضا (مقررهٔ ماه)" value=<Money value={month.totalDue} /> />
          <InfoRow label="قسط وام‌گیرنده (وصولی ماه)" value=<Money value={monthOnLoanDue} /> />
          <InfoRow label="سود قابل تقسیم بین اعضا" value=<Money value={monthPool} /> strong tone={theme.primary} />
          <InfoRow label="قسط بانک (خروجی)" value=<Money value={monthBankDue} /> tone={theme.danger} />
          {riskTotal > report.announcedBalance ? (
            <InfoRow label="کسری تا ماندهٔ اعلامی" value=<Money value={riskTotal - report.announcedBalance} /> tone={theme.danger} />
          ) : null}
          <AppButton label="🔄 تطبیق حساب (مغایرت‌گیری)" variant="ghost" onPress={showReconciliation} />
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>👤 هر سهم تا این ماه</SectionTitle>
          <InfoRow label="تعداد سهم فعال" value={`${toFaDigits(totalShares)} سهم (${toFaDigits(activeMembers)} عضو)`} />
          <InfoRow label="واریزی هر سهم" value={toman(perShareContrib)} strong tone={theme.primary} />
          <InfoRow label="ارزش هر سهم" value={toman(perShareValue)} />
          <InfoRow label="سود هر سهم" value={toman(perShareNetProfit)} strong tone={theme.primary} />
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>📖 لیست تراکنش‌های موجودی کل</SectionTitle>
          <ThemedText type="small" themeColor="textSecondary">
            همهٔ واریزها، سود اقساط وصول‌شده، هزینه‌ها و اقساط بانک — با جزئیات و اثر هر ردیف در «موجودی کل» (طبق مدل «دارایی صندوق»).
          </ThemedText>
          <InfoRow label="موجودی کل (آخرین ردیف دفتر)" value=<Money value={fundTx.balance} /> strong tone={theme.primary} />
          <AppButton label="📖 مشاهدهٔ همهٔ تراکنش‌ها (با جزئیات)" variant="secondary" onPress={() => setLedgerOpen(true)} />
          <AppButton
            label="📊 خروجی اکسل تراکنش‌ها"
            variant="ghost"
            onPress={() =>
              downloadExcel('sandogh-fund-ledger', [
                {
                  title: 'تراکنش‌های موجودی کل صندوق',
                  headers: ['تاریخ', 'شرح', 'مبلغ (ریال)', 'اثر در موجودی (ریال)', 'مانده (ریال)', 'وضعیت'],
                  rows: shownFundRows.map((r) => [r.dateLabel, r.label, String(r.amount), String(r.balanceDelta), String(r.balanceAfter), r.status]),
                },
              ])
            }
          />
        </Card>

        <AppButton
          label={showDetails ? '🔍 بستن جزئیات بیشتر' : '🔍 جزئیات بیشتر (اختیاری)'}
          variant="ghost"
          onPress={() => setShowDetails((v) => !v)}
        />
        {showDetails ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>جزئیات — ماه بعد ({nextMonthName}) و برآوردها</SectionTitle>
            <InfoRow label="واریز اعضا (انتظار ماه بعد)" value=<Money value={report.nextMonthDepositsExpected} /> />
            <InfoRow label="اقساط وام (سررسید ماه بعد)" value=<Money value={report.nextMonthInstallmentsDue} /> />
            <InfoRow label="هزینهٔ برنامه‌ایِ ثبت‌نشده (خانهٔ زرد)" value=<Money value={report.plannedExpenseNextMonth} /> />
            <AppButton
              label={editingPlanned ? 'ذخیرهٔ هزینهٔ برنامه‌ای' : 'ویرایش هزینهٔ برنامه‌ای'}
              variant="secondary"
              onPress={() => {
                if (editingPlanned) {
                  const v = parseAmount(normalizeDigits(plannedText));
                  if (v !== null && v >= 0) setPlannedExpense(v);
                  setEditingPlanned(false);
                } else {
                  setPlannedText(String(report.plannedExpenseNextMonth));
                  setEditingPlanned(true);
                }
              }}
            />
            {editingPlanned ? (
              <AmountField
                label="هزینهٔ برنامه‌ایِ ماه بعد (ریال)"
                value={plannedText}
                onChangeText={setPlannedText}
                keyboardType="number-pad"
              />
            ) : null}
            <InfoRow label="اقساط وام صندوق (ماهانه)" value={report.fundLoanInstallmentNextMonth > 0 ? <Money value={report.fundLoanInstallmentNextMonth} /> : '—'} />
            <InfoRow label="پول احتمالیِ آخر ماه بعد" value=<Money value={report.nextMonthExpectedEnd} /> />
            <InfoRow label="حساب احتمالی اگر همهٔ اقساط مانده برسند" value=<Money value={report.accountIfAllRemainingArrive} /> />
            <InfoRow label="جمع هزینه‌های ثبت‌شده" value=<Money value={report.expensesTotal} /> />
            <InfoRow label="بدهی باقیماندهٔ وام صندوق" value=<Money value={report.fundLoanRemainingTotal} /> tone={theme.danger} />
            <InfoRow label="سود متناظر اقساط پرداخت‌شده" value=<Money value={report.paidProfitPortionTotal} /> />
            <InfoRow label="اصل طلبِ بازپرداخت‌نشده" value=<Money value={report.unpaidPrincipalTotal} /> />
            <ThemedText type="small" themeColor="textSecondary">
              «پیش‌بینی» است، نه وصول قطعی. ماندهٔ اعلامی مبنای ثابت است و واریزی/اقساط ماه دوباره به آن اضافه نمی‌شود.
            </ThemedText>
          </Card>
        ) : null}

        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader title="موجودی ماه بعد" subtitle="پول حساب با طلب از وام‌گیرندگان فرق دارد" />
          <SummaryTable
            rows={[
              { label: 'پول در حساب‌ها (اعلامی)', value: <Money value={report.announcedBalance} /> },
              { label: 'اقساط باقی‌مانده نزد مردم', value: <Money value={report.remainingInstallmentsTotal} /> },
              { label: 'سود کل قراردادها', value: <Money value={report.totalProfitContracts} /> },
              { label: 'سود متناظر اقساط پرداخت‌شدهٔ اعلامی', value: <Money value={report.paidProfitPortionTotal} /> },
              { label: 'اصل طلبِ بازپرداخت‌نشده', value: <Money value={report.unpaidPrincipalTotal} /> },
              { label: 'جمع هزینه‌ها', value: <Money value={report.expensesTotal} /> },
              { label: 'بدهی باقیماندهٔ وام صندوق', value: <Money value={report.fundLoanRemainingTotal} />, tone: theme.danger },
              { label: 'حساب + اصل طلب − هزینه', value: <Money value={report.balancePlusReceivables} />, strong: true },
              { label: `پیش‌بینی ${nextMonthName}: واریز + اقساط`, value: <Money value={report.nextMonthDepositsExpected + report.nextMonthInstallmentsDue} /> },
              { label: 'هزینهٔ برنامه‌ایِ ثبت‌نشده', value: <Money value={report.plannedExpenseNextMonth} /> },
              { label: 'اقساط وام صندوق (ماه بعد)', value: report.fundLoanInstallmentNextMonth > 0 ? <Money value={report.fundLoanInstallmentNextMonth} /> : '—' },
              { label: 'پول احتمالیِ آخر ماه بعد (پس از هزینه‌ها و اقساط وام صندوق)', value: <Money value={report.nextMonthExpectedEnd} /> },
              { label: 'حساب احتمالی اگر همهٔ اقساط مانده برسند (برآورد)', value: <Money value={report.accountIfAllRemainingArrive} />, strong: true },
            ]}
          />
        </View>

        {/* بازبینی مانده — ثبت تأییدیهٔ ماندهٔ صندوق با تاریخ و مسئول */}
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>🔍 بازبینی مانده</SectionTitle>
          <TextField label="یادداشت بازبینی (اختیاری)" value={reviewNote} onChangeText={setReviewNote} placeholder="مثلاً تطبیق با فیش بانکی" />
          <AppButton
            label="✓ ثبت تأییدیهٔ مانده"
            onPress={() => {
              addBalanceReview({
                year: ERA_START.year,
                month: ERA_START.month,
                netBalance: report.netBalance,
                grossBalance: report.grossBalance,
                by: user?.username ?? 'نامشخص',
                note: reviewNote,
              });
              setReviewNote('');
            }}
          />
          {data.balanceReviews.length > 0 ? (
            <>
              <SectionTitle>تأییدیه‌های ثبت‌شده ({toFaDigits(data.balanceReviews.length)})</SectionTitle>
              {data.balanceReviews.slice(0, 8).map((r) => (
                <View key={r.id} style={styles.reviewRow}>
                  <ThemedText type="small" themeColor="textSecondary" style={{ width: '26%' }}>
                    {formatJalaliShort(r.at.slice(0, 10))} — {r.by}
                  </ThemedText>
                  <ThemedText type="small" style={{ width: '34%' }}>
                    {JALALI_MONTHS[r.month - 1]} {toFaDigits(r.year)}
                  </ThemedText>
                  <ThemedText type="small" style={{ width: '40%' }}>
                    موجودی: <Money value={r.grossBalance} />
                  </ThemedText>
                  {r.note ? (
                    <ThemedText type="small" themeColor="textSecondary" style={{ width: '100%' }}>
                      {r.note}
                    </ThemedText>
                  ) : null}
                </View>
              ))}
            </>
          ) : null}
        </Card>

        {/* گزارش سالانهٔ گردش صندوق */}
        {(() => {
          const jy = isoToJalali(todayISO()).jy;
          const annual = annualReport(data, jy);
          return (
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>📅 گزارش سالانهٔ گردش صندوق ({toFaDigits(jy)})</SectionTitle>
              <ThemedText type="small" themeColor="textSecondary">
                گردشِ سال جاری شمسی — فقط مقادیر ثبت‌شده؛ سود تعلق‌گرفته در «گزارش عضو» هر عضو جدا نشان داده می‌شود.
              </ThemedText>
              <InfoRow label="واریزهای تأییدشدهٔ سال" value=<Money value={annual.depositsTotal} /> strong />
              <InfoRow label="واریزهای در انتظار بررسی" value=<Money value={annual.pendingTotal} /> />
              <InfoRow label="وام‌های پرداخت‌شدهٔ سال (اصل)" value=<Money value={annual.loansDisbursedTotal} /> />
              <InfoRow label="اقساط وصول‌شدهٔ سال (فیش‌دار)" value=<Money value={annual.installmentsCollectedTotal} /> />
              <InfoRow label="هزینه‌های ثبت‌شدهٔ سال" value=<Money value={annual.expensesTotal} /> />
              <InfoRow label="اعضا / وام‌های جاری" value={`${toFaDigits(annual.memberCount)} نفر · ${toFaDigits(annual.activeLoanCount)} وام`} />
              <AppButton
                label="📊 خروجی اکسل گزارش سالانه"
                variant="secondary"
                onPress={() =>
                  downloadExcel(`sandogh-annual-${jy}`, [
                    {
                      title: `گزارش سالانه ${jy}`,
                      headers: ['ماه', 'واریز تأییدشده (ریال)'],
                      rows: annual.depositsByMonth.map((d) => [d.label, String(d.value)]),
                    },
                    {
                      title: 'خلاصه',
                      headers: ['شرح', 'مبلغ (ریال)'],
                      rows: [
                        ['واریزهای تأییدشده', String(annual.depositsTotal)],
                        ['واریزهای در انتظار', String(annual.pendingTotal)],
                        ['وام‌های پرداخت‌شده', String(annual.loansDisbursedTotal)],
                        ['اقساط وصول‌شده', String(annual.installmentsCollectedTotal)],
                        ['هزینه‌ها', String(annual.expensesTotal)],
                      ],
                    },
                  ])
                }
              />
            </Card>
          );
        })()}
      </ScrollView>

      {/* همهٔ تراکنش‌های موجودی کل — با جزئیات */}
      <Modal visible={ledgerOpen} animationType="slide" onRequestClose={() => setLedgerOpen(false)}>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={styles.modalHeader}>
            <ThemedText type="subtitle">تراکنش‌های موجودی کل</ThemedText>
            <AppButton label="بستن" variant="ghost" onPress={() => setLedgerOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.one }}>
            <View style={{ gap: Spacing.one, paddingBottom: Spacing.one }}>
              <MonthYearPicker
                year={txYear}
                month={txMonth}
                onChange={(y, m) => {
                  setTxYear(y);
                  setTxMonth(m);
                  setTxOnlyMonth(true);
                }}
              />
              <AppButton
                label={txOnlyMonth ? `↩ نمایش همهٔ ماه‌ها` : `🔎 فقط ${JALALI_MONTHS[txMonth - 1]} ${toFaDigits(txYear)}`}
                variant={txOnlyMonth ? 'secondary' : 'ghost'}
                onPress={() => setTxOnlyMonth((v) => !v)}
              />
            </View>
            {shownFundGroups.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center', paddingVertical: Spacing.four }}>
                تراکنشی برای {JALALI_MONTHS[txMonth - 1]} {toFaDigits(txYear)} ثبت نشده است.
              </ThemedText>
            ) : null}
            {shownFundGroups.map((g) => {
              const delta = g.rows.reduce((s, r) => s + r.balanceDelta, 0);
              return (
                <View key={`m-${g.year}-${g.month}`}>
                  <View style={[styles.ledgerMonth, { backgroundColor: theme.backgroundSelected }]}>
                    <ThemedText type="smallBold" style={{ width: '100%' }}>
                      {JALALI_MONTHS[g.month - 1]} {toFaDigits(g.year)} — {toFaDigits(g.rows.length)} ردیف · خالص:{' '}
                      {delta >= 0 ? '+' : '−'} {formatRial(Math.abs(delta))} · ماندهٔ پایان ماه: {formatRial(g.rows[g.rows.length - 1].balanceAfter)}
                    </ThemedText>
                  </View>
                  {g.rows.map((r, i) => (
                    <View key={`${r.dateLabel}-${r.kind}-${i}`} style={styles.ledgerRow}>
                      <ThemedText type="small" themeColor="textSecondary" style={{ width: '22%' }}>
                        {r.dateLabel}
                      </ThemedText>
                      <ThemedText type="small" style={{ width: '48%' }}>
                        {r.label}
                      </ThemedText>
                      <ThemedText type="small" style={{ width: '26%', textAlign: 'left', color: r.balanceDelta > 0 ? theme.primary : r.balanceDelta < 0 ? theme.danger : theme.textSecondary }}>
                        {r.balanceDelta !== 0 ? `${r.balanceDelta > 0 ? '+' : '−'} ` : ''}
                        {formatRial(r.amount)}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" style={{ width: '100%', textAlign: 'left' }}>
                        مانده: {formatRial(r.balanceAfter)} — {r.status}
                      </ThemedText>
                    </View>
                  ))}
                </View>
              );
            })}
            <View style={{ marginTop: Spacing.two, gap: Spacing.one }}>
              <InfoRow label="ماندهٔ اولیه (پایهٔ اعضا)" value=<Money value={fundTx.totals.opening} /> />
              <InfoRow label="واریزهای تأییدشده" value=<Money value={fundTx.totals.deposits} /> />
              <InfoRow label="سودِ اقساط وصول‌شده" value=<Money value={fundTx.totals.profitCollected} /> />
              <InfoRow label="هزینه‌ها" value=<Money value={fundTx.totals.expenses} /> tone={theme.danger} />
              <InfoRow label="اقساط بانکِ پرداخت‌شده" value=<Money value={fundTx.totals.bankPaid} /> tone={theme.danger} />
              <InfoRow label="موجودی کل" value=<Money value={fundTx.balance} /> strong tone={theme.primary} />
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    gap: Spacing.two,
  },
  ledgerMonth: {
    flexDirection: 'row-reverse',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: 8,
    marginTop: Spacing.two,
  },
  ledgerRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: Spacing.one,
    paddingVertical: Spacing.one,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(127,127,127,0.2)',
    alignItems: 'flex-start',
  },
  reviewRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: Spacing.one,
    paddingVertical: Spacing.one,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(127,127,127,0.2)',
    alignItems: 'flex-start',
  },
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
