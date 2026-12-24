/**
 * صفحهٔ «گزارش هر عضو» — واریزی‌ها، کسری‌ها و سود قراردادی (جدا).
 *
 * کل واریزی = ماندهٔ پایه تا پایان آبان ۱۴۰۵ + واریزی‌های ماهانه از آذر تا ماه انتخابی.
 * سود قراردادی جدا نمایش داده می‌شود و ممکن است وصول نشده باشد.
 * «ریز ماه‌ها» برای کم‌شلوغی در صفحهٔ جدا باز می‌شود؛ خروجی PDF شامل همهٔ جزئیات است.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MemberPicker } from '@/shared/components/member-picker';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountText, AppButton, Card, EmptyState, Money, SectionTitle, TableHead, ZebraRow } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, SummaryTable, useExportRef } from '@/shared/components/pdf-button';
import { StatusPill } from '@/shared/components/status-pill';
import { SyncButton } from '@/shared/components/sync-button';
import { useAuth } from '@/shared/domain/auth';
import { useToday } from '@/shared/utils/clock';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { contractualProfitOf, ERA_START, perSharePosition, perSharePositionFromSummary, isLoanPlanned, loanInstallment, loanPenalty, loanSchedule, memberLoanHistory, memberLoans, memberReport, memberTotalDeposits, profitOfShares, profitPercent, type MemberMonthRow } from '@/shared/domain/calc';
import { overdueLabel, overdueText } from '@/shared/components/overdue-text';
import { groupLedgerByMonth, memberLedger, type LedgerReport } from '@/shared/domain/ledger';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { formatPercent, formatRialOnly, toFaDigits } from '@/shared/utils/format';
import { isoToJalali, JALALI_MONTHS, todayISO } from '@/shared/utils/jalali';

function InfoRow({ label, value, strong, tone }: { label: string; value: ReactNode; strong?: boolean; tone?: string }) {
  return (
    <View style={styles.infoRow}>
      <ThemedText type={strong ? 'smallBold' : 'small'} themeColor={strong ? 'text' : 'textSecondary'} style={{ flexShrink: 1 }}>
        {label}
      </ThemedText>
      <ThemedText
        type="smallBold"
        style={[typeof value === 'string' ? undefined : { flexShrink: 0 }, tone ? { color: tone } : undefined]}>
        {typeof value === 'string' ? <AmountText text={value} /> : value}
      </ThemedText>
    </View>
  );
}

type FileCard = { label: string; value: number | null; strong?: boolean };

const WAITING = 'در انتظار بروزرسانی توسط حسابدار';

const ROW_WIDTHS = [1.5, 1.6, 1.3, 1.4, 1.7, 1.2];

/** ریز واریزهای ماهانه — سلول‌ها با همان flexِ سرستون (جای ستون‌ها در PDF هم دقیق می‌ماند) */
function RowsTable({ rows }: { rows: MemberMonthRow[] }) {
  return (
    <View>
      <TableHead cells={['ماه', 'واریزی تأییدشده', 'در انتظار', 'کسری', 'جمع از پایه', 'وضعیت']} widths={ROW_WIDTHS} />
      {rows.map((row, index) => (
        <ZebraRow key={`${row.year}-${row.month}`} index={index}>
          <View style={{ flex: ROW_WIDTHS[0] }}>
            <ThemedText type="smallBold">
              {JALALI_MONTHS[row.month - 1]} {toFaDigits(row.year)}
            </ThemedText>
          </View>
          <View style={{ flex: ROW_WIDTHS[1] }}>
            <ThemedText type="small" numberOfLines={1}>
              <Money value={row.paid} />
            </ThemedText>
          </View>
          <View style={{ flex: ROW_WIDTHS[2] }}>
            <ThemedText type="small" themeColor={row.pending > 0 ? 'warning' : 'textSecondary'} numberOfLines={1}>
              {row.pending > 0 ? <Money value={row.pending} /> : '—'}
            </ThemedText>
          </View>
          <View style={{ flex: ROW_WIDTHS[3] }}>
            <ThemedText type="small" themeColor={row.shortage ? 'danger' : 'textSecondary'} numberOfLines={1}>
              {row.shortage === null ? '—' : row.shortage > 0 ? <Money value={row.shortage} /> : '۰'}
            </ThemedText>
          </View>
          <View style={{ flex: ROW_WIDTHS[4] }}>
            <ThemedText type="small" numberOfLines={1}>
              <Money value={row.cumulative} />
            </ThemedText>
          </View>
          <View style={{ flex: ROW_WIDTHS[5] }}>
            <StatusPill status={row.status} />
          </View>
        </ZebraRow>
      ))}
    </View>
  );
}

export default function MemberReportScreen() {
  const { data } = useApp();
  const { user } = useAuth();
  const isMember = user?.role === 'member';
  const theme = useTheme();
  const exportRef = useExportRef();
  const closureRef = useExportRef();
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [year, setYear] = useState<number>(() => isoToJalali(todayISO()).jy);
  const [month, setMonth] = useState<number>(() => isoToJalali(todayISO()).jm);
  const [rowsOpen, setRowsOpen] = useState(false);

  // عضو فقط گزارش خودش را می‌بیند؛ مدیر/حسابدار هر عضوی را انتخاب می‌کنند.
  const selectedId = user?.role === 'member' ? user.memberId : memberId;

  const today = useToday();
  const report = useMemo(
    () => (selectedId ? memberReport(data, selectedId, year, month, today) : null),
    [data, selectedId, year, month, today],
  );

  // هر سهم تا ماه انتخابی — همان منطق کارت «هر سهم» صفحهٔ موجودی
  const perShare = useMemo(
    () =>
      user?.role === 'member'
        ? perSharePositionFromSummary(data.fundSummary ?? { totalShares: 0, activeMembers: 0, value: 0, asOf: '' }, data.settings, year, month)
        : perSharePosition(data, year, month),
    [data, year, month, user?.role],
  );
  // برای عددهای بلند: خط اول تومان با کلمات (خوانا)، خط دوم ریال
  // ترتیب مثل بقیهٔ برنامه: اول ریال (درشت)، زیرش تومان
  // همان قالب Money بقیهٔ برنامه (ریال درشت + تومان ریز و کم‌رنگ) — یکسان با کارت «هر سهم» صفحهٔ موجودی
  const moneyBoth = (v: number, strong = false) => (
    <Money value={v} style={strong ? { color: theme.primary } : undefined} />
  );
  /** سه کارت پروندهٔ عضو — واریزی واقعی، سود به نسبت سهم، و جمع آن دو */
  const totalDeposits = report ? memberTotalDeposits(data, report.member) : 0;
  // شیت ۰۹: سود محاسباتی هر سهم = (موجودی کل صندوق − واریزی همهٔ اعضا) ÷ کل سهم‌ها؛ سود عضو = همان × سهم او.
  // عضو مازاد صندوق را از خلاصهٔ صندوق می‌گیرد؛ نبودِ آن = «در انتظار بروزرسانی»
  const surplus = user?.role === 'member' ? data.fundSummary?.surplus : perShare.surplus;
  const memberProfit = surplus === undefined || !report ? null : profitOfShares(surplus, perShare.totalShares, report.member.shares);
  const fileCards: FileCard[] = [
    { label: 'جمع واریزی عضو', value: totalDeposits },
    { label: 'سود محاسباتی', value: memberProfit },
    { label: 'جمع کل (واریزی + سود)', value: memberProfit === null ? null : totalDeposits + memberProfit, strong: true },
  ];
  /** درصد سود روی پولی که خود عضو واریز کرده */
  const percent = memberProfit === null ? null : profitPercent(memberProfit, totalDeposits);
  const percentText =
    percent === null
      ? null
      : `تا الان ${formatPercent(Math.abs(percent))} روی ${isMember ? 'واریزی‌تان' : 'واریزی‌اش'} ${percent < 0 ? 'زیان' : 'سود'} ${isMember ? 'کرده‌اید' : 'کرده است'}.`;
  // صورت‌حساب پایان عضویت — شیت ۰۷: کل سود قراردادی وام‌ها × سهم عضو ÷ کل سهم‌ها. عضو، کل سود را از خلاصهٔ صندوق می‌گیرد (فقط وام‌های خودش را دارد)
  const contractualProfit = user?.role === 'member' ? data.fundSummary?.contractualProfit : contractualProfitOf(data);
  const closureProfit = contractualProfit === undefined || !report ? null : profitOfShares(contractualProfit, perShare.totalShares, report.member.shares);
  const closureTotal = closureProfit === null ? null : totalDeposits + closureProfit;
  const closureCards: FileCard[] = [
    { label: 'جمع واریزی عضو', value: totalDeposits },
    { label: 'سهم سود قراردادی', value: closureProfit },
    { label: 'ارزش سهم (واریزی + سود)', value: closureTotal, strong: true },
  ];
  // همهٔ وام‌های عضو؛ «باز» یعنی هنوز بدهی دارد
  const loanRows = report
    ? memberLoanHistory(data, report.member.username).map((loan) => {
        const schedule = loanSchedule(loan, year, month, today);
        const active = (loan.status ?? 'active') === 'active';
        const planned = isLoanPlanned(loan);
        return { loan, schedule, open: active && !planned && schedule.remainingTotal > 0, state: planned ? 'برنامه‌ریزی‌شده' : loan.status === 'cancelled' ? 'فسخ‌شده' : 'تسویه‌شده' };
      })
    : [];
  const loanTotals = loanRows.filter((r) => r.open).reduce((sum, r) => ({ debt: sum.debt + r.schedule.remainingTotal, overdue: sum.overdue + r.schedule.overdueAmount }), { debt: 0, overdue: 0 });
  const ledger: LedgerReport | null = useMemo(
    () => (report ? memberLedger(data, report.member, today) : null),
    [data, report, today],
  );

  // انتخاب ماه تراکنش‌های کیف پول
  const ledgerGroups = useMemo(() => (ledger ? groupLedgerByMonth(ledger.rows) : []), [ledger]);
  const [txYear, setTxYear] = useState<number>(() => ledgerGroups[ledgerGroups.length - 1]?.year ?? ERA_START.year);
  const [txMonth, setTxMonth] = useState<number>(() => ledgerGroups[ledgerGroups.length - 1]?.month ?? ERA_START.month);
  const [txOnlyMonth, setTxOnlyMonth] = useState<boolean>(false);
  const shownLedgerGroups = txOnlyMonth ? ledgerGroups.filter((g) => g.year === txYear && g.month === txMonth) : ledgerGroups;

  /** جریمهٔ دیرکرد اقساط این عضو — اطلاع به عضو */
  const memberPenalty = useMemo(() => {
    if (!report) return 0;
    return memberLoans(data, report.member.username).reduce(
      (s, l) => s + loanPenalty(l, data.settings.latePenaltyRialPerMonth, today, data.installmentReceipts),
      0,
    );
  }, [data, report, today]);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title={isMember ? 'حساب من' : 'گزارش عضو'} subtitle={report ? `${report.member.fullName} · ${toFaDigits(report.member.shares)} سهم · کد ${report.member.code}` : 'یک عضو را انتخاب کنید'}>
          <View style={styles.headerButtons}>
            <SyncButton />
            {report ? <PdfButton captureRef={exportRef} label="چاپ / PDF" filename={`sandogh-member-${selectedId}.pdf`} /> : null}
            {report ? <SendPdfButton captureRef={exportRef} filename={`sandogh-member-${selectedId}.pdf`} caption={`صندوق شب‌زنده‌داران — گزارش عضو ${report.member.fullName}`} /> : null}
          </View>
        </ScreenHeader>

        {isMember ? null : <MemberPicker members={data.members} selectedId={memberId} onSelect={setMemberId} />}

        {!report ? (
          <EmptyState title="عضوی انتخاب نشده" message="یک عضو را انتخاب کنید تا گزارش دقیق او نمایش داده شود." />
        ) : (
          <View style={{ gap: Spacing.three }}>
            <Card style={{ gap: Spacing.two }}>
              {fileCards.map((c) => (
                <InfoRow key={c.label} label={c.label} value={c.value === null ? WAITING : moneyBoth(c.value)} strong={c.strong} tone={c.strong ? theme.primary : undefined} />
              ))}
              {percentText ? (
                <ThemedText type="smallBold" style={{ color: percent! < 0 ? theme.danger : theme.success }}>
                  {percentText}
                </ThemedText>
              ) : null}
              <InfoRow label="ماندهٔ بدهی وام‌ها" value=<Money value={loanTotals.debt} /> />
              {loanTotals.overdue > 0 ? <InfoRow label="معوق تا امروز" value=<Money value={loanTotals.overdue} /> tone={theme.danger} /> : null}
              {memberPenalty > 0 ? <InfoRow label="جریمهٔ دیرکرد" value=<Money value={memberPenalty} /> tone={theme.warning} /> : null}
            </Card>

            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>
                واریز {JALALI_MONTHS[month - 1]} {toFaDigits(year)}
              </SectionTitle>
              <InfoRow label="مقرر" value=<Money value={report.selectedDue} /> />
              <InfoRow label="واریزشده" value=<Money value={report.selectedPaid} /> />
              {report.selectedPending > 0 ? <InfoRow label="در انتظار تأیید" value=<Money value={report.selectedPending} /> tone={theme.warning} /> : null}
              <View style={{ alignItems: 'flex-start' }}>
                <StatusPill status={report.selectedStatus} />
              </View>
              <MonthYearPicker
                year={year}
                month={month}
                onChange={(y, m) => {
                  setYear(y);
                  setMonth(m);
                }}
              />
            </Card>

            {loanRows.length > 0 ? (
              <Card style={{ gap: Spacing.two }}>
                <SectionTitle>وام‌ها</SectionTitle>
                {loanRows.map(({ loan, schedule, open, state }) => (
                  <View key={loan.id} style={{ gap: 2 }}>
                    <InfoRow label={`${loan.id} — ${toFaDigits(loan.paidInstallments)} از ${toFaDigits(loan.installments)} قسط`} value={open ? <Money value={schedule.remainingTotal} /> : state} strong />
                    {open ? <InfoRow label="هر قسط" value=<Money value={Math.round(loanInstallment(loan))} /> /> : null}
                    {open
                      ? schedule.overdueRows.map((o) => (
                          <ThemedText key={o.n} type="small" style={{ color: theme.danger }}>
                            {overdueText(loan.id, o)}
                          </ThemedText>
                        ))
                      : null}
                  </View>
                ))}
              </Card>
            ) : null}

            <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
              <AppButton label="ریز واریزها" variant="secondary" onPress={() => setRowsOpen(true)} />
              <AppButton label="همهٔ تراکنش‌ها" variant="secondary" onPress={() => setLedgerOpen(true)} />
              {user?.role === 'accountant' ? (
                <PdfButton captureRef={closureRef} label="صورت‌حساب پایان عضویت" filename={`sandogh-settlement-${selectedId}.pdf`} />
              ) : null}
            </View>
          </View>
        )}

        {/* ناحیهٔ خروجی PDF — خارج از صفحه؛ خلاصه + ریز ماه‌ها */}
        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader
            title={`گزارش عضو — ${report?.member.fullName ?? ''}`}
            subtitle={`کد عضو: ${report?.member.code ?? ''} · ${toFaDigits(report?.member.shares ?? 0)} سهم · ماه ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`}
          />
          {report ? (
            <View style={{ gap: Spacing.two, marginTop: Spacing.three }}>
              <SummaryTable
                rows={[
                  ...fileCards.map((c) => ({ label: c.label, value: c.value === null ? WAITING : moneyBoth(c.value), strong: c.strong })),
                  ...(percent === null ? [] : [{ label: 'درصد سود روی واریزی', value: formatPercent(percent) }]),
                  { label: 'ماندهٔ بدهی وام‌ها', value: moneyBoth(loanTotals.debt) },
                  { label: 'معوق تا امروز', value: moneyBoth(loanTotals.overdue) },
                ]}
              />
              <SectionTitle>ریز واریزهای ماهانه</SectionTitle>
              <RowsTable rows={report.rows} />
              {(() => {
                const loans = memberLoans(data, report.member.username).filter((l) => !isLoanPlanned(l));
                const rows = loans.map((l) => ({ l, s: loanSchedule(l, year, month, today) })).filter(({ s }) => s.remainingTotal > 0);
                if (rows.length === 0) return null;
                const overdue = rows.flatMap(({ l, s }) => s.overdueRows.map((o) => ({ l, o })));
                return (
                  <>
                    <SectionTitle>ماندهٔ وام‌ها (بدهی به صندوق)</SectionTitle>
                    <SummaryTable
                      headers={['وام', 'مانده']}
                      rows={[
                        ...rows.map(({ l, s }) => ({ label: `${l.id} — ${toFaDigits(l.paidInstallments)} از ${toFaDigits(l.installments)} قسط پرداخت شده`, value: <Money value={s.remainingTotal} /> })),
                        { label: 'جمع مانده', value: <Money value={rows.reduce((sum, r) => sum + r.s.remainingTotal, 0)} />, strong: true },
                      ]}
                    />
                    {overdue.length > 0 ? (
                      <>
                        <SectionTitle>اقساط معوق</SectionTitle>
                        <SummaryTable
                          headers={['قسط', 'مانده']}
                          rows={[
                            ...overdue.map(({ l, o }) => ({ label: overdueLabel(l.id, o), value: <Money value={o.remaining} />, tone: theme.danger })),
                            { label: 'جمع معوق', value: <Money value={overdue.reduce((sum, x) => sum + x.o.remaining, 0)} />, strong: true, tone: theme.danger },
                          ]}
                        />
                      </>
                    ) : null}
                  </>
                );
              })()}
            </View>
          ) : null}
        </View>


        {/* ناحیهٔ خروجی «صورت‌حساب پایان عضویت» — تسویهٔ عضو با صندوق */}
        <View ref={closureRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader
            title={`صورت‌حساب پایان عضویت — ${report?.member.fullName ?? ''}`}
            subtitle={`نام کاربری: ${report?.member.username ?? ''} · ${toFaDigits(report?.member.shares ?? 0)} سهم`}
          />
          {report ? (
            <View style={{ gap: Spacing.two, marginTop: Spacing.three }}>
              <SectionTitle>خلاصهٔ مالی عضو</SectionTitle>
              <SummaryTable
                rows={[
                  { label: 'ماندهٔ پایه تا پایان آبان ۱۴۰۵', value: <Money value={report.baseUntilAban} /> },
                  ...closureCards.map((c) => ({ label: c.label, value: c.value === null ? WAITING : moneyBoth(c.value), strong: c.strong })),
                  ...(report.pendingTotal > 0
                    ? [{ label: 'واریزهای در انتظار بررسی (پس از تأیید اضافه می‌شود)', value: <Money value={report.pendingTotal} /> }]
                    : []),
                ]}
              />
              <SectionTitle>بدهی وام‌ها (در صورت تسویه کسر می‌شود)</SectionTitle>
              {(() => {
                const loans = memberLoans(data, report.member.username).filter((l) => !isLoanPlanned(l));
                if (loans.length === 0) {
                  return (
                    <SummaryTable
                      headers={['وام', 'مانده (ریال)']}
                      rows={[{ label: 'وام جاری', value: 'ندارد' }]}
                    />
                  );
                }
                let debt = 0;
                const debtRows = loans.map((l) => {
                  const sched = loanSchedule(l, report.selectedYear, report.selectedMonth, today);
                  debt += sched.remainingTotal;
                  return { label: `وام ${l.id} — ${l.borrowerName}`, value: <Money value={sched.remainingTotal} /> };
                });
                return (
                  <SummaryTable
                    headers={['وام', 'مانده (ریال)']}
                    rows={[
                      ...debtRows,
                      { label: 'جمع ماندهٔ بدهی وام‌ها', value: <Money value={debt} />, strong: true, tone: theme.danger },
                      { label: 'ماندهٔ نهایی قابل تسویه (جمع محاسباتی − بدهی وام)', value: closureTotal === null ? WAITING : <Money value={closureTotal - debt} />, strong: true },
                    ]}
                  />
                );
              })()}
              <ThemedText type="small" themeColor="textSecondary">
                سود محاسباتی شامل اقساطی است که هنوز وصول نشده‌اند؛ مبلغ نهایی تسویه را حسابدار اعلام می‌کند. وام‌ها «بدهی» عضو به صندوق‌اند و به موجودی شخصی او
                اضافه نمی‌شوند.
              </ThemedText>
              <View style={{ marginTop: Spacing.four, flexDirection: 'row', justifyContent: 'space-between' }}>
                <ThemedText type="small">امضای حسابدار/مدیر: ………………………</ThemedText>
                <ThemedText type="small">امضای عضو: ………………………</ThemedText>
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* صفحهٔ جدا: ریز ماه‌ها (برای گوشی کم‌شلوغ) */}
      <Modal visible={rowsOpen} animationType="slide" onRequestClose={() => setRowsOpen(false)}>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1, gap: 2 }}>
              <ThemedText type="subtitle">ریز واریزهای ماهانه</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {report ? `عضو: ${report.member.fullName}` : ''}
              </ThemedText>
            </View>
            <AppButton label="بستن ✕" variant="secondary" onPress={() => setRowsOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            {report ? (
              <ScrollView horizontal showsHorizontalScrollIndicator>
                <View style={{ minWidth: 680 }}>
                  <RowsTable rows={report.rows} />
                </View>
              </ScrollView>
            ) : (
              <EmptyState title="عضوی انتخاب نشده" message="ابتدا یک عضو را انتخاب کنید." />
            )}
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center', paddingVertical: Spacing.two }}>
              «کسری» فقط برای ماه‌های سررسیدشده است؛ ماه‌های آینده «—» نمایش داده می‌شوند.
            </ThemedText>
              </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* صفحهٔ جدا: همهٔ تراکنش‌های کیف پول */}
      <Modal visible={ledgerOpen} animationType="slide" onRequestClose={() => setLedgerOpen(false)}>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={styles.modalHeader}>
            <ThemedText type="subtitle">تاریخچهٔ تراکنش‌ها</ThemedText>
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
            {shownLedgerGroups.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center', paddingVertical: Spacing.four }}>
                تراکنشی برای {JALALI_MONTHS[txMonth - 1]} {toFaDigits(txYear)} ثبت نشده است.
              </ThemedText>
            ) : null}
            {shownLedgerGroups.map((g) => {
              const delta = g.rows.reduce((s, r) => s + r.balanceDelta, 0);
              return (
                <View key={`m-${g.year}-${g.month}`}>
                  <View style={[styles.ledgerMonth, { backgroundColor: theme.backgroundSelected }]}>
                    <ThemedText type="smallBold" style={{ width: '100%' }}>
                      {JALALI_MONTHS[g.month - 1]} {toFaDigits(g.year)} — {toFaDigits(g.rows.length)} ردیف · خالص:{' '}
                      {delta >= 0 ? '+' : '−'} {formatRialOnly(Math.abs(delta))} · ماندهٔ پایان ماه: {formatRialOnly(g.rows[g.rows.length - 1].balanceAfter)}
                    </ThemedText>
                  </View>
                  {g.rows.map((r, i) => (
                    <View key={`${r.dateLabel}-${r.kind}-${i}`} style={styles.ledgerRow}>
                      <ThemedText type="small" themeColor="textSecondary" style={{ width: '20%' }}>
                        {r.dateLabel}
                      </ThemedText>
                      <ThemedText type="small" style={{ width: '46%' }}>
                        {r.label}
                      </ThemedText>
                      <ThemedText type="small" style={{ width: '30%', textAlign: 'left' }}>
                        {r.balanceDelta !== 0 ? `${r.balanceDelta > 0 ? '+' : '−'} ` : ''}
                        {formatRialOnly(r.amount)}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" style={{ width: '100%', textAlign: 'left' }}>
                        مانده: {formatRialOnly(r.balanceAfter)} — {r.status}
                      </ThemedText>
                    </View>
                  ))}
                </View>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  ledgerMonth: {
    flexDirection: 'row',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: 8,
    marginTop: Spacing.two,
  },
  ledgerRow: {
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
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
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
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  modalContent: { padding: Spacing.three, paddingTop: 0, gap: Spacing.two },
});
