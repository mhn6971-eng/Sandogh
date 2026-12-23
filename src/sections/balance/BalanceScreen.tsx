/**
 * صفحهٔ «موجودی ماه بعد» — شیت «۰۵-موجودی ماه بعد» اکسل.
 * پول داخل حساب با طلب از وام‌گیرندگان فرق دارد؛ عدد ماه بعد «پیش‌بینی» است، نه وصول قطعی.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BankBalanceForm } from '@/shared/components/bank-balance-form';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountText, AmountField, AppButton, Card, Money, SectionTitle, TextField } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, SummaryTable, useExportRef } from '@/shared/components/pdf-button';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { SyncButton } from '@/shared/components/sync-button';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import {
  fundPosition,
  perSharePosition,
  perSharePositionFromSummary,
  ERA_START,
  compareYearMonth,
  fundBalanceReport,
  monthlyReport,
  loanReport,
} from '@/shared/domain/calc';
import { annualReport } from '@/shared/domain/charts';
import { downloadExcel } from '@/shared/utils/excel';
import { useAuth } from '@/shared/domain/auth';
import { useToday } from '@/shared/utils/clock';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { formatRial, normalizeDigits, parseAmount, toFaDigits } from '@/shared/utils/format';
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
  const { data, setPlannedExpense, addBalanceReview } = useApp();
  const { user } = useAuth();
  const [reviewNote, setReviewNote] = useState('');
  const theme = useTheme();
  const exportRef = useExportRef();
  const [editing, setEditing] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [editingPlanned, setEditingPlanned] = useState(false);
  const [plannedText, setPlannedText] = useState('');
  // «داشبورد ماه» — ماه واقعی امروز
  const todayStr = useToday();
  const t = isoToJalali(todayStr);
  const report = useMemo(() => fundBalanceReport(data, t.jy, t.jm, todayStr), [data, t.jy, t.jm, todayStr]);
  const position = useMemo(() => fundPosition(data, todayStr), [data, todayStr]);
  const skippedCount = position.skipped.deposits + position.skipped.receipts + position.skipped.expenses;
  const cashRows: { label: string; value: number; strong?: boolean; minus?: boolean }[] = [
    { label: position.bankBaseDate ? `ماندهٔ بانک در ${formatJalaliShort(position.bankBaseDate)}` : 'ماندهٔ بانک (بدون تاریخ مبنا)', value: position.bankBase },
    ...(position.bankBaseDate
      ? [
          { label: '+ واریزهای تأییدشدهٔ پس از تاریخ مبنا', value: position.depositsAfterBase },
          { label: '+ وصول اقساط پس از تاریخ مبنا', value: position.installmentsAfterBase },
          { label: '− هزینه‌های پس از تاریخ مبنا', value: position.expensesAfterBase, minus: true },
          { label: '− اصل وام‌های پرداخت‌شدهٔ پس از تاریخ مبنا', value: position.loansPaidAfterBase, minus: true },
        ]
      : []),
    { label: 'موجودی داخل حساب صندوق', value: position.cash, strong: true },
    { label: 'طلب اقساط از وام‌گیرندگان', value: position.receivables },
    { label: 'دارایی محاسباتی (نقد + طلب اقساط)', value: position.assets, strong: true },
  ];
  // ماه منتخب سهم — فقط «مقرر تجمعی» و واریزی همان ماه را عوض می‌کند؛ نقد، طلب و سود همیشه تا امروزند
  const [picked, setPicked] = useState<{ y: number; m: number } | null>(null);
  const beforeEra = compareYearMonth(t.jy, t.jm, ERA_START.year, ERA_START.month) < 0;
  const selY = picked?.y ?? (beforeEra ? ERA_START.year : t.jy);
  const selM = picked?.m ?? (beforeEra ? ERA_START.month : t.jm);
  const month = useMemo(() => monthlyReport(data, selY, selM, todayStr), [data, selY, selM, todayStr]);
  const yearPaid = useMemo(() => data.payments.filter((p) => p.year === selY && p.review === 'confirmed').reduce((s, p) => s + p.amount, 0), [data.payments, selY]);
  // هر سهم تا این ماه — منبع واحد: perSharePosition (همان عددهای گزارش اعضا)
  const { totalShares, activeMembers, contrib: perShareContrib, value: perShareValue, netProfit: perShareNetProfit } = useMemo(
    () =>
      user?.role === 'member'
        ? perSharePositionFromSummary(data.fundSummary ?? { totalShares: 0, activeMembers: 0, value: 0, asOf: '' }, data.settings, selY, selM)
        : perSharePosition(data, selY, selM, todayStr),
    [data, selY, selM, todayStr, user?.role],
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
  const nextMonthName = JALALI_MONTHS[t.jm % 12];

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
          {cashRows.map((r) => (
            <InfoRow key={r.label} label={r.label} value=<Money value={r.value} /> strong={r.strong} tone={r.strong ? theme.primary : r.minus ? theme.danger : undefined} />
          ))}
          <ThemedText type="small" themeColor="textSecondary">
            طلب اقساط هنوز پول نقد نیست.{' '}
            {data.settings.bankReconciled ? 'ماندهٔ بانک با صورت‌حساب تطبیق شده است.' : 'ماندهٔ بانک «اعلامی» است و هنوز با صورت‌حساب تطبیق نشده.'}
          </ThemedText>
          {!position.bankBaseDate ? (
            <ThemedText type="small" style={{ color: theme.warning }}>
              ⚠ تاریخ مبنای ماندهٔ بانک ثبت نشده؛ تا آن را وارد نکنید، واریز و وصول تازه خودکار به نقد اضافه نمی‌شود.
            </ThemedText>
          ) : null}
          {position.plannedLoanCount > 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {toFaDigits(position.plannedLoanCount)} وام برنامه‌ریزی‌شده به مبلغ {formatRial(position.plannedLoanPrincipal)} هنوز پرداخت نشده و در این عددها نیست.
            </ThemedText>
          ) : null}
          {skippedCount > 0 ? (
            <ThemedText type="small" style={{ color: theme.warning }}>
              ⚠ {toFaDigits(skippedCount)} ردیف به‌خاطر نبود تاریخ یا سند در نقد نیامده است: {toFaDigits(position.skipped.deposits)} واریز،{' '}
              {toFaDigits(position.skipped.receipts)} وصول و {toFaDigits(position.skipped.expenses)} هزینه.
            </ThemedText>
          ) : null}
          {user?.role === 'accountant' ? (
            <AppButton label={editing ? 'بستن فرم ماندهٔ بانک' : 'ویرایش ماندهٔ بانک و تاریخ مبنا'} variant="secondary" onPress={() => setEditing((v) => !v)} />
          ) : null}
          {editing ? <BankBalanceForm onSaved={() => setEditing(false)} /> : null}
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
          <SectionTitle>👤 مقرر و سود هر سهم</SectionTitle>
          <MonthYearPicker year={selY} month={selM} onChange={(y, m) => setPicked({ y, m })} />
          <InfoRow label="تعداد سهم فعال" value={`${toFaDigits(totalShares)} سهم (${toFaDigits(activeMembers)} عضو)`} />
          <InfoRow label={`مقرر تجمعی هر سهم تا ${JALALI_MONTHS[selM - 1]} ${toFaDigits(selY)}`} value=<Money value={perShareContrib} /> strong tone={theme.primary} />
          <InfoRow label="سود محاسباتی هر سهم (تا امروز)" value={memberWaiting ? 'در انتظار بروزرسانی توسط حسابدار' : <Money value={perShareNetProfit} />} strong tone={theme.primary} />
          <InfoRow label="کل محاسباتی هر سهم (مقرر + سود)" value={memberWaiting ? 'در انتظار بروزرسانی توسط حسابدار' : <Money value={perShareValue} />} />
          <ThemedText type="small" themeColor="textSecondary">
            «مقرر» مبلغی است که هر سهم تا آن ماه باید بدهد، نه واریزی واقعی اعضا. سود محاسباتی = (نقد + طلب اقساط − کل واریزی اعضا) ÷ سهم‌ها؛ بخش زیادی از آن هنوز وصول نشده و قابل برداشت نیست.
          </ThemedText>
        </Card>

        {/* ۴) واریزی ماه منتخب */}
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>📅 واریزی ماه منتخب — {JALALI_MONTHS[selM - 1]} {toFaDigits(selY)}</SectionTitle>
          <InfoRow label="واریز مقرر ماه منتخب" value=<Money value={month.totalDue} /> />
          <InfoRow label="واریزی ماه منتخب" value=<Money value={month.totalPaid} /> strong tone={theme.primary} />
          <InfoRow label={`جمع واریزی سال ${toFaDigits(selY)} (جدا از ماه منتخب)`} value=<Money value={yearPaid} /> />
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
              «پیش‌بینی» است، نه وصول قطعی. واریز و اقساط آینده هنوز وصول نشده‌اند.
            </ThemedText>
          </Card>
        ) : null}

        {/* خروجی PDF — چهار بخش جدا */}
        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader title="گزارش موجودی صندوق" subtitle={`وضعیت تا ${formatJalaliShort(todayStr)}`} />
          <SectionTitle>موجودی صندوق</SectionTitle>
          <SummaryTable
            rows={[
              ...cashRows.map((r) => ({ label: r.label, value: <Money value={r.value} />, strong: r.strong, tone: r.minus ? theme.danger : undefined })),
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
              { label: 'مقرر تجمعی هر سهم', value: <Money value={perShareContrib} />, strong: true },
              { label: 'سود محاسباتی هر سهم', value: memberWaiting ? 'در انتظار بروزرسانی توسط حسابدار' : <Money value={perShareNetProfit} />, strong: true },
              { label: 'کل محاسباتی هر سهم (مقرر + سود)', value: memberWaiting ? 'در انتظار بروزرسانی توسط حسابدار' : <Money value={perShareValue} /> },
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
                year: t.jy,
                month: t.jm,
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
    flexDirection: 'row',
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
    width: 900,
    backgroundColor: '#ffffff',
    padding: Spacing.four,
    gap: Spacing.two,
  },
});
