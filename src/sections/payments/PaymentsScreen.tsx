/**
 * صفحهٔ «واریز ماهانه» — ادغام «ثبت واریز» و «گزارش ماهانه» در یک صفحه.
 * بالای صفحه: خلاصهٔ ماه (مقرر/واریزی/در انتظار/کسری) · با کلیک روی نام هر عضو پنل واریزش باز می‌شود.
 * خروجی PDF در دو فایل جدا: «گزارش ماه» و «ریز واریزهای ثبت‌شده» (دستور: قاطی نشوند).
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { FOCUS_PAYMENT_EVENT } from '@/shared/components/pending-review-banner';
import { isMonthLocked, monthLockKey } from '@/shared/domain/lock';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { confirmDialog } from '@/shared/utils/dialog';
import { downloadExcel } from '@/shared/utils/excel';
import { AppButton, Card, EmptyState, Money, Pill, TableHead, TextField, ZebraRow } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, exportAreaStyle, useExportRef } from '@/shared/components/pdf-button';
import { StatusPill } from '@/shared/components/status-pill';
import { SyncBadge } from '@/shared/components/sync-badge';
import { SyncButton } from '@/shared/components/sync-button';
import { DUE_STATUS_LABELS, ERA_START, monthlyReport } from '@/shared/domain/calc';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { PAYMENT_METHODS } from '@/shared/domain/types';
import { formatNumber, formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, formatJalaliShort, isoToJalali, todayISO } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

import { MemberPaymentPanel } from './MemberPaymentPanel';

function SummaryBox({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <View style={styles.summaryBox}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="smallBold" style={tone ? { color: tone } : undefined}>
        {value}
      </ThemedText>
    </View>
  );
}

export default function PaymentsScreen() {
  const { data, updateSettings } = useApp();
  const { user } = useAuth();
  const theme = useTheme();
  const exportRef = useExportRef();
  /** ناحیهٔ خروجی «ریز واریزها» — جدا از گزارش ماه تا در دو فایلِ مجزا نرود (دستور حسابدار) */
  const detailRef = useExportRef();

  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  /** واریزی که از هشدار «بررسی» انتخاب شده — کارتش چشمک می‌زند */
  const [highlightPaymentId, setHighlightPaymentId] = useState<string | null>(null);
  /** فیلتر پیگیری ماه: همه · کسری‌دار · واریز نکرده · معوق · در حال بررسی */
  const [filter, setFilter] = useState<'all' | 'shortage' | 'awaiting' | 'overdue' | 'review'>('all');

  // از هشدار «واریزی برای بررسی»: باز کردن همان عضو و چشمک زدن همان واریز
  useEffect(() => {
    const onFocus = (e: Event) => {
      const detail = (e as CustomEvent<{ memberId: string; paymentId: string }>).detail;
      if (!detail) return;
      setExpandedId(detail.memberId);
      setHighlightPaymentId(detail.paymentId);
    };
    if (typeof window !== 'undefined') window.addEventListener(FOCUS_PAYMENT_EVENT, onFocus);
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener(FOCUS_PAYMENT_EVENT, onFocus);
    };
  }, []);

  // ماه گزارش (پیش‌فرض: ماه جاری، حداقل شروع دوره)
  const t0 = isoToJalali(todayISO());
  const initial =
    t0.jy > ERA_START.year || (t0.jy === ERA_START.year && t0.jm >= ERA_START.month)
      ? { y: t0.jy, m: t0.jm }
      : { y: ERA_START.year, m: ERA_START.month };
  const [year, setYear] = useState<number>(initial.y);
  const [month, setMonth] = useState<number>(initial.m);

  const memberName = (id: string) => data.members.find((m) => m.id === id)?.fullName ?? '—';

  const report = useMemo(() => monthlyReport(data, year, month), [data, year, month]);
  const rowOf = (id: string) => report.rows.find((r) => r.member.id === id);

  const members = useMemo(() => {
    const q = query.trim();
    return [...data.members]
      .sort((a, b) => a.code.localeCompare(b.code))
      .filter(
        (m) => !q || m.fullName.includes(q) || m.username.includes(q) || m.phone.includes(q) || m.code.toLowerCase().includes(q.toLowerCase()),
      )
      .filter((m) => {
        const row = report.rows.find((r) => r.member.id === m.id);
        if (filter === 'all') return true;
        if (filter === 'shortage') return (row?.shortage ?? 0) > 0;
        if (filter === 'awaiting') return row?.status === 'none' || row?.status === 'awaiting';
        return row?.status === filter;
      });
  }, [data.members, query, filter, report]);

  const allPayments = useMemo(
    () => [...data.payments].sort((a, b) => (a.year === b.year ? b.month - a.month : b.year - a.year)),
    [data.payments],
  );
  const grandConfirmed = allPayments.filter((p) => p.review === 'confirmed').reduce((s, p) => s + p.amount, 0);
  const grandMatched = allPayments.filter((p) => p.review === 'confirmed' && p.bankMatched).reduce((s, p) => s + p.amount, 0);
  const monthMatched = data.payments.filter((p) => p.review === 'confirmed' && p.bankMatched && p.year === year && p.month === month).reduce((s, p) => s + p.amount, 0);
  const grandPending = allPayments.filter((p) => p.review === 'pending').reduce((s, p) => s + p.amount, 0);

  // عضو: فقط پرداخت‌های خودش (ثبت واریز + فیش و توضیحات + تاریخچه)
  const myMember = user?.role === 'member' ? data.members.find((m) => m.id === user.memberId) : null;
  if (myMember) {
    return (
      <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader title="پرداخت‌های من" subtitle="ثبت واریز، ارسال فیش و توضیحات — تاریخچهٔ واریزهای قبل">
            <AppButton label="📚 آرشیو رسیدها" variant="secondary" onPress={() => router.push('/receipts-archive')} />
            <SyncButton />
            <AppButton label="🧾 آرشیو فیش‌ها" variant="secondary" onPress={() => router.push('/receipts-archive?kind=deposit')} />
          </ScreenHeader>
          <MemberPaymentPanel member={myMember} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader
          title="واریز ماهانه"
          subtitle="ثبت واریز + گزارش ماه — روی نام هر عضو بزنید تا پنل واریزش باز شود"
        >
          {/* دو خروجی جدا: «گزارش ماه» و «ریز واریزها» — دیگر در یک فایل قاطی نمی‌شوند */}
          <PdfButton
            captureRef={exportRef}
            label="گزارش ماه"
            filename={`sandogh-monthly-${year}-${String(month).padStart(2, '0')}.pdf`}
          />
            <SendPdfButton
              captureRef={exportRef}
              label="گزارش ماه"
              filename={`sandogh-monthly-${year}-${String(month).padStart(2, '0')}.pdf`}
            />
            <PdfButton captureRef={detailRef} label="ریز واریزها" filename="sandogh-payments-detail.pdf" />
            <SendPdfButton captureRef={detailRef} label="ریز واریزها" filename="sandogh-payments-detail.pdf" />
            <AppButton
              label="📊 خروجی اکسل"
              variant="secondary"
              onPress={() =>
                downloadExcel(`sandogh-monthly-${year}-${String(month).padStart(2, '0')}`, [
                  {
                    title: `واریز ماهانه — ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`,
                    headers: ['نام', 'نام کاربری', 'سهم', 'مقرر (ریال)', 'واریزی (ریال)', 'در انتظار (ریال)', 'کسری (ریال)', 'وضعیت'],
                    rows: report.rows.map((r) => [
                      r.member.fullName,
                      r.member.username,
                      String(r.member.shares),
                      String(r.due),
                      String(r.paid),
                      String(r.pending),
                      String(r.shortage),
                      DUE_STATUS_LABELS[r.status],
                    ]),
                  },
                ])
              }
            />
          <AppButton label="📚 آرشیو رسیدها" variant="secondary" onPress={() => router.push('/receipts-archive')} />
          <SyncButton />
        </ScreenHeader>

        <MonthYearPicker
          year={year}
          month={month}
          onChange={(y, m) => {
            setYear(y);
            setMonth(m);
          }}
        />

        {/* قفل/باز کردن ماه (مدیر/حسابدار) */}
        <View style={styles.lockRow}>
          {isMonthLocked(data.settings.lockedMonths, year, month) ? (
            <AppButton
              label={`🔓 باز کردن قفل ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`}
              variant="secondary"
              onPress={() => {
                const key = monthLockKey(year, month);
                confirmDialog('باز کردن قفل ماه', `ثبت و ویرایش واریزهای ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)} دوباره باز شود؟`, () => {
                  updateSettings({ lockedMonths: (data.settings.lockedMonths ?? []).filter((k) => k !== key) });
                });
              }}
            />
          ) : (
            <AppButton
              label={`🔒 قفل ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`}
              variant="secondary"
              onPress={() => {
                const key = monthLockKey(year, month);
                confirmDialog('قفل ماه', `پس از قفل، ثبت/ویرایش واریز برای ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)} بسته می‌شود (تأیید واریزها باز می‌مانَد). قفل شود؟`, () => {
                  updateSettings({ lockedMonths: [...new Set([...(data.settings.lockedMonths ?? []), key])] });
                });
              }}
            />
          )}
          {(data.settings.lockedMonths ?? []).length > 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              ماه‌های قفل: {(data.settings.lockedMonths ?? []).map((k) => toFaDigits(k.replace('-', '/'))).join('، ')}
            </ThemedText>
          ) : null}
        </View>

        {/* خلاصهٔ ماه انتخابی (گزارش ماهانه) */}
        <Card style={{ gap: Spacing.two }}>
          <ThemedText type="smallBold">
            {JALALI_MONTHS[month - 1]} {toFaDigits(year)}
          </ThemedText>
          <View style={styles.summaryGrid}>
            <SummaryBox label="تعداد اعضا / سهم‌ها" value={`${formatNumber(report.memberCount)} / ${formatNumber(report.shareCount)}`} />
            <SummaryBox label="نرخ ماهانهٔ هر سهم" value=<Money value={report.ratePerShare} /> />
            <SummaryBox label="جمع مبلغ مقرر" value=<Money value={report.totalDue} /> />
            <SummaryBox label="واریزی تأییدشده" value=<Money value={report.totalPaid} /> />
            <SummaryBox label="از این مبلغ، تطبیق‌شده با بانک" value=<Money value={monthMatched} /> />
            <SummaryBox label="از این مبلغ، فقط اعلامی" value=<Money value={report.totalPaid - monthMatched} /> />
            <SummaryBox
              label="در انتظار تأیید"
              value=<Money value={report.totalPending} />
              tone={report.totalPending > 0 ? theme.warning : undefined}
            />
            <SummaryBox label="جمع کسری" value=<Money value={report.totalShortage} /> tone={report.totalShortage > 0 ? theme.danger : undefined} />
          </View>
        </Card>

        <TextField label="جستجو" value={query} onChangeText={setQuery} placeholder="جستجوی نام یا نام کاربری…" />

        {/* فیلتر پیگیری ماه */}
        <View style={styles.filterRow}>
          {(
            [
              ['all', 'همه'],
              ['shortage', 'کسری‌دار'],
              ['awaiting', 'ثبت نشده'],
              ['overdue', 'معوق'],
              ['review', 'در حال بررسی'],
            ] as const
          ).map(([key, label]) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => setFilter(key)}
              style={({ pressed }) => [
                styles.filterChip,
                {
                  backgroundColor: filter === key ? theme.primary : theme.backgroundElement,
                  borderColor: filter === key ? theme.primary : theme.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <ThemedText type="smallBold" style={{ color: filter === key ? '#fff' : theme.textSecondary }}>
                {label}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        {/* فهرست اعضا — بازشونده (ثبت واریز + وضعیت ماه) */}
        {members.length === 0 ? (
          <EmptyState
            title={filter === 'all' ? 'عضوی پیدا نشد' : 'کسی با این وضعیت نیست'}
            message={filter === 'all' ? 'عبارت دیگری جستجو کنید.' : 'در این فیلتر عضوی نیست؛ «همه» را بزنید.'}
          />
        ) : (
          <View style={{ gap: Spacing.two }}>
            {members.map((m) => {
              const row = rowOf(m.id);
              const pendingRow = !!row && row.pending > 0;
              return (
                <Pressable
                  key={m.id}
                  accessibilityRole="button"
                  onPress={() => setExpandedId(m.id)}
                  style={({ pressed }) => [
                    styles.memberRow,
                    {
                      backgroundColor: pendingRow ? theme.warning + '26' : theme.backgroundElement,
                      borderWidth: 1,
                      borderColor: pendingRow ? theme.warning : theme.border,
                      borderRadius: 12,
                    },
                    { opacity: pressed ? 0.8 : 1 },
                  ]}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <ThemedText type="smallBold">{m.fullName}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {m.username} · {formatNumber(m.shares)} سهم
                    </ThemedText>
                    <View style={styles.rowAmounts}>
                      <View style={styles.miniAmount}>
                        <ThemedText type="small" themeColor="textSecondary">
                          واریزی ماه
                        </ThemedText>
                        {row ? <Money value={row.paid} /> : <ThemedText type="small">—</ThemedText>}
                      </View>
                      <View style={styles.miniAmount}>
                        <ThemedText type="small" themeColor="textSecondary">
                          کسری
                        </ThemedText>
                        {row ? (
                          <Money value={row.shortage} style={row.shortage > 0 ? { color: theme.danger } : undefined} />
                        ) : (
                          <ThemedText type="small">—</ThemedText>
                        )}
                      </View>
                      <View style={styles.miniAmount}>
                        <ThemedText type="small" themeColor="textSecondary">
                          در انتظار
                        </ThemedText>
                        {row && row.pending > 0 ? (
                          <Money value={row.pending} style={{ color: theme.warning }} />
                        ) : (
                          <ThemedText type="small">—</ThemedText>
                        )}
                      </View>
                    </View>
                  </View>
                  {row ? <StatusPill status={row.status} /> : null}
                  <Pill label="مشاهده و ثبت" tone="primary" />
                </Pressable>
              );
            })}
            {/* پنجرهٔ جداگانهٔ هر عضو — فقط همان شخص + دکمهٔ بستن */}
            <Modal visible={expandedId !== null} animationType="slide" onRequestClose={() => setExpandedId(null)}>
              <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
                <View style={styles.modalHeader}>
                  <ThemedText type="subtitle">
                    {members.find((mm) => mm.id === expandedId)?.fullName ?? ''}
                  </ThemedText>
                  <AppButton label="✕ بستن" variant="ghost" onPress={() => setExpandedId(null)} />
                </View>
                <ScrollView contentContainerStyle={{ padding: Spacing.three, paddingBottom: Spacing.six }}>
                  {expandedId ? (
                    <MemberPaymentPanel
                      member={members.find((mm) => mm.id === expandedId)!}
                      highlightPaymentId={highlightPaymentId}
                    />
                  ) : null}
                </ScrollView>
              </SafeAreaView>
            </Modal>
          </View>
        )}

        <ThemedText type="small" themeColor="textSecondary">
          جمع تأییدشدهٔ همهٔ ماه‌ها (روی موجودی صندوق): <Money value={grandConfirmed} />
          {'\n'}در انتظار تأیید: <Money value={grandPending} />
          {'\n'}{formatNumber(allPayments.length)} رکورد. فقط واریزی‌های «تأییدشده» روی موجودی می‌نشینند.
        </ThemedText>

        {/* ناحیهٔ خروجی PDF (بیرون از دید) — فقط گزارش ماه (ریز واریزها فایل جدا دارد) */}
        <View ref={exportRef} style={exportAreaStyle.area} collapsable={false}>
          <ExportHeader
            title={`گزارش واریز ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`}
            subtitle={`جمع مقرر: ${formatRial(report.totalDue)}\nواریزی تأییدشده: ${formatRial(report.totalPaid)}\nدر انتظار: ${formatRial(report.totalPending)}\nکسری: ${formatRial(report.totalShortage)}`}
          />
          <TableHead cells={['نام عضو', 'سهم', 'واریزی ماه انتخابی', 'کسری همان ماه', 'وضعیت']} widths={[2.4, 0.7, 2, 1.7, 1.4]} />
          {report.rows.map((r, i) => (
            <ZebraRow key={`r${r.member.id}`} index={i}>
              <View style={{ flex: 2.4 }}>
                <ThemedText type="smallBold">{r.member.fullName}</ThemedText>
              </View>
              <View style={{ flex: 0.7 }}>
                <ThemedText type="small">{formatNumber(r.member.shares)}</ThemedText>
              </View>
              <View style={{ flex: 2 }}>
                <ThemedText type="small"><Money value={r.paid} /></ThemedText>
              </View>
              <View style={{ flex: 1.7 }}>
                <ThemedText type="small"><Money value={r.shortage} /></ThemedText>
              </View>
              <View style={{ flex: 1.4 }}>
                <ThemedText type="small">
                  {DUE_STATUS_LABELS[r.status]}
                </ThemedText>
              </View>
            </ZebraRow>
          ))}
        </View>

        {/* ناحیهٔ خروجی PDF — ریز واریزهای ثبت‌شده (فایل جدا از گزارش ماه؛ دیگر قاطی نمی‌شود) */}
        <View ref={detailRef} style={exportAreaStyle.area} collapsable={false}>
          <ExportHeader
            title="ریز واریزهای ثبت‌شده"
            subtitle={`همهٔ ماه‌ها · تعداد: ${formatNumber(allPayments.length)} رکورد\nجمع تأییدشده: ${formatRial(grandConfirmed)} (تطبیق‌شده با بانک: ${formatRial(grandMatched)}) · در انتظار: ${formatRial(grandPending)}`}
          />
          <TableHead cells={['عضو', 'ماه', 'مبلغ', 'تاریخ واریز', 'روش', 'شماره پیگیری', 'بانک', 'تأیید']} widths={[1.8, 1.2, 1.6, 1.3, 0.9, 1.3, 1, 1.1]} />
          {allPayments.map((p, i) => (
            <ZebraRow key={`x${p.id}`} index={i}>
              <View style={{ flex: 1.8 }}>
                <ThemedText type="smallBold">{memberName(p.memberId)}</ThemedText>
              </View>
              <View style={{ flex: 1.2 }}>
                <ThemedText type="small">
                  {JALALI_MONTHS[p.month - 1]} {toFaDigits(p.year)}
                </ThemedText>
              </View>
              <View style={{ flex: 1.6 }}>
                <ThemedText type="small"><Money value={p.amount} /></ThemedText>
              </View>
              <View style={{ flex: 1.3 }}>
                <ThemedText type="small">{p.depositDate ? formatJalaliShort(p.depositDate) : '—'}</ThemedText>
              </View>
              <View style={{ flex: 0.9 }}>
                <ThemedText type="small">{p.method ? PAYMENT_METHODS.find((mm) => mm.key === p.method)?.label : '—'}</ThemedText>
              </View>
              <View style={{ flex: 1.3 }}>
                <ThemedText type="small">{p.trackingNumber ?? '—'}</ThemedText>
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText type="small">{p.bankMatched ? 'تطبیق‌شده' : 'اعلامی'}</ThemedText>
              </View>
              <View style={{ flex: 1.1, flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                <ThemedText type="small">
                  {p.review === 'confirmed' ? 'تأیید شد' : p.review === 'pending' ? 'در حال بررسی' : 'برگشت خورد'}
                </ThemedText>
                {p.review === 'pending' ? <SyncBadge syncedAt={p.syncedAt} /> : null}
              </View>
            </ZebraRow>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: 1,
  },
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingBottom: Spacing.six,
  },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  filterChip: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  summaryBox: {
    flexGrow: 1,
    flexBasis: '30%',
    gap: 2,
    backgroundColor: 'rgba(127,127,127,0.06)',
    borderRadius: 10,
    padding: Spacing.two,
  },
  lockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  rowAmounts: {
    flexDirection: 'row',
    gap: Spacing.three,
    marginTop: 2,
  },
  miniAmount: {
    gap: 1,
    alignItems: 'flex-start',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
  },
});
