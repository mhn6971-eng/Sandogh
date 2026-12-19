/**
 * صفحهٔ «موجودی ماه بعد» — شیت «۰۵-موجودی ماه بعد» اکسل.
 * پول داخل حساب با طلب از وام‌گیرندگان فرق دارد؛ عدد ماه بعد «پیش‌بینی» است، نه وصول قطعی.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountText, AmountField, AppButton, Card, Money, SectionTitle, TextField } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, SummaryTable, useExportRef } from '@/shared/components/pdf-button';
import { SyncButton } from '@/shared/components/sync-button';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import {
  ERA_START,
  perSharePosition,
  perSharePositionFromSummary,
  cashReconciliation,
  fundBalanceReport,
  monthlyReport,
  loanReport,
} from '@/shared/domain/calc';
import { annualReport } from '@/shared/domain/charts';
import { downloadExcel } from '@/shared/utils/excel';
import { useAuth } from '@/shared/domain/auth';
import { confirmDialog } from '@/shared/utils/dialog';
import { useToday } from '@/shared/utils/clock';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { formatRial, normalizeDigits, parseAmount, toFaDigits } from '@/shared/utils/format';
import { alertDialog } from '@/shared/utils/dialog';
import { formatJalaliShort, isoToJalali, JALALI_MONTHS } from '@/shared/utils/jalali';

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
  const todayStr = useToday();
  const t = isoToJalali(todayStr);
  const month = useMemo(() => monthlyReport(data, t.jy, t.jm, todayStr), [data, t.jy, t.jm, todayStr]);
  // هر سهم تا این ماه — منبع واحد: perSharePosition (همان عددهای گزارش اعضا)
  const { totalShares, activeMembers, contrib: perShareContrib, value: perShareValue, netProfit: perShareNetProfit } = useMemo(
    () =>
      user?.role === 'member'
        ? perSharePositionFromSummary(data.fundSummary ?? { totalShares: 0, activeMembers: 0, value: 0, asOf: '' }, data.settings, t.jy, t.jm)
        : perSharePosition(data, t.jy, t.jm, todayStr),
    [data, t.jy, t.jm, todayStr, user?.role],
  );
  // خلاصهٔ صندوق هنوز از حسابدار نرسیده: ارزش و سود نمایش داده نمی‌شود (نه صفر)
  const memberWaiting = user?.role === 'member' && !data.fundSummary;
  // اقساط باقی‌ماندهٔ وام‌ها = اصل + سودِ پرداخت‌نشده
  // معوق امروز — از همان گزارش وام‌ها (ماه و امروز جاری)
  const loansToday = useMemo(() => loanReport(data, t.jy, t.jm, todayStr), [data, t.jy, t.jm, todayStr]);
  // شمار قسط‌های پرداخت‌نشدهٔ وام‌های فعال (مجموع قسط‌های مانده؛ طلب = همین قسط‌ها × مبلغ قسط منهای فیش‌های واقعی)
  const unpaidInstallmentCount = useMemo(
    () => loansToday.rows.reduce((sum, r) => sum + Math.max(0, r.loan.installments - r.loan.paidInstallments), 0),
    [loansToday],
  );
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

        {/* ۱) موجودی پول صندوق */}
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>💰 موجودی صندوق</SectionTitle>
          <InfoRow label="مانده در حساب صندوق" value=<Money value={report.announcedBalance} /> />
          <AppButton
            label={editing ? 'ذخیرهٔ مانده در حساب' : 'ویرایش مانده در حساب'}
            variant="secondary"
            onPress={() => {
              if (editing) {
                const v = parseAmount(normalizeDigits(balanceText));
                if (v === null || v < 0) return;
                confirmDialog(
                  'ذخیرهٔ مانده در حساب',
                  'مانده در حساب صندوق با مبلغ واردشده تغییر کند؟',
                  () => {
                    setAnnouncedBalance(v);
                    setEditing(false);
                  },
                  { confirmLabel: 'ذخیره', destructive: false },
                );
              } else {
                setBalanceText(String(report.announcedBalance));
                setEditing(true);
              }
            }}
          />
          {editing ? (
            <AmountField label="مانده در حساب صندوق (ریال)" value={balanceText} onChangeText={setBalanceText} keyboardType="number-pad" />
          ) : null}
          <InfoRow label="موجودی اقساط دست مردم" value=<Money value={report.remainingInstallmentsTotal} /> />
          <InfoRow label="جمع هزینه‌ها" value=<Money value={report.expensesTotal} /> tone={theme.danger} />
          <InfoRow label="موجودی خالص" value=<Money value={report.netBalance} /> strong tone={theme.primary} />
          <InfoRow label="جمع (حساب + اقساط دست مردم) منهای هزینه" value=<Money value={report.grossBalance} /> strong tone={theme.primary} />
          {/* یادداشت دستی — در هیچ محاسبه‌ای لحاظ نمی‌شود */}
          <ThemedText type="small" themeColor="textSecondary">
            یادداشت: اختلاف با حساب شخصی ۲۴۶٬۸۰۰٬۰۰۰ ریال — بررسی نشده (در محاسبات لحاظ نشده است)
          </ThemedText>
        </Card>

        {/* ۲) وام‌ها و اقساط — جدا از پول حساب */}
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>🏦 وام‌ها و اقساط</SectionTitle>
          <InfoRow label="موجودی وام‌ها (اصل بازپرداخت‌نشده)" value=<Money value={report.unpaidPrincipalTotal} /> />
          <InfoRow label="اقساط باقی‌مانده نزد اعضا (اصل + سود)" value=<Money value={report.remainingInstallmentsTotal} /> />
          <InfoRow label="تعداد اقساط پرداخت‌نشده" value={toFaDigits(unpaidInstallmentCount)} />
          <InfoRow label="معوق تا امروز" value=<Money value={loansToday.overdueTotal} /> tone={theme.danger} />
          <InfoRow label="سود کل قراردادها" value=<Money value={report.totalProfitContracts} /> />
        </Card>

        {/* ۳) سود و واریزی کل هر سهم — جدا */}
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>👤 سود و واریزی کل هر سهم</SectionTitle>
          <InfoRow label="تعداد سهم فعال" value={`${toFaDigits(totalShares)} سهم (${toFaDigits(activeMembers)} عضو)`} />
          <InfoRow label="واریزی کل هر سهم" value=<Money value={perShareContrib} /> strong tone={theme.primary} />
          <InfoRow label="سود کل هر سهم" value={memberWaiting ? 'در انتظار بروزرسانی توسط حسابدار' : <Money value={perShareNetProfit} />} strong tone={theme.primary} />
          <InfoRow label="ارزش هر سهم" value={memberWaiting ? 'در انتظار بروزرسانی توسط حسابدار' : <Money value={perShareValue} />} />
        </Card>

        {/* ۴) گردش ماه جاری */}
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>📅 واریز ماهانه — {JALALI_MONTHS[t.jm - 1]} {toFaDigits(t.jy)}</SectionTitle>
          <InfoRow label="واریز مقرر این ماه" value=<Money value={month.totalDue} /> />
          <InfoRow label="واریزی انجام‌شدهٔ این ماه" value=<Money value={month.totalPaid} /> strong tone={theme.primary} />
          <AppButton label="🔄 تطبیق حساب (مغایرت‌گیری)" variant="ghost" onPress={showReconciliation} />
        </Card>

        <AppButton label="📖 تراکنش‌های صندوق" variant="secondary" onPress={() => router.push('/fund-transactions')} />
        {user?.role !== 'member' ? (
          <AppButton label="🧭 از قلم افتادگی یا اشتباهات" variant="secondary" onPress={() => router.push('/mistakes')} />
        ) : null}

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
            <InfoRow label="پول احتمالیِ آخر ماه بعد" value=<Money value={report.nextMonthExpectedEnd} /> />
            <InfoRow label="حساب احتمالی اگر همهٔ اقساط مانده برسند" value=<Money value={report.accountIfAllRemainingArrive} /> />
            <InfoRow label="سود متناظر اقساط پرداخت‌شده" value=<Money value={report.paidProfitPortionTotal} /> />
            <ThemedText type="small" themeColor="textSecondary">
              «پیش‌بینی» است، نه وصول قطعی. ماندهٔ اعلامی مبنای ثابت است و واریزی/اقساط ماه دوباره به آن اضافه نمی‌شود.
            </ThemedText>
          </Card>
        ) : null}

        {/* خروجی PDF — چهار بخش جدا */}
        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader title="گزارش موجودی صندوق" subtitle={`وضعیت تا ${formatJalaliShort(todayStr)}`} />
          <SectionTitle>موجودی صندوق</SectionTitle>
          <SummaryTable
            rows={[
              { label: 'مانده در حساب صندوق', value: <Money value={report.announcedBalance} /> },
              { label: 'جمع هزینه‌ها', value: <Money value={report.expensesTotal} />, tone: theme.danger },
              { label: 'موجودی خالص', value: <Money value={report.netBalance} />, strong: true },
              { label: 'موجودی اقساط دست مردم', value: <Money value={report.remainingInstallmentsTotal} /> },
              { label: 'جمع (حساب + اقساط دست مردم) منهای هزینه', value: <Money value={report.grossBalance} />, strong: true },
            ]}
          />
          <SectionTitle>وام‌ها و اقساط</SectionTitle>
          <SummaryTable
            rows={[
              { label: 'موجودی وام‌ها (اصل بازپرداخت‌نشده)', value: <Money value={report.unpaidPrincipalTotal} /> },
              { label: 'اقساط باقی‌مانده نزد اعضا (اصل + سود)', value: <Money value={report.remainingInstallmentsTotal} /> },
              { label: 'معوق تا امروز', value: <Money value={loansToday.overdueTotal} />, tone: theme.danger },
              { label: 'سود کل قراردادها', value: <Money value={report.totalProfitContracts} /> },
            ]}
          />
          <SectionTitle>سود و واریزی کل هر سهم</SectionTitle>
          <SummaryTable
            rows={[
              { label: 'تعداد سهم فعال', value: `${toFaDigits(totalShares)} سهم (${toFaDigits(activeMembers)} عضو)` },
              { label: 'واریزی کل هر سهم', value: <Money value={perShareContrib} />, strong: true },
              { label: 'سود کل هر سهم', value: memberWaiting ? 'در انتظار بروزرسانی توسط حسابدار' : <Money value={perShareNetProfit} />, strong: true },
              { label: 'ارزش هر سهم', value: memberWaiting ? 'در انتظار بروزرسانی توسط حسابدار' : <Money value={perShareValue} /> },
            ]}
          />
          <SectionTitle>پیش‌بینی {nextMonthName} (برآورد)</SectionTitle>
          <SummaryTable
            rows={[
              { label: 'واریز + اقساط سررسید', value: <Money value={report.nextMonthDepositsExpected + report.nextMonthInstallmentsDue} /> },
              { label: 'هزینهٔ برنامه‌ای ثبت‌نشده', value: <Money value={report.plannedExpenseNextMonth} /> },
              { label: 'پول احتمالیِ آخر ماه بعد', value: <Money value={report.nextMonthExpectedEnd} /> },
              { label: 'حساب احتمالی اگر همهٔ اقساط مانده برسند', value: <Money value={report.accountIfAllRemainingArrive} />, strong: true },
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
          const jy = isoToJalali(todayStr).jy;
          const annual = annualReport(data, jy);
          const monthsWithDeposit = annual.depositsByMonth.filter((d) => d.value > 0);
          return (
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>📅 گزارش سالانه ({toFaDigits(jy)})</SectionTitle>
              <InfoRow label="واریز تأییدشدهٔ سال" value=<Money value={annual.depositsTotal} /> strong tone={theme.primary} />
              <InfoRow label="واریز در انتظار بررسی" value=<Money value={annual.pendingTotal} /> />
              <InfoRow label="وام پرداخت‌شده (اصل)" value=<Money value={annual.loansDisbursedTotal} /> />
              <InfoRow label="اقساط وصول‌شده" value=<Money value={annual.installmentsCollectedTotal} /> />
              <InfoRow label="هزینه‌ها" value=<Money value={annual.expensesTotal} /> tone={theme.danger} />
              <InfoRow label="اعضا / وام‌های جاری" value={`${toFaDigits(annual.memberCount)} نفر · ${toFaDigits(annual.activeLoanCount)} وام`} />
              <SectionTitle>واریز تأییدشده به تفکیک ماه</SectionTitle>
              {monthsWithDeposit.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">هنوز واریزی تأیید نشده است.</ThemedText>
              ) : (
                monthsWithDeposit.map((d) => <InfoRow key={d.label} label={d.label} value=<Money value={d.value} /> />)
              )}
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
