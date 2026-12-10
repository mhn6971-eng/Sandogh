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
          title="موجودی ماه بعد"
          subtitle="پول حساب و طلب از وام‌گیرندگان — جدا از هم"
        >
          <View style={styles.headerButtons}>
            <SyncButton />
            <PdfButton captureRef={exportRef} filename="sandogh-balance.pdf" />
            <SendPdfButton captureRef={exportRef} filename="sandogh-balance.pdf" />
          </View>
        </ScreenHeader>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>📆 کارنامهٔ این ماه — {JALALI_MONTHS[t.jm - 1]} {toFaDigits(t.jy)}</SectionTitle>
          <InfoRow label="مقررهٔ این ماه (همهٔ اعضا)" value=<Money value={month.totalDue} /> />
          <InfoRow label="واریز تأییدشده" value=<Money value={month.totalPaid} /> />
          <InfoRow label="در انتظار تأیید" value=<Money value={month.totalPending} /> tone={theme.warning} />
          <InfoRow label="کسری این ماه" value=<Money value={month.totalShortage} /> tone={theme.danger} />
          <InfoRow label="سود قابل تقسیم این ماه (بین اعضا)" value=<Money value={monthPool} /> strong tone={theme.primary} />
          <InfoRow label="قسط بانک این ماه" value=<Money value={monthBankDue} /> tone={theme.danger} />
          <InfoRow label="قسط وامِ داده‌شده (وصولی)" value=<Money value={monthOnLoanDue} />
          />
          {riskTotal > report.announcedBalance ? (
            <ThemedText type="smallBold" themeColor="warning">
              ⚠️ اگر همهٔ اعضا همین ماه تسویه کنند {formatRial(riskTotal)} ریال لازم است؛ موجودی اعلامی
              {formatRial(report.announcedBalance)} ریال است — کسری {formatRial(riskTotal - report.announcedBalance)} ریال.
            </ThemedText>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              اگر همهٔ اعضا همین ماه تسویه کنند {formatRial(riskTotal)} ریال لازم است — موجودی اعلامی کافی است ✓
            </ThemedText>
          )}
          <AppButton label="🔄 تطبیق حساب (مغایرت‌گیری)" variant="ghost" onPress={showReconciliation} />
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>۱. امروز چه داریم؟</SectionTitle>
          <InfoRow label="پول در حساب‌ها (اعلامی)" value=<Money value={report.announcedBalance} /> strong />
          <AppButton
            label={editing ? 'ذخیرهٔ ماندهٔ اعلامی' : 'ویرایش ماندهٔ اعلامی'}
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
            <AmountField label="ماندهٔ اعلامی حساب‌ها (ریال)" value={balanceText} onChangeText={setBalanceText} keyboardType="number-pad" />
          ) : null}
          <InfoRow label="اقساط باقی‌مانده نزد مردم (طلب)" value=<Money value={report.remainingInstallmentsTotal} /> tone={theme.danger} />
          <InfoRow label="سود کل قراردادهای وام" value=<Money value={report.totalProfitContracts} /> />
          <InfoRow label="سود متناظر اقساط پرداخت‌شدهٔ اعلامی" value=<Money value={report.paidProfitPortionTotal} /> />
          <InfoRow label="اصل طلبِ هنوز بازپرداخت‌نشده" value=<Money value={report.unpaidPrincipalTotal} /> />
          <InfoRow label="جمع هزینه‌های ثبت‌شده" value=<Money value={report.expensesTotal} /> />
          <InfoRow label="بدهی باقیماندهٔ وام صندوق (اقساط ماهانه)" value=<Money value={report.fundLoanRemainingTotal} /> tone={theme.danger} />
          <InfoRow label="حساب + اصل طلب − هزینهٔ جدید" value=<Money value={report.balancePlusReceivables} /> strong tone={theme.primary} />
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>موجودی صندوق</SectionTitle>
          <InfoRow label="موجودی صندوق (شامل وام‌ها و وامِ داده‌شده)" value=<Money value={report.grossBalance} /> strong tone={theme.primary} />
          <ThemedText type="small" themeColor="textSecondary">
            این یک عدد، همه چیز است: پول نقدِ حساب‌ها + طلبکاری وام‌ها (شامل ۵۰۰ میلیون وامِ داده‌شده و اقساط بعدی‌اش).
            اقساطی که هر ماه وصول می‌شود، ماه‌به‌ماه از این مبلغ کم می‌شود.
          </ThemedText>
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>۲. ماه بعد ({nextMonthName})، اگر پول‌ها برسند</SectionTitle>
          <InfoRow label="واریز اعضا (انتظار)" value=<Money value={report.nextMonthDepositsExpected} /> />
          <InfoRow label="اقساط وام (سررسید)" value=<Money value={report.nextMonthInstallmentsDue} /> />
          <InfoRow
            label="کل پولی که ممکن است برسد"
            value=<Money value={report.nextMonthDepositsExpected + report.nextMonthInstallmentsDue} />
          />
          <InfoRow
            label="هزینهٔ برنامه‌ایِ ثبت‌نشده (خانهٔ زرد)"
            value=<Money value={report.plannedExpenseNextMonth} />
            tone={report.plannedExpenseNextMonth > 0 ? theme.warning : undefined}
          />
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
          <InfoRow
            label="اقساط وام صندوق (ماهانه)"
            value={report.fundLoanInstallmentNextMonth > 0 ? <Money value={report.fundLoanInstallmentNextMonth} /> : '—'}
            tone={report.fundLoanInstallmentNextMonth > 0 ? theme.danger : undefined}
          />
          <InfoRow label="پول احتمالیِ آخر ماه (پس از هزینه‌ها و اقساط وام صندوق)" value=<Money value={report.nextMonthExpectedEnd} /> strong tone={theme.primary} />
          <ThemedText type="small" themeColor="textSecondary">
            «پیش‌بینی» است، نه وصول قطعی. ماندهٔ اعلامی مبنای ثابت است و واریزی/اقساط/وامِ ماه دوباره به آن اضافه نمی‌شود.
          </ThemedText>
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>برآورد پایان اقساط</SectionTitle>
          <InfoRow label="حساب احتمالی اگر همهٔ اقساط مانده برسند" value=<Money value={report.accountIfAllRemainingArrive} /> />
          <ThemedText type="small" themeColor="textSecondary">
            ماندهٔ اعلامی هنوز با بانک تطبیق نشده و تاریخ دقیق مرجع آن ثبت نیست؛ تغییر ماهِ گزارش، ماندهٔ تاریخی آن ماه را بازسازی
            نمی‌کند. برآورد فرض می‌کند مطالبات مانده با این ماندهٔ حساب هم‌پوشانی ندارند.
          </ThemedText>
        </Card>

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
