/**
 * صفحهٔ «گزارش هر عضو» — واریزی‌ها، کسری‌ها و سود قراردادی (جدا).
 *
 * کل واریزی = ماندهٔ پایه تا پایان آبان ۱۴۰۵ + واریزی‌های ماهانه از آذر تا ماه انتخابی.
 * سود قراردادی جدا نمایش داده می‌شود و ممکن است وصول نشده باشد.
 */

import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MemberPicker } from '@/shared/components/member-picker';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ThemedText } from '@/shared/components/themed-text';
import { Card, EmptyState, SectionTitle, TableHead, ZebraRow } from '@/shared/components/ui';
import { ExportHeader, PdfButton, useExportRef } from '@/shared/components/pdf-button';
import { StatusPill } from '@/shared/components/status-pill';
import { SyncButton } from '@/shared/components/sync-button';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { ERA_START, memberReport } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { formatNumber, formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';

function InfoRow({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: string }) {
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

export default function MemberReportScreen() {
  const { data } = useApp();
  const theme = useTheme();
  const exportRef = useExportRef();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [year, setYear] = useState<number>(ERA_START.year);
  const [month, setMonth] = useState<number>(ERA_START.month);

  const report = useMemo(
    () => (memberId ? memberReport(data, memberId, year, month) : null),
    [data, memberId, year, month],
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText type="subtitle">گزارش هر عضو</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              واریزی‌ها، کسری‌ها و سود قراردادی (جدا از هم)
            </ThemedText>
          </View>
          {report ? (
            <PdfButton captureRef={exportRef} filename={`sandogh-member-${report.member.id}.pdf`} />
          ) : null}
          <SyncButton />
        </View>

        <MemberPicker members={data.members} selectedId={memberId} onSelect={setMemberId} label="انتخاب عضو" />

        <ThemedText type="smallBold" themeColor="textSecondary">
          گزارش تا ماه
        </ThemedText>
        <MonthYearPicker year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />

        {!report ? (
          <EmptyState title="عضوی انتخاب کنید" message="با انتخاب عضو، گزارش مالی او نمایش داده می‌شود." />
        ) : (
          <View ref={exportRef} collapsable={false} style={{ gap: Spacing.three }}>
            <ExportHeader
              title={`گزارش ${report.member.fullName}`}
              subtitle={`تا ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)} · ${formatNumber(report.shareCount)} سهم`}
            />
            {/* خلاصهٔ ماه انتخابی */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>
                {report.member.fullName} ({report.member.code})
              </SectionTitle>
              <InfoRow label="تعداد سهم" value={`${formatNumber(report.shareCount)} سهم`} />
              <InfoRow label="مبلغ مقرر ماهانهٔ عضو" value={formatRial(report.shareCount * report.ratePerShare)} />
              <InfoRow label={`واریزی ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`} value={formatRial(report.selectedPaid)} strong />
              <InfoRow
                label="کسری همان ماه"
                value={formatRial(report.selectedShortage)}
                tone={report.selectedShortage > 0 ? theme.danger : undefined}
              />
              {report.selectedPending > 0 ? (
                <InfoRow
                  label="در انتظار تأیید (همان ماه)"
                  value={formatRial(report.selectedPending)}
                  tone={theme.warning}
                />
              ) : null}
              <View style={styles.infoRow}>
                <ThemedText type="small" themeColor="textSecondary">
                  وضعیت ماه انتخابی
                </ThemedText>
                <StatusPill status={report.selectedStatus} />
              </View>
            </Card>

            {/* کل واریزی */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>کل واریزی تا ماه انتخابی</SectionTitle>
              <InfoRow
                label={`ماندهٔ پایه تا پایان آبان ۱۴۰۵ (${formatNumber(report.shareCount)} سهم × ${formatRial(data.settings.basePerShareUntilAban1405)})`}
                value={formatRial(report.baseUntilAban)}
              />
              <InfoRow
                label={`جمع واریزی‌های ماهانه (از آذر ۱۴۰۵ تا ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)})`}
                value={formatRial(report.monthlyPaidTotal)}
              />
              <InfoRow label="کل واریزی" value={formatRial(report.totalContributions)} strong />
              {report.pendingTotal > 0 ? (
                <InfoRow label="در انتظار تأیید حسابدار (شمرده نمی‌شود)" value={formatRial(report.pendingTotal)} tone={theme.warning} />
              ) : null}
              <ThemedText type="small" themeColor="textSecondary">
                مبلغ پایه فقط یک‌بار در کل واریزی لحاظ می‌شود و به ردیف‌های ماهانه اضافه نمی‌شود.
              </ThemedText>
            </Card>

            {/* سود قراردادی — جدا */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>سود قراردادی (جدا از واریزی)</SectionTitle>
              <InfoRow
                label={`سود قراردادی هر سهم (${formatRial(data.settings.totalContractualProfit)} ÷ ${formatNumber(report.totalShares)} سهم)`}
                value={formatRial(report.profitPerShare)}
              />
              <InfoRow
                label={`سود قراردادی ${formatNumber(report.shareCount)} سهم این عضو`}
                value={formatRial(report.memberProfit)}
                strong
              />
              <ThemedText type="small" themeColor="textSecondary">
                سود قراردادی ممکن است هنوز وصول نشده باشد؛ این مبلغ «سود نقدی پرداخت‌شده» نیست.
              </ThemedText>
            </Card>

            {/* جمع محاسباتی */}
            <Card style={{ gap: Spacing.two, borderColor: theme.primary, borderWidth: 1 }}>
              <SectionTitle>جمع محاسباتی</SectionTitle>
              <InfoRow
                label={`کل واریزی (${formatRial(report.totalContributions)}) + سود قراردادی سهم‌ها (${formatRial(report.memberProfit)})`}
                value={formatRial(report.combinedCalc)}
                strong
              />
              <ThemedText type="small" themeColor="textSecondary">
                این عدد فقط یک جمع محاسباتی است؛ موجودی نقدی یا قابل‌برداشت عضو نیست.
              </ThemedText>
            </Card>

            {/* ریز ماه‌ها */}
            <SectionTitle>ریز واریزهای ماهانه</SectionTitle>
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              <TableHead cells={['ماه', 'واریزی تأییدشده', 'در انتظار', 'کسری', 'وضعیت']} widths={[1.4, 1.6, 1.3, 1.5, 1.3]} />
              {report.rows.map((r, i) => (
                <ZebraRow key={`${r.year}-${r.month}`} index={i}>
                  <View style={{ flex: 1.4 }}>
                    <ThemedText type="small">
                      {JALALI_MONTHS[r.month - 1]} {toFaDigits(r.year)}
                    </ThemedText>
                  </View>
                  <View style={{ flex: 1.6 }}>
                    <ThemedText type="small">{formatRial(r.paid)}</ThemedText>
                  </View>
                  <View style={{ flex: 1.3 }}>
                    <ThemedText type="small" style={{ color: r.pending > 0 ? theme.warning : theme.textSecondary }}>
                      {r.pending > 0 ? formatRial(r.pending) : '—'}
                    </ThemedText>
                  </View>
                  <View style={{ flex: 1.5 }}>
                    <ThemedText type="small" style={{ color: r.shortage > 0 ? theme.danger : theme.textSecondary }}>
                      {formatRial(r.shortage)}
                    </ThemedText>
                  </View>
                  <View style={{ flex: 1.3 }}>
                    <StatusPill status={r.status} />
                  </View>
                </ZebraRow>
              ))}
            </Card>

            <ThemedText type="small" themeColor="textSecondary">
              اگر در آینده وام عضوی نمایش داده شود، وام دریافتی «بدهی عضو به صندوق» است و به واریزی‌ها اضافه نمی‌شود.
            </ThemedText>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.three,
  },
  infoRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
});
