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
import { ExportHeader, PdfButton, SendPdfButton, useExportRef } from '@/shared/components/pdf-button';
import { StatusPill } from '@/shared/components/status-pill';
import { SyncButton } from '@/shared/components/sync-button';
import { useAuth } from '@/shared/domain/auth';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { ERA_START, loanPenalty, loanSchedule, memberLoanHistory, memberLoans, memberReport, memberSettlement, DUE_STATUS_LABELS, type MemberMonthRow } from '@/shared/domain/calc';
import { memberLedger, type LedgerReport } from '@/shared/domain/ledger';
import { downloadExcel } from '@/shared/utils/excel';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { formatRial, toFaDigits } from '@/shared/utils/format';
import { alertDialog } from '@/shared/utils/dialog';
import { formatJalaliShort, JALALI_MONTHS, todayISO } from '@/shared/utils/jalali';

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

const ROW_WIDTHS = [1.5, 1.6, 1.3, 1.4, 1.7, 1.2];
const ROW_WIDTH_SUM = ROW_WIDTHS.reduce((a, b) => a + b, 0);

function RowsTable({ rows }: { rows: MemberMonthRow[] }) {
  return (
    <View>
      <TableHead cells={['ماه', 'واریزی تأییدشده', 'در انتظار', 'کسری', 'جمع از پایه', 'وضعیت']} widths={ROW_WIDTHS} />
      {rows.map((row, index) => (
        <View key={`${row.year}-${row.month}`}>
          <ZebraRow index={index}>
            <View style={{ width: `${(ROW_WIDTHS[0] / ROW_WIDTH_SUM) * 100}%` as unknown as number }}>
              <ThemedText type="smallBold">
                {JALALI_MONTHS[row.month - 1]} {toFaDigits(row.year)}
              </ThemedText>
            </View>
            <View style={{ width: `${(ROW_WIDTHS[1] / ROW_WIDTH_SUM) * 100}%` as unknown as number }}>
              <ThemedText type="small" numberOfLines={1}>
                <Money value={row.paid} />
              </ThemedText>
            </View>
            <View style={{ width: `${(ROW_WIDTHS[2] / ROW_WIDTH_SUM) * 100}%` as unknown as number }}>
              <ThemedText type="small" themeColor={row.pending > 0 ? 'warning' : 'textSecondary'} numberOfLines={1}>
                {row.pending > 0 ? <Money value={row.pending} /> : '—'}
              </ThemedText>
            </View>
            <View style={{ width: `${(ROW_WIDTHS[3] / ROW_WIDTH_SUM) * 100}%` as unknown as number }}>
              <ThemedText type="small" themeColor={row.shortage ? 'danger' : 'textSecondary'} numberOfLines={1}>
                {row.shortage === null ? '—' : row.shortage > 0 ? <Money value={row.shortage} /> : '۰'}
              </ThemedText>
            </View>
            <View style={{ width: `${(ROW_WIDTHS[4] / ROW_WIDTH_SUM) * 100}%` as unknown as number }}>
              <ThemedText type="small" numberOfLines={1}>
                <Money value={row.cumulative} />
              </ThemedText>
            </View>
            <View style={{ width: `${(ROW_WIDTHS[5] / ROW_WIDTH_SUM) * 100}%` as unknown as number }}>
              <StatusPill status={row.status} />
            </View>
          </ZebraRow>
        </View>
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
  const [year, setYear] = useState<number>(ERA_START.year);
  const [month, setMonth] = useState<number>(ERA_START.month);
  const [rowsOpen, setRowsOpen] = useState(false);

  // عضو فقط گزارش خودش را می‌بیند؛ مدیر/حسابدار هر عضوی را انتخاب می‌کنند.
  const selectedId = user?.role === 'member' ? user.memberId : memberId;

  const report = useMemo(
    () => (selectedId ? memberReport(data, selectedId, year, month) : null),
    [data, selectedId, year, month],
  );
  const st = useMemo(
    () => (selectedId ? memberSettlement(data, selectedId, year, month) : null),
    [data, selectedId, year, month],
  );

  const ledger: LedgerReport | null = useMemo(
    () => (report ? memberLedger(data, report.member, todayISO()) : null),
    [data, report],
  );

  /** جریمهٔ دیرکرد اقساط این عضو — اطلاع به عضو */
  const memberPenalty = useMemo(() => {
    if (!report) return 0;
    return memberLoans(data, report.member.username).reduce(
      (s, l) => s + loanPenalty(l, data.settings.latePenaltyRialPerMonth, todayISO(), data.installmentReceipts),
      0,
    );
  }, [data, report]);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader
          title="گزارش هر عضو"
          subtitle="واریزی‌ها، کسری‌ها و سود قراردادی (جدا از هم)"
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
                flexDirection: 'row-reverse',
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
                    {report.member.fullName} — کد عضو: {toFaDigits(report.member.code)} · {toFaDigits(report.member.shares)} سهم
                  </ThemedText>
                  <InfoRow label="مبلغ مقرر این ماه" value=<Money value={report.selectedDue} /> />
                  <InfoRow label="واریزی تأییدشدهٔ این ماه" value=<Money value={report.selectedPaid} /> />
                  <InfoRow label="در انتظار تأیید" value=<Money value={report.selectedPending} /> tone={theme.warning} />
                  <InfoRow label="کسری ماهِ سررسیدشده" value=<Money value={report.selectedShortage} /> tone={theme.danger} />
                  <View style={{ alignItems: 'flex-start' }}>
                    <StatusPill status={report.selectedStatus} />
                  </View>
                  <InfoRow
                    label="سود این ماه (سهم از استخر)"
                    value=<Money value={report.monthProfit} />
                    tone={theme.primary}
                  />
                  <InfoRow label="کل واریزی‌ها تا امروز" value=<Money value={report.totalContributions} /> />
                  <InfoRow label="سودِ تا امروز" value=<Money value={report.distributedProfit} /> />
                  <InfoRow label="سود کلی (نمایشی)" value=<Money value={report.totalProfitAll} /> />
                  <InfoRow label="موجودی کلی" value=<Money value={report.combinedWithOnLoan} /> strong />
                  {year * 12 + month < data.settings.fundLoanStartYear * 12 + data.settings.fundLoanStartMonth ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      یادداشت: سود تقسیمی ماهانه از {JALALI_MONTHS[data.settings.fundLoanStartMonth - 1]}{' '}
                      {toFaDigits(data.settings.fundLoanStartYear)} (شروع چرخه) آغاز می‌شود.
                    </ThemedText>
                  ) : null}
                  <ThemedText type="small" themeColor="textSecondary">
                    تاریخ صدور: {formatJalaliShort(todayISO())} · صندوق قرض‌الحسنه شب‌زنده‌داران
                  </ThemedText>
                </View>
              ) : (
                <ThemedText type="smallBold" themeColor="warning">
                  ☝ اول از فهرست پایین، روی اسم عضو بزنید.
                </ThemedText>
              )}
              <View style={{ flexDirection: 'row-reverse', gap: Spacing.two, marginTop: Spacing.two, width: '100%', flexWrap: 'wrap' }}>
                <AppButton
                  label="📋 کپی متن کارنامه"
                  onPress={() => {
                    if (!report) return;
                    const text =
                      `کارنامهٔ ${report.member.fullName} — ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}\n` +
                      `مقرر ماه: ${formatRial(report.selectedDue)} ریال\n` +
                      `واریزی تأییدشده: ${formatRial(report.selectedPaid)} ریال\n` +
                      `وضعیت: ${DUE_STATUS_LABELS[report.selectedStatus]}\n` +
                      `سود این ماه: ${formatRial(report.monthProfit)} ریال\n` +
                      `کل واریزی‌ها تا امروز: ${formatRial(report.totalContributions)} ریال\n` +
                      `سودِ تا امروز: ${formatRial(report.distributedProfit)} ریال\n` +
                      `موجودی کلی: ${formatRial(report.combinedWithOnLoan)} ریال`;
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
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>📈 کل واریزی‌ها و سود کلی — از ابتدا تا الان</SectionTitle>
              <ThemedText type="small" themeColor="textSecondary">
                «کل واریزی‌ها» = ماندهٔ پایه + واریزی‌های تأییدشده تا ماه انتخابی؛ «سود کلی» = سود قراردادی ناخالص
                + سهمش از سودِ کامل وامِ داده‌شده (حتی اقساط بعدی).
              </ThemedText>
              <InfoRow label="کل واریزی‌ها تا الان" value=<Money value={report.totalContributions} /> />
              <InfoRow
                label="سود کلی — از ابتدا (شامل اقساط بعدی وامِ داده‌شده)"
                value=<Money value={report.totalProfitAll} />
              />
              <InfoRow
                label="موجودی کلی (= کل واریزی + سود کلی)"
                value=<Money value={report.combinedWithOnLoan} />
              />
            </Card>

            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>💰 اگر این ماه تسویه کنید</SectionTitle>
              <ThemedText type="small" themeColor="textSecondary">
                مبلغی که این ماه به شما پرداخت می‌شود: واریزی‌ها + سودِ تا امروز (فقط ماه‌های سپری‌شده — ماه‌های آینده
                نه) − سهمتان از ماندهٔ بدهی بانک.
              </ThemedText>
              <InfoRow label="واریزی‌های انجام‌شده" value=<Money value={st?.contributions ?? 0} /> />
              <InfoRow
                label="سود کلی قراردادی (نمایشی — شامل ماه‌های آینده)"
                value=<Money value={report.totalProfitAll} />
              />
              <InfoRow label="سودِ تا امروز (قابل پرداخت)" value=<Money value={st?.collectedProfit ?? 0} /> />
              <InfoRow
                label={`سهمتان از ماندهٔ بدهی بانک (${toFaDigits(st?.bankRemainingCount ?? 0)} قسط)`}
                value=<Money value={st?.bankShare ?? 0} />
                tone={theme.danger}
              />
              <InfoRow label="➡ مبلغ قابل پرداخت نهایی" value=<Money value={st?.netPayout ?? 0} /> strong tone={theme.primary} />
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

            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>کل واریزی</SectionTitle>
              <InfoRow label="کل واریزی‌های عضو" value=<Money value={report.totalContributions} /> strong />
              <InfoRow label="در انتظار تأیید (شمرده نمی‌شود)" value=<Money value={report.pendingTotal} /> tone={theme.warning} />
            </Card>

            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>سود قراردادی (جدا از واریزی)</SectionTitle>
              <InfoRow label="سود هر سهم — ناخالص" value=<Money value={report.profitPerShare} /> strong />
              <InfoRow label="سود هر سهم — خالص" value=<Money value={report.profitPerShareNet} /> />
              <ThemedText type="small" themeColor="textSecondary">
                «ناخالص» یعنی کل سود قراردادهای وام، شامل سود اقساطی که هنوز وصول نشده و قرار است بعداً حساب شود
                (طلبکاری وام‌ها). «خالص» یعنی فقط سودی که تاکنون واقعاً وصول شده. مبنا و محاسبهٔ سود اعضا «ناخالص» است.
              </ThemedText>
              {report.forfeitedMonths > 0 ? (
                <InfoRow
                  label={`ماه‌های بدون سود (صفر) — ${toFaDigits(report.forfeitedMonths)} ماه`}
                  value={`− ${formatRial(report.forfeitedProfit)}`}
                  tone={theme.danger}
                />
              ) : null}
              <InfoRow
                label={`سود قراردادی ${toFaDigits(report.member.shares)} سهم عضو (منهای ماه‌های صفرشده)`}
                value=<Money value={report.memberProfit} />
                strong
              />
            </Card>

            {report.forfeitedMonths > 0 ? (
              <Card style={{ gap: Spacing.one, borderWidth: 2, borderColor: theme.danger }}>
                <SectionTitle>⚠ اطلاع مهم — سود برخی ماه‌ها صفر شد</SectionTitle>
                <ThemedText type="small">
                  چون مبلغ مقرر برخی ماه‌ها تا پایان همان ماه (با جمع همهٔ نوبت‌های واریز) واریز نشده، سود ماهانهٔ فقط همان ماه‌ها
                  صفر شده است ({toFaDigits(report.forfeitedMonths)} ماه). برای ماه‌های بدون تأخیر، سود کامل است.
                </ThemedText>
                {report.rows.some((r) => r.profitForfeited) ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    ماه‌ها:{' '}
                    {report.rows
                      .filter((r) => r.profitForfeited)
                      .map((r) => `${JALALI_MONTHS[r.month - 1]} ${toFaDigits(r.year)}`)
                      .join('، ')}
                  </ThemedText>
                ) : null}
              </Card>
            ) : null}

            {memberPenalty > 0 ? (
              <Card style={{ gap: Spacing.one, borderWidth: 2, borderColor: theme.warning }}>
                <SectionTitle>⚠ جریمهٔ دیرکرد اقساط</SectionTitle>
                <ThemedText type="small">
                  به‌دلیل تأخیر در پرداخت اقساط، جریمهٔ دیرکرد <Money value={memberPenalty} /> محاسبه شده است. برای جلوگیری از افزایش
                  جریمه، اقساط معوق را پرداخت کنید.
                </ThemedText>
              </Card>
            ) : null}

            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>جمع محاسباتی (جدا نگه‌داشته)</SectionTitle>
              <InfoRow label="کل واریزی + سود قراردادی" value=<Money value={report.combinedCalc} /> strong />
              <InfoRow label="توجه" value="سود ممکن است هنوز وصول نشده باشد؛ وام‌های عضو جدا (بدهی او) محاسبه می‌شوند." />
            </Card>

            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>وام‌های دریافتی (بدهی به صندوق)</SectionTitle>
              {(() => {
                const loans = memberLoans(data, report.member.username);
                if (loans.length === 0) {
                  return (
                    <ThemedText type="small" themeColor="textSecondary">
                      وامی ثبت نشده است.
                    </ThemedText>
                  );
                }
                const today = todayISO();
                let debtTotal = 0;
                let overdueTotal = 0;
                const items = loans.map((l) => {
                  const s = loanSchedule(l, year, month, today);
                  debtTotal += s.remainingTotal;
                  overdueTotal += s.overdueAmount;
                  return (
                    <View key={l.id} style={styles.infoRow}>
                      <ThemedText type="small" themeColor="textSecondary">
                        {l.id}
                      </ThemedText>
                      <ThemedText type="smallBold" style={{ color: theme.danger }}>
                        <Money value={s.remainingTotal} />
                        {s.overdueAmount > 0 ? ` (معوق: ${formatRial(s.overdueAmount)})` : ''}
                      </ThemedText>
                    </View>
                  );
                });
                return (
                  <>
                    {items}
                    <InfoRow label="جمع بدهی وام‌ها (مانده)" value=<Money value={debtTotal} /> strong tone={theme.danger} />
                    {overdueTotal > 0 ? (
                      <InfoRow label="معوق تا امروز" value=<Money value={overdueTotal} /> tone={theme.danger} />
                    ) : null}
                    <InfoRow label="سود نقدی پرداخت‌شده" value="ثبت نشده" />
                    <ThemedText type="small" themeColor="textSecondary">
                      وام‌ها «بدهی» عضو به صندوق‌اند و به موجودی شخصی او اضافه نمی‌شوند.
                    </ThemedText>
                  </>
                );
              })()}
            </Card>


            {/* سابقهٔ وام‌ها — فعال + تسویه‌شده/فسخ‌شده (برای مدیر/حسابدار و خود عضو) */}
            {report && memberLoanHistory(data, report.member.username).length > 0 ? (
              <Card style={{ gap: Spacing.two }}>
                <SectionTitle>📑 سابقهٔ وام‌ها</SectionTitle>
                {memberLoanHistory(data, report.member.username).map((l) => (
                  <View key={l.id} style={{ gap: 2 }}>
                    <ThemedText type="smallBold">
                      {l.id} — اصل {formatRial(l.principal)} · {l.installments} قسط ({l.paidInstallments} پرداختی){' '}
                      <ThemedText
                        type="small"
                        style={{ color: (l.status ?? 'active') === 'active' ? theme.primary : l.status === 'settled' ? theme.success : theme.danger }}
                      >
                        {(l.status ?? 'active') === 'active' ? '● فعال' : l.status === 'settled' ? '● تسویه‌شده' : '● فسخ‌شده'}
                      </ThemedText>
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {l.disbursedAt ? `واریزی ${formatJalaliShort(l.disbursedAt)}` : 'تاریخ واریزی ندارد'}
                      {l.closedAt ? ` — بایگانی ${formatJalaliShort(l.closedAt)}` : ''}
                    </ThemedText>
                  </View>
                ))}
                <ThemedText type="small" themeColor="textSecondary">
                  وام‌های تسویه‌شده/فسخ‌شده حذف نمی‌شوند و برای همیشه در سابقه می‌مانند.
                </ThemedText>
              </Card>
            ) : null}

            {/* کیف پول و تاریخچهٔ تراکنش‌ها — دسته‌ها جدا، بدون ادغام */}
            {ledger ? (
              <Card style={{ gap: Spacing.two }}>
                <SectionTitle>👛 کیف پول و تاریخچهٔ تراکنش‌ها</SectionTitle>
                <ThemedText type="small" themeColor="textSecondary">
                  ماندهٔ تراکمی فقط از «واریزهای تأییدشده + ماندهٔ پایه» است؛ وام بدهی است و روی مانده اثر ندارد؛ سود و کسری جدا
                  نشان داده می‌شوند.
                </ThemedText>
                <InfoRow label="ماندهٔ تراکمی (پایه + واریزهای تأییدشده)" value=<Money value={ledger.balance} /> strong />
                <InfoRow label="جمع واریزهای تأییدشده" value=<Money value={ledger.totals.deposits} /> />
                <InfoRow label="واریزهای در انتظار بررسی" value=<Money value={ledger.totals.pending} /> />
                <InfoRow label="جمع کسری ماه‌ها" value=<Money value={ledger.totals.shortages} /> tone={theme.danger} />
                <InfoRow label="سود قراردادی تعلق‌گرفته" value=<Money value={ledger.totals.profit} /> />
                <InfoRow label="وام دریافتی / اقساط پرداختی" value={`${formatRial(ledger.totals.loanReceived)} / ${formatRial(ledger.totals.loanInstallments)}`} />
                <View style={{ flexDirection: 'row-reverse', gap: Spacing.two, flexWrap: 'wrap' }}>
                  <AppButton label="📖 مشاهدهٔ همهٔ تراکنش‌ها" variant="secondary" onPress={() => setLedgerOpen(true)} />
                  <AppButton
                    label="📊 خروجی اکسل"
                    variant="ghost"
                    onPress={() =>
                      downloadExcel(`sandogh-ledger-${ledger.member.username}`, [
                        {
                          title: `تاریخچهٔ تراکنش‌ها — ${ledger.member.fullName}`,
                          headers: ['تاریخ', 'شرح', 'مبلغ (ریال)', 'اثر در مانده', 'مانده (ریال)', 'وضعیت'],
                          rows: ledger.rows.map((r) => [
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
              </Card>
            ) : null}

            <AppButton label="📄 ریز واریزهای ماهانه (صفحهٔ جدا)" onPress={() => setRowsOpen(true)} />
          </View>
        )}

        {/* ناحیهٔ خروجی PDF — خارج از صفحه؛ خلاصه + ریز ماه‌ها */}
        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader title={`گزارش عضو — ${report?.member.fullName ?? ''}`} />
          {report ? (
            <View style={{ gap: Spacing.two, marginTop: Spacing.three }}>
              <InfoRow label="ماه انتخابی" value={`${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`} />
              <InfoRow label="کل واریزی‌های عضو" value=<Money value={report.totalContributions} /> />
              <InfoRow label="سود قراردادی (جدا)" value=<Money value={report.memberProfit} /> />
              <InfoRow label="کل واریزی + سود قراردادی" value=<Money value={report.combinedCalc} /> />
              <SectionTitle>ریز واریزهای ماهانه</SectionTitle>
              <RowsTable rows={report.rows} />
            </View>
          ) : null}
        </View>

        {/* ناحیهٔ خروجی «کارنامهٔ ماهانه» — بیرون از صفحه (الگوی ثابت خروجی‌ها؛ عکس از داخل مودال سفید می‌شد) */}
        <View ref={slipRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader
            title={`کارنامهٔ ماهانه — ${report?.member.fullName ?? ''}`}
            subtitle={`ماه ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)} · کد عضو: ${toFaDigits(report?.member.code ?? '')} · ${toFaDigits(report?.member.shares ?? 0)} سهم · تاریخ صدور: ${formatJalaliShort(todayISO())}`}
          />
          {report ? (
            <View style={{ gap: Spacing.two, marginTop: Spacing.three }}>
              <InfoRow label="مبلغ مقرر این ماه" value=<Money value={report.selectedDue} /> />
              <InfoRow label="واریزی تأییدشدهٔ این ماه" value=<Money value={report.selectedPaid} /> />
              <InfoRow label="در انتظار تأیید" value=<Money value={report.selectedPending} /> />
              <InfoRow label="کسری ماهِ سررسیدشده" value=<Money value={report.selectedShortage} /> />
              <InfoRow label="وضعیت" value={DUE_STATUS_LABELS[report.selectedStatus]} />
              <InfoRow label="سود این ماه (سهم از استخر)" value=<Money value={report.monthProfit} /> />
              <InfoRow label="کل واریزی‌ها تا امروز" value=<Money value={report.totalContributions} /> />
              <InfoRow label="سودِ تا امروز" value=<Money value={report.distributedProfit} /> />
              <InfoRow label="سود کلی (نمایشی)" value=<Money value={report.totalProfitAll} /> />
              <InfoRow label="موجودی کلی" value=<Money value={report.combinedWithOnLoan} /> strong />
              {year * 12 + month < data.settings.fundLoanStartYear * 12 + data.settings.fundLoanStartMonth ? (
                <ThemedText type="small" themeColor="textSecondary">
                  یادداشت: سود تقسیمی ماهانه از {JALALI_MONTHS[data.settings.fundLoanStartMonth - 1]}{' '}
                  {toFaDigits(data.settings.fundLoanStartYear)} (شروع چرخه) آغاز می‌شود.
                </ThemedText>
              ) : null}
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
            subtitle={`نام کاربری: ${report?.member.username ?? ''} · ${toFaDigits(report?.member.shares ?? 0)} سهم · تاریخ صدور: ${formatJalaliShort(todayISO())}`}
          />
          {report ? (
            <View style={{ gap: Spacing.two, marginTop: Spacing.three }}>
              <SectionTitle>خلاصهٔ مالی عضو</SectionTitle>
              <InfoRow label="ماندهٔ پایه تا پایان آبان ۱۴۰۵" value=<Money value={report.baseUntilAban} /> />
              <InfoRow label="جمع واریزهای تأییدشده (از آذر ۱۴۰۵)" value=<Money value={report.monthlyPaidTotal} /> />
              <InfoRow label="کل واریزی عضو" value=<Money value={report.totalContributions} /> strong />
              <InfoRow label="سود قراردادی سهم‌ها (خالص)" value=<Money value={report.memberProfit} /> />
              <InfoRow label="جمع محاسباتی (کل واریزی + سود)" value=<Money value={report.combinedCalc} /> strong />
              {report.pendingTotal > 0 ? (
                <InfoRow label="واریزهای در انتظار بررسی (پس از تأیید اضافه می‌شود)" value=<Money value={report.pendingTotal} /> />
              ) : null}
              <SectionTitle>بدهی وام‌ها (در صورت تسویه کسر می‌شود)</SectionTitle>
              {(() => {
                const loans = memberLoans(data, report.member.username);
                if (loans.length === 0) return <InfoRow label="وام جاری" value="ندارد" />;
                let debt = 0;
                const rows = loans.map((l) => {
                  const sched = loanSchedule(l, report.selectedYear, report.selectedMonth, todayISO());
                  debt += sched.remainingTotal;
                  return (
                    <InfoRow key={l.id} label={`وام ${l.id} — ${l.borrowerName}`} value=<Money value={sched.remainingTotal} /> />
                  );
                });
                return (
                  <>
                    {rows}
                    <InfoRow label="جمع ماندهٔ بدهی وام‌ها" value=<Money value={debt} /> strong tone={theme.danger} />
                    <InfoRow label="ماندهٔ نهایی قابل تسویه (جمع محاسباتی − بدهی وام)" value=<Money value={report.combinedCalc - debt} /> strong />
                  </>
                );
              })()}
              <ThemedText type="small" themeColor="textSecondary">
                سود ماه‌های آینده تا روز تسویه جداً محاسبه و اعلام می‌شود. وام‌ها «بدهی» عضو به صندوق‌اند و به موجودی شخصی او
                اضافه نمی‌شوند.
              </ThemedText>
              <View style={{ marginTop: Spacing.four, flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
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
            {ledger?.rows.map((r, i) => (
              <View key={`${r.dateLabel}-${r.kind}-${i}`} style={styles.ledgerRow}>
                <ThemedText type="small" themeColor="textSecondary" style={{ width: '20%' }}>
                  {r.dateLabel}
                </ThemedText>
                <ThemedText type="small" style={{ width: '46%' }}>
                  {r.label}
                </ThemedText>
                <ThemedText type="small" style={{ width: '30%', textAlign: 'left' }}>
                  {r.balanceDelta !== 0 ? `${r.balanceDelta > 0 ? '+' : '−'} ` : ''}
                  {formatRial(r.amount)}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={{ width: '100%', textAlign: 'left' }}>
                  مانده: {formatRial(r.balanceAfter)} — {r.status}
                </ThemedText>
              </View>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  ledgerRow: {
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
  header: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: Spacing.two },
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
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  modalContent: { padding: Spacing.three, paddingTop: 0, gap: Spacing.two },
});
