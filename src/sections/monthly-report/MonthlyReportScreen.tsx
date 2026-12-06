/**
 * صفحهٔ «گزارش واریز ماهانه» — خلاصهٔ ماه + جدول اعضا.
 */

import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ThemedText } from '@/shared/components/themed-text';
import { Card, EmptyState, Pill, TableHead, TextField, ZebraRow } from '@/shared/components/ui';
import { ExportHeader, PdfButton, useExportRef } from '@/shared/components/pdf-button';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { ERA_START, STATUS_LABELS, monthlyReport, type MonthStatus } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { formatNumber, formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';

const STATUS_TONES: Record<MonthStatus, 'success' | 'warning' | 'danger'> = {
  complete: 'success',
  incomplete: 'warning',
  not_paid: 'danger',
};

function SummaryCard({ label, value, tone }: { label: string; value: string; tone?: 'primary' | 'danger' }) {
  const theme = useTheme();
  return (
    <Card style={styles.summaryCard}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText style={[styles.summaryValue, tone === 'danger' ? { color: theme.danger } : { color: theme.text }]}>
        {value}
      </ThemedText>
    </Card>
  );
}

export default function MonthlyReportScreen() {
  const { data } = useApp();
  const theme = useTheme();
  const exportRef = useExportRef();
  const [year, setYear] = useState<number>(ERA_START.year);
  const [month, setMonth] = useState<number>(ERA_START.month);
  const [query, setQuery] = useState('');

  const report = useMemo(() => monthlyReport(data, year, month), [data, year, month]);

  const rows = report.rows.filter((r) => {
    const q = query.trim();
    return !q || r.member.fullName.includes(q) || r.member.code.toLowerCase().includes(q.toLowerCase());
  });

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText type="subtitle">گزارش واریز ماهانه</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {JALALI_MONTHS[month - 1]} {toFaDigits(year)}
            </ThemedText>
          </View>
          <PdfButton captureRef={exportRef} filename={`sandogh-monthly-${year}-${String(month).padStart(2, '0')}.pdf`} />
        </View>

        <MonthYearPicker year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />

        <TextField label="جستجوی نام عضو" value={query} onChangeText={setQuery} placeholder="جستجو…" />

        <View ref={exportRef} collapsable={false} style={{ gap: Spacing.three }}>
          <ExportHeader
            title={`گزارش واریز ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`}
            subtitle={`جمع مقرر: ${formatRial(report.totalDue)} · جمع واریزی: ${formatRial(report.totalPaid)} · جمع کسری: ${formatRial(report.totalShortage)}`}
          />

        {/* خلاصهٔ بالای گزارش */}
        <View style={styles.summaryGrid}>
          <SummaryCard label="تعداد اعضا" value={formatNumber(report.memberCount)} />
          <SummaryCard label="تعداد سهم‌ها" value={formatNumber(report.shareCount)} />
          <SummaryCard label="نرخ ماهانهٔ هر سهم" value={formatRial(report.ratePerShare)} />
          <SummaryCard label="جمع مبلغ مقرر" value={formatRial(report.totalDue)} />
          <SummaryCard label="جمع واریزی ثبت‌شده" value={formatRial(report.totalPaid)} />
          <SummaryCard
            label="جمع کسری"
            value={formatRial(report.totalShortage)}
            tone={report.totalShortage > 0 ? 'danger' : undefined}
          />
        </View>

        {/* جدول اعضا */}
        {rows.length === 0 ? (
          <EmptyState title="عضوی پیدا نشد" message="عبارت دیگری جستجو کنید." />
        ) : (
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <TableHead cells={['نام عضو', 'سهم', 'واریزی ماه', 'کسری ماه', 'وضعیت']} widths={[2.4, 0.8, 1.8, 1.8, 1.2]} />
            {rows.map((r, i) => (
              <ZebraRow key={r.member.id} index={i}>
                <View style={{ flex: 2.4 }}>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {r.member.fullName}
                  </ThemedText>
                </View>
                <View style={{ flex: 0.8 }}>
                  <ThemedText type="small">{formatNumber(r.member.shares)}</ThemedText>
                </View>
                <View style={{ flex: 1.8 }}>
                  <ThemedText type="small">{formatRial(r.paid)}</ThemedText>
                </View>
                <View style={{ flex: 1.8 }}>
                  <ThemedText type="small" style={{ color: r.shortage > 0 ? theme.danger : theme.textSecondary }}>
                    {formatRial(r.shortage)}
                  </ThemedText>
                </View>
                <View style={{ flex: 1.2 }}>
                  <Pill label={STATUS_LABELS[r.status]} tone={STATUS_TONES[r.status]} />
                </View>
              </ZebraRow>
            ))}
            <View style={[styles.totalsRow, { backgroundColor: theme.backgroundSelected }]}>
              <ThemedText type="smallBold">جمع: {formatRial(report.totalPaid)} واریزی</ThemedText>
              <ThemedText type="smallBold" style={{ color: report.totalShortage > 0 ? theme.danger : theme.text }}>
                {formatRial(report.totalShortage)} کسری
              </ThemedText>
            </View>
          </Card>
        )}
        </View>

        <ThemedText type="small" themeColor="textSecondary">
          واریزی‌های «اعلامی» (بدون فیش) نیز در جمع واریزی ثبت‌شده لحاظ شده‌اند؛ تفکیک آن‌ها در صفحهٔ «ثبت واریز» مشخص است.
        </ThemedText>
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
  summaryGrid: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  summaryCard: {
    flexGrow: 1,
    flexBasis: '30%',
    gap: Spacing.one,
  },
  summaryValue: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'right',
  },
  totalsRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
});
