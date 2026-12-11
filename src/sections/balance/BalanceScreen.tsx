/**
 * صفحهٔ «موجودی ماه بعد» — شیت «۰۵-موجودی ماه بعد» اکسل.
 * پول داخل حساب با طلب از وام‌گیرندگان فرق دارد؛ عدد ماه بعد «پیش‌بینی» است، نه وصول قطعی.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountText, AmountField, AppButton, Card, Money, SectionTitle, TextField } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, useExportRef } from '@/shared/components/pdf-button';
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
import { downloadExcel } from '@/shared/utils/excel';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { formatRial, normalizeDigits, parseAmount, toFaDigits } from '@/shared/utils/format';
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

  const report = useMemo(() => fundBalanceReport(data, ERA_START.year, ERA_START.month), [data]);
  // «داشبورد ماه» — ماه واقعی امروز
  const todayStr = todayISO();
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
  // کل واریزیِ هر سهم تا این ماه = پایه (۹۱۵) + ماهانه (۴۰) × ماه‌های سپری‌شده از آذر — طبق قاعدهٔ صندوق
  const monthsElapsed = Math.max(0, t.jy * 12 + t.jm - (ERA_START.year * 12 + ERA_START.month) + 1);
  const perShareContrib = data.settings.basePerShareUntilAban1405 + data.settings.monthlyRatePerShare * monthsElapsed;
  const perShareProfit = totalShares > 0 ? Math.round(report.totalProfitContracts / totalShares) : 0;
  // اقساط باقی‌ماندهٔ وام‌ها = اصل + سودِ پرداخت‌نشده (بدون ۵۰۰ میلیون — آن را خودِ صاحب صندوق در «مانده» حساب می‌کند)
  const loansGiven = report.remainingInstallmentsTotal;
  const loansGivenProfit = loansGiven - report.unpaidPrincipalTotal;
  const fundTotal = report.announcedBalance + loansGiven;
  const showReconciliation = () => {
    const rec = cashReconciliation(data, todayStr);
    alertDialog(
      '🔄 تطبیق حساب',
      `ماندهٔ اعلامی شما: ${formatRial(rec.announced)} ریال\n\n` +
        `ماندهٔ محاسبه‌شده (مدل «دارایی صندوق»):\n` +
        `• ماندهٔ پایهٔ اعضا (سرمایهٔ اولیه): ${formatRial(rec.openingFromMembers)}\n` +
        `• + واریزی‌های تأییدشده: ${formatRial(rec.depositsConfirmed)}\n` +
        `• + سودِ اقساط پرداخت‌شده تا امروز: ${formatRial(rec.profitPortionPaid)}\n` +
        `• − هزینه‌ها: ${formatRial(rec.expenses)}\n` +
        `• − اقساط بانکِ پرداخت‌شده: ${formatRial(rec.bankPaid)}\n` +
        `• = ماندهٔ محاسبه‌شده: ${formatRial(rec.computed)} ریال\n\n` +
        `مغایرت (اعلامی − محاسبه‌شده): ${formatRial(rec.diff)} ریال\n` +
        `ℹ️ وصول نقدی اقساط با فیش (اطلاعاتی): ${formatRial(rec.collectedWithReceipt)} ریال\n\n` +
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
          <ThemedText type="small" themeColor="textSecondary">
            هر مبلغی که خودتان حساب می‌کنید — از جمله ۵۰۰ میلیون.
          </ThemedText>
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
          <ThemedText type="small" themeColor="textSecondary">
            اصل: {formatRial(report.unpaidPrincipalTotal)} + سود: {formatRial(loansGivenProfit)} — اقساطی که هنوز باید
            برسد؛ بدون ۵۰۰ میلیون (آن را خودتان در «مانده در حساب» حساب می‌کنید).
          </ThemedText>
          <InfoRow label="مجموع (موجودی صندوق)" value=<Money value={fundTotal} /> strong tone={theme.primary} />
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>📅 اقساط ماهانه — {JALALI_MONTHS[t.jm - 1]} {toFaDigits(t.jy)}</SectionTitle>
          <InfoRow label="واریز اعضا (مقررهٔ ماه)" value=<Money value={month.totalDue} /> />
          <InfoRow label="قسط وام‌گیرنده (وصولی ماه)" value=<Money value={monthOnLoanDue} /> />
          <InfoRow label="سود قابل تقسیم بین اعضا" value=<Money value={monthPool} /> strong tone={theme.primary} />
          <InfoRow label="قسط بانک (خروجی)" value=<Money value={monthBankDue} /> tone={theme.danger} />
          {riskTotal > report.announcedBalance ? (
            <ThemedText type="smallBold" themeColor="warning">
              ⚠️ اگر همهٔ اعضا همین ماه تسویه کنند {formatRial(riskTotal)} ریال لازم است — کسری{' '}
              {formatRial(riskTotal - report.announcedBalance)} ریال.
            </ThemedText>
          ) : null}
          <AppButton label="🔄 تطبیق حساب (مغایرت‌گیری)" variant="ghost" onPress={showReconciliation} />
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>👤 هر سهم تا این ماه</SectionTitle>
          <InfoRow label="کل واریزیِ هر سهم" value=<Money value={perShareContrib} /> />
          <ThemedText type="small" themeColor="textSecondary">
            پایهٔ هر سهم {formatRial(data.settings.basePerShareUntilAban1405)} + ماهانهٔ{' '}
            {formatRial(data.settings.monthlyRatePerShare)} به‌ازای هر ماه.
          </ThemedText>
          <InfoRow label="سود هر سهم" value=<Money value={perShareProfit} /> />
          <ThemedText type="small" themeColor="textSecondary">
            ریز هر عضو در «گزارش عضو».
          </ThemedText>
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
          <InfoRow label="پول در حساب‌ها (اعلامی)" value=<Money value={report.announcedBalance} /> />
          <InfoRow label="اقساط باقی‌مانده نزد مردم" value=<Money value={report.remainingInstallmentsTotal} /> />
          <InfoRow label="سود کل قراردادها" value=<Money value={report.totalProfitContracts} /> />
          <InfoRow label="سود متناظر اقساط پرداخت‌شدهٔ اعلامی" value=<Money value={report.paidProfitPortionTotal} /> />
          <InfoRow label="اصل طلبِ بازپرداخت‌نشده" value=<Money value={report.unpaidPrincipalTotal} /> />
          <InfoRow label="جمع هزینه‌ها" value=<Money value={report.expensesTotal} /> />
          <InfoRow label="بدهی باقیماندهٔ وام صندوق" value=<Money value={report.fundLoanRemainingTotal} /> />
          <InfoRow label="حساب + اصل طلب − هزینه" value=<Money value={report.balancePlusReceivables} /> />
          <InfoRow label={`پیش‌بینی ${nextMonthName}: واریز + اقساط`} value=<Money value={report.nextMonthDepositsExpected + report.nextMonthInstallmentsDue} /> />
          <InfoRow label="هزینهٔ برنامه‌ایِ ثبت‌نشده" value=<Money value={report.plannedExpenseNextMonth} /> />
          <InfoRow label="اقساط وام صندوق (ماه بعد)" value={report.fundLoanInstallmentNextMonth > 0 ? <Money value={report.fundLoanInstallmentNextMonth} /> : '—'} />
          <InfoRow label="پول احتمالیِ آخر ماه بعد (پس از هزینه‌ها و اقساط وام صندوق)" value=<Money value={report.nextMonthExpectedEnd} /> />
          <InfoRow label="حساب احتمالی اگر همهٔ اقساط مانده برسند (برآورد)" value=<Money value={report.accountIfAllRemainingArrive} /> />
        </View>

        {/* بازبینی مانده — ثبت تأییدیهٔ ماندهٔ صندوق با تاریخ و مسئول */}
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>🔍 بازبینی مانده</SectionTitle>
          <ThemedText type="small" themeColor="textSecondary">
            با «ثبت تأییدیه»، ماندهٔ فعلی همراه با تاریخ و نام شما ذخیره می‌شود تا مانده در طول زمان قابل
            رهگیری و مقایسه باشد. اعداد بالا (اعلامی، موجودی) مبنای همین بازبینی است.
          </ThemedText>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
