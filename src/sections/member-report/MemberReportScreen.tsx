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
import { ERA_START, perSharePosition, perSharePositionFromSummary, installmentStates, isLoanPlanned, loanInstallment, loanPenalty, loanSchedule, memberLoanHistory, memberLoans, memberReport, memberTotalDeposits, profitOfShares, DUE_STATUS_LABELS, type MemberMonthRow } from '@/shared/domain/calc';
import { overdueLabel, overdueText } from '@/shared/components/overdue-text';
import { groupLedgerByMonth, memberLedger, type LedgerReport } from '@/shared/domain/ledger';
import { downloadExcel } from '@/shared/utils/excel';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { formatNumber, formatRial, formatRialOnly, toFaDigits } from '@/shared/utils/format';
import { alertDialog } from '@/shared/utils/dialog';
import { formatJalaliShort, isoToJalali, JALALI_MONTHS, todayISO } from '@/shared/utils/jalali';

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
  const theme = useTheme();
  const exportRef = useExportRef();
  const closureRef = useExportRef();
  const slipRef = useExportRef();
  const [slipOpen, setSlipOpen] = useState(false);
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
  // خلاصهٔ صندوق هنوز از حسابدار نرسیده: ارزش و سود نمایش داده نمی‌شود (نه صفر)
  const memberWaiting = user?.role === 'member' && data.fundSummary?.surplus === undefined;
  const shareMoney = (v: number, strong = false) => (memberWaiting ? WAITING : moneyBoth(v, strong));
  // برای عددهای بلند: خط اول تومان با کلمات (خوانا)، خط دوم ریال
  // ترتیب مثل بقیهٔ برنامه: اول ریال (درشت)، زیرش تومان
  // همان قالب Money بقیهٔ برنامه (ریال درشت + تومان ریز و کم‌رنگ) — یکسان با کارت «هر سهم» صفحهٔ موجودی
  const moneyBoth = (v: number, strong = false) => (
    <Money value={v} style={strong ? { color: theme.primary } : undefined} />
  );
  /** سه کارت پروندهٔ عضو — واریزی واقعی، سود به نسبت سهم، و جمع آن دو */
  const totalDeposits = report ? memberTotalDeposits(data, report.member) : 0;
  const memberProfit = memberWaiting || !report ? null : profitOfShares(perShare.surplus, perShare.totalShares, report.member.shares);
  const memberTotal = memberProfit === null ? null : totalDeposits + memberProfit;
  const fileCards: { label: string; value: number | null; strong?: boolean }[] = [
    { label: 'کل واریزی‌های ثبت‌شدهٔ عضو، بدون محدودیت تاریخ', value: totalDeposits },
    { label: 'سود محاسباتی تعلق‌گرفته به عضو بر اساس تعداد سهم', value: memberProfit },
    { label: 'جمع واریزی‌ها و سود عضو', value: memberTotal, strong: true },
  ];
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
  const shownLedgerRows = shownLedgerGroups.flatMap((g) => g.rows);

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
        <ScreenHeader
          title="گزارش هر عضو"
          subtitle="واریزی‌ها، کسری‌ها و سود محاسباتی (جدا از هم)"
        >
          <View style={styles.headerButtons}>
            <SyncButton />
            <PdfButton
              captureRef={exportRef}
              label="PDF گزارش عضو"
              filename={`sandogh-member-${selectedId ?? 'none'}.pdf`}
              guardMessage={report ? undefined : 'هنوز عضوی انتخاب نشده است.\n\nاول از فهرست پایین، روی اسم عضو بزنید؛ بعد دوباره PDF بگیرید.'}
            />
            <SendPdfButton
              captureRef={exportRef}
              filename={`sandogh-member-${selectedId ?? 'none'}.pdf`}
              guardMessage={report ? undefined : 'هنوز عضوی انتخاب نشده است.\n\nاول از فهرست پایین، روی اسم عضو بزنید؛ بعد دوباره PDF بگیرید.'}
            />
            <PdfButton
              captureRef={closureRef}
              label="📄 صورت‌حساب پایان عضویت"
              filename={`sandogh-settlement-${selectedId ?? 'none'}.pdf`}
              guardMessage={report ? undefined : 'هنوز عضوی انتخاب نشده است.\n\nاول از فهرست پایین، روی اسم عضو بزنید؛ بعد دوباره PDF بگیرید.'}
            />
            <AppButton label="🧾 کارنامهٔ ماهانه" variant="ghost" onPress={() => setSlipOpen(true)} />
          </View>
        </ScreenHeader>

        {!report ? (
          <ThemedText type="smallBold" themeColor="warning">
            ☝ برای دیدن گزارش و گرفتن PDF، اول از فهرست پایین، روی اسم عضو بزنید.
          </ThemedText>
        ) : null}
        <Modal visible={slipOpen} animationType="slide" onRequestClose={() => setSlipOpen(false)}>
          <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: Spacing.two,
                padding: Spacing.three,
                backgroundColor: theme.backgroundElement,
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
              }}
            >
              <ThemedText type="smallBold" numberOfLines={1} style={{ flex: 1 }}>
                🧾 {report ? `${report.member.fullName} — ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}` : 'کارنامهٔ ماهانه'}
              </ThemedText>
              <AppButton label="بستن ✕" variant="secondary" onPress={() => setSlipOpen(false)} />
            </View>
            <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six }}>
              {report ? (
                <View style={{ gap: Spacing.two, backgroundColor: theme.backgroundElement, borderRadius: 12, padding: Spacing.three }}>
                  <SectionTitle>🧾 کارنامهٔ ماهانه — {JALALI_MONTHS[month - 1]} {toFaDigits(year)}</SectionTitle>
                  <ThemedText type="smallBold">
                    {report.member.fullName} — کد عضو: {report.member.code} · {toFaDigits(report.member.shares)} سهم
                  </ThemedText>
                  <InfoRow label="مبلغ مقرر این ماه" value=<Money value={report.selectedDue} /> />
                  <InfoRow label="واریزی تأییدشدهٔ این ماه" value=<Money value={report.selectedPaid} /> />
                  <InfoRow label="در انتظار تأیید" value=<Money value={report.selectedPending} /> tone={theme.warning} />
                  <InfoRow label="کسری ماهِ سررسیدشده" value=<Money value={report.selectedShortage} /> tone={theme.danger} />
                  <View style={{ alignItems: 'flex-start' }}>
                    <StatusPill status={report.selectedStatus} />
                  </View>
                  {fileCards.map((c) => (
                    <InfoRow key={c.label} label={c.label} value={c.value === null ? WAITING : moneyBoth(c.value)} strong={c.strong} />
                  ))}
                  <ThemedText type="small" themeColor="textSecondary">
                    تاریخ صدور: {formatJalaliShort(todayISO())} · صندوق قرض‌الحسنه شب‌زنده‌داران
                  </ThemedText>
                </View>
              ) : (
                <ThemedText type="smallBold" themeColor="warning">
                  ☝ اول از فهرست پایین، روی اسم عضو بزنید.
                </ThemedText>
              )}
              <View style={{ flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two, width: '100%', flexWrap: 'wrap' }}>
                <AppButton
                  label="📋 کپی متن کارنامه"
                  onPress={() => {
                    if (!report) return;
                    const text =
                      `کارنامهٔ ${report.member.fullName} — ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}\n` +
                      `مقرر ماه: ${formatRial(report.selectedDue)}\n` +
                      `واریزی تأییدشده: ${formatRial(report.selectedPaid)}\n` +
                      `وضعیت: ${DUE_STATUS_LABELS[report.selectedStatus]}\n` +
                      fileCards.map((c) => `${c.label}: ${c.value === null ? WAITING : formatRial(c.value)}`).join('\n');
                    void navigator.clipboard?.writeText(text);
                    alertDialog('کپی شد ✓', 'متن کارنامه کپی شد؛ می‌توانید در پیام‌رسان بفرستید.');
                  }}
                />
                <PdfButton
                  captureRef={slipRef}
                  label="🖨 چاپ / PDF"
                  filename={`sandogh-slip-${selectedId ?? 'none'}.pdf`}
                  guardMessage={report ? undefined : 'هنوز عضوی انتخاب نشده است.'}
                />
                <AppButton label="بستن" variant="secondary" onPress={() => setSlipOpen(false)} />
              </View>
            </ScrollView>
          </SafeAreaView>
        </Modal>

        <MonthYearPicker
          year={year}
          month={month}
          onChange={(y, m) => {
            setYear(y);
            setMonth(m);
          }}
        />
        {user?.role === 'member' ? null : <MemberPicker members={data.members} selectedId={memberId} onSelect={setMemberId} />}

        {report ? (
          <Card style={{ gap: Spacing.one }}>
            <ThemedText type="smallBold">
              نام: {report.member.fullName} — نام کاربری: {report.member.username}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {toFaDigits(report.member.shares)} سهم · کد عضو: {report.member.code}
            </ThemedText>
          </Card>
        ) : null}

        {!report ? (
          <EmptyState title="عضوی انتخاب نشده" message="یک عضو را انتخاب کنید تا گزارش دقیق او نمایش داده شود." />
        ) : (
          <View style={{ gap: Spacing.three }}>
            {fileCards.map((c) => (
              <Card key={c.label} style={{ gap: Spacing.one }}>
                <ThemedText type="smallBold" themeColor="textSecondary">{c.label}</ThemedText>
                {c.value === null ? <ThemedText type="smallBold">{WAITING}</ThemedText> : moneyBoth(c.value, c.strong)}
              </Card>
            ))}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>👤 هر سهم تا {JALALI_MONTHS[month - 1]} {toFaDigits(year)}</SectionTitle>
              <InfoRow label="تعداد سهم فعال صندوق" value={`${toFaDigits(perShare.totalShares)} سهم (${toFaDigits(perShare.activeMembers)} عضو)`} />
              <InfoRow label="مقرر تجمعی هر سهم" value={moneyBoth(perShare.contrib)} />
              <InfoRow label="سود محاسباتی هر سهم" value={shareMoney(perShare.netProfit)} />
              <ThemedText type="small" themeColor="textSecondary">
                سود محاسباتی = (نقد + طلب اقساط − کل واریزی اعضا) ÷ سهم‌ها. بخش زیادی از آن هنوز وصول نشده و نقدِ قابل برداشت نیست.
              </ThemedText>
            </Card>

            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>📖 تراکنش‌ها و وضعیت عضو</SectionTitle>
              {ledger ? (
                <>
                  <InfoRow label="واریزهای در انتظار بررسی" value=<Money value={ledger.totals.pending} /> tone={theme.warning} />
                  <InfoRow label="جمع کسری ماه‌ها" value=<Money value={ledger.totals.shortages} /> tone={theme.danger} />
                  <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
                    <AppButton label="📖 مشاهدهٔ همهٔ تراکنش‌ها" variant="secondary" onPress={() => setLedgerOpen(true)} />
                    <AppButton
                      label="📊 خروجی اکسل"
                      variant="ghost"
                      onPress={() =>
                        downloadExcel(`sandogh-ledger-${ledger.member.username}`, [
                          {
                            title: `تاریخچهٔ تراکنش‌ها — ${ledger.member.fullName}`,
                            headers: ['تاریخ', 'شرح', 'مبلغ (ریال)', 'اثر در مانده', 'مانده (ریال)', 'وضعیت'],
                            rows: shownLedgerRows.map((r) => [
                              r.dateLabel,
                              r.label,
                              String(r.amount),
                              String(r.balanceDelta),
                              String(r.balanceAfter),
                              r.status,
                            ]),
                          },
                        ])
                      }
                    />
                  </View>
                </>
              ) : null}
            </Card>

            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>خلاصهٔ ماه انتخابی</SectionTitle>
              <InfoRow label="مبلغ مقرر ماه" value=<Money value={report.selectedDue} /> />
              <InfoRow label="واریزی تأییدشدهٔ ماه" value=<Money value={report.selectedPaid} /> />
              <InfoRow label="در انتظار تأیید (همان ماه)" value=<Money value={report.selectedPending} /> tone={theme.warning} />
              <InfoRow label="کسری ماهِ سررسیدشده" value=<Money value={report.selectedShortage} /> tone={theme.danger} />
              <View style={{ marginTop: Spacing.one, alignItems: 'flex-start' }}>
                <StatusPill status={report.selectedStatus} />
              </View>
            </Card>

            {memberPenalty > 0 ? (
              <Card style={{ gap: Spacing.one, borderWidth: 2, borderColor: theme.warning }}>
                <SectionTitle>⚠ جریمهٔ دیرکرد اقساط</SectionTitle>
                <ThemedText type="small">
                  به‌دلیل تأخیر در پرداخت اقساط، جریمهٔ دیرکرد <Money value={memberPenalty} /> محاسبه شده است. برای جلوگیری از افزایش
                  جریمه، اقساط معوق را پرداخت کنید.
                </ThemedText>
              </Card>
            ) : null}

            {/* پنجرهٔ واحد وام‌ها — فعال + تسویه‌شده/فسخ‌شده با جزئیات کامل (دستور: یکجا، نه چند بار) */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>وام‌های دریافتی (بدهی به صندوق)</SectionTitle>
              {(() => {
                const loans = memberLoanHistory(data, report.member.username);
                if (loans.length === 0) {
                  return (
                    <ThemedText type="small" themeColor="textSecondary">
                      وامی ثبت نشده است.
                    </ThemedText>
                  );
                }
                let overdueTotal = 0;
                const rows = loans.map((l) => {
                  const s = loanSchedule(l, year, month, today);
                  const active = (l.status ?? 'active') === 'active';
                  // پرداختی = جمع واقعی قسط‌های قبلی و وصول‌ها (پرداخت جزئی هم حساب می‌شود)
                  const paidAmount = installmentStates(l, data.installmentReceipts).reduce((sum, st) => sum + st.amount - st.remaining, 0);
                  if (active) overdueTotal += s.overdueAmount;
                  return { l, s, active, paidAmount };
                });
                const widths = [1.1, 1.5, 1.2, 1.3, 1, 1.5, 1.2, 1.2];
                const cell = (w: number, text: string, color?: string, bold = false) => (
                  <View style={{ flex: w }}>
                    <ThemedText type={bold ? 'smallBold' : 'small'} style={color ? { color } : undefined}>
                      {text}
                    </ThemedText>
                  </View>
                );
                return (
                  <>
                    <ScrollView horizontal showsHorizontalScrollIndicator>
                      <View style={{ minWidth: 900 }}>
                        <TableHead
                          cells={['وام', 'اصل + سود (ریال)', 'مبلغ قسط (ریال)', 'پرداخت‌شده (ریال)', 'اقساط', 'بدهی مانده (ریال)', 'معوق (ریال)', 'وضعیت']}
                          widths={widths}
                        />
                        {rows.map(({ l, s, active, paidAmount }, i) => {
                          const statusLabel = isLoanPlanned(l) ? 'برنامه‌ریزی‌شده' : active && s.remainingTotal <= 0 ? 'تسویه‌شده' : active ? 'فعال' : l.status === 'settled' ? 'تسویه‌شده' : 'فسخ‌شده';
                          const statusColor = active ? theme.primary : l.status === 'settled' ? theme.success : theme.danger;
                          return (
                            <ZebraRow key={l.id} index={i}>
                              {cell(widths[0], l.id, undefined, true)}
                              {cell(widths[1], `${formatNumber(l.principal)} + ${formatNumber(l.profit)}`)}
                              {cell(widths[2], formatNumber(Math.round(loanInstallment(l))))}
                              {cell(widths[3], formatNumber(paidAmount))}
                              {cell(widths[4], `${toFaDigits(l.paidInstallments)} از ${toFaDigits(l.installments)}`)}
                              {cell(
                                widths[5],
                                formatNumber(active ? s.remainingTotal : 0),
                                active && s.remainingTotal > 0 ? theme.danger : theme.success,
                                active,
                              )}
                              {cell(widths[6], formatNumber(active ? s.overdueAmount : 0), active && s.overdueAmount > 0 ? theme.danger : undefined)}
                              {cell(widths[7], statusLabel, statusColor, true)}
                            </ZebraRow>
                          );
                        })}
                      </View>
                    </ScrollView>
                    {overdueTotal > 0 ? (
                      <InfoRow label="معوق تا امروز" value=<Money value={overdueTotal} /> tone={theme.danger} />
                    ) : null}
                    {rows.flatMap(({ l, s, active }) =>
                      active
                        ? s.overdueRows.map((o) => (
                            <ThemedText key={`${l.id}-${o.n}`} type="small" style={{ color: theme.danger }}>
                              {overdueText(l.id, o)}
                            </ThemedText>
                          ))
                        : [],
                    )}
                    <ThemedText type="small" themeColor="textSecondary">
                      وام‌های تسویه‌شده/فسخ‌شده حذف نمی‌شوند و برای همیشه در سابقه می‌مانند.
                    </ThemedText>
                  </>
                );
              })()}
            </Card>

            <AppButton label="📄 ریز واریزهای ماهانه (صفحهٔ جدا)" onPress={() => setRowsOpen(true)} />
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
                  { label: 'مقرر تجمعی هر سهم', value: moneyBoth(perShare.contrib) },
                  { label: 'سود محاسباتی هر سهم', value: shareMoney(perShare.netProfit) },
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

        {/* ناحیهٔ خروجی «کارنامهٔ ماهانه» — بیرون از صفحه (الگوی ثابت خروجی‌ها؛ عکس از داخل مودال سفید می‌شد) */}
        <View ref={slipRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader
            title={`کارنامهٔ ماهانه — ${report?.member.fullName ?? ''}`}
            subtitle={`ماه ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)} · کد عضو: ${report?.member.code ?? ''} · ${toFaDigits(report?.member.shares ?? 0)} سهم`}
          />
          {report ? (
            <View style={{ gap: Spacing.two, marginTop: Spacing.three }}>
              <SummaryTable
                rows={[
                  { label: 'مبلغ مقرر این ماه', value: <Money value={report.selectedDue} /> },
                  { label: 'واریزی تأییدشدهٔ این ماه', value: <Money value={report.selectedPaid} /> },
                  { label: 'در انتظار تأیید', value: <Money value={report.selectedPending} /> },
                  { label: 'کسری ماهِ سررسیدشده', value: <Money value={report.selectedShortage} /> },
                  { label: 'وضعیت', value: DUE_STATUS_LABELS[report.selectedStatus] },
                  ...fileCards.map((c) => ({ label: c.label, value: c.value === null ? WAITING : moneyBoth(c.value), strong: c.strong })),
                ]}
              />
              <ThemedText type="small" themeColor="textSecondary">
                صندوق قرض‌الحسنه شب‌زنده‌داران
              </ThemedText>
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
                  ...fileCards.map((c) => ({ label: c.label, value: c.value === null ? WAITING : moneyBoth(c.value), strong: c.strong })),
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
                      { label: 'ماندهٔ نهایی قابل تسویه (جمع محاسباتی − بدهی وام)', value: memberTotal === null ? WAITING : <Money value={memberTotal - debt} />, strong: true },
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
    width: 900,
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
