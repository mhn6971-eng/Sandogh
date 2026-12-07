/**
 * صفحهٔ «آرشیو رسیدها» — مرور و چاپ رسیدهای واریز ماهانه و اقساط وام بر اساس عضو و ماه (گذشته و حال).
 * عضو فقط رسیدهای خودش را می‌بیند؛ مدیر/حسابدار همه را با فیلتر عضو/ماه/نوع.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExportHeader, PdfButton, SendPdfButton, exportAreaStyle, useExportRef } from '@/shared/components/pdf-button';
import { ScreenHeader } from '@/shared/components/screen-header';
import { SelectField } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, Money, Pill, TableHead, ZebraRow } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { receiptArchive, receiptLabel, receiptMonths, type ReceiptRow } from '@/shared/domain/receipts';
import { useApp } from '@/shared/domain/store';
import type { PaymentReview } from '@/shared/domain/types';
import { formatNumber, toFaDigits } from '@/shared/utils/format';
import { formatJalaliShort } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const REVIEW_LABEL: Record<PaymentReview, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  pending: { label: 'در انتظار تأیید', tone: 'warning' },
  confirmed: { label: 'تأیید شده', tone: 'success' },
  rejected: { label: 'برگشت خورده', tone: 'danger' },
};

function SummaryBox({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.summaryBox}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="smallBold" style={{ color: tone ?? theme.text }}>
        {value}
      </ThemedText>
    </View>
  );
}

/** مودال چاپ یک رسید — با خروجی PDF */
function ReceiptPrintModal({ row, onClose }: { row: ReceiptRow | null; onClose: () => void }) {
  const theme = useTheme();
  const exportRef = useExportRef();
  if (!row) return null;

  const filename = `sandogh-receipt-${row.id.replace(/[^\w-]/g, '-')}.pdf`;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={[styles.modalContainer, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.modalContent}>
          <ScreenHeader
            title="رسید"
            subtitle={`شناسهٔ رسید: ${row.id}`}
          >
            <View style={styles.headerButtons}>
              <PdfButton captureRef={exportRef} filename={filename} />
              <SendPdfButton captureRef={exportRef} filename={filename} />
              <AppButton label="بستن ✕" variant="ghost" onPress={onClose} />
            </View>
          </ScreenHeader>

          <View ref={exportRef} style={exportAreaStyle.area} collapsable={false}>
            <ExportHeader
              title={row.kind === 'deposit' ? 'رسید واریز ماهانه' : 'رسید پرداخت قسط وام'}
              subtitle={`شناسهٔ رسید: ${row.id}`}
            />
            <View style={{ gap: 6, marginTop: Spacing.two }}>
              {[
                ['نام عضو', row.memberName],
                ['بابت', receiptLabel(row)],
                ['مبلغ', <Money key="amount" value={row.amount} />],
                ['تاریخ واریز', row.date ? formatJalaliShort(row.date) : '—'],
                ['روش واریز', row.method ? (row.method === 'card' ? 'کارت به کارت' : row.method === 'sheba' ? 'شبا' : 'حساب به حساب') : '—'],
                ['شمارهٔ پیگیری', row.trackingNumber ?? '—'],
                ['وضعیت', REVIEW_LABEL[row.review].label],
                ['توضیحات', row.notes || '—'],
              ].map(([label, value]) => (
                <View key={String(label)} style={styles.detailRow}>
                  <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>
                    {label}
                  </ThemedText>
                  <ThemedText type="smallBold" style={{ flex: 2 }}>
                    {value}
                  </ThemedText>
                </View>
              ))}
            </View>
            <View style={styles.signatureRow}>
              <ThemedText type="small" themeColor="textSecondary">
                امضای صندوق‌دار: ………………
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                امضای عضو: ………………
              </ThemedText>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export default function ReceiptsArchiveScreen() {
  const theme = useTheme();
  const { user } = useAuth();
  const { data } = useApp();
  const [kindFilter, setKindFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [printRow, setPrintRow] = useState<ReceiptRow | null>(null);

  const isMember = user?.role === 'member';

  const allRows = useMemo(() => receiptArchive(data), [data]);
  const monthOptions = useMemo(() => receiptMonths(allRows), [allRows]);

  const rows = useMemo(
    () =>
      allRows.filter((r) => {
        if (isMember && r.memberId !== user?.memberId) return false;
        if (kindFilter !== 'all' && r.kind !== kindFilter) return false;
        if (monthFilter !== 'all' && `${r.year}-${r.month}` !== monthFilter) return false;
        if (!isMember && memberFilter !== 'all' && r.memberId !== memberFilter) return false;
        return true;
      }),
    [allRows, isMember, kindFilter, monthFilter, memberFilter, user?.memberId],
  );

  const sum = rows.reduce((s, r) => s + r.amount, 0);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="آرشیو رسیدها" subtitle="مرور و چاپ رسیدهای واریز و قسط — بر اساس عضو و ماه">
          <ThemedText type="small" themeColor="textSecondary">
            {isMember ? 'رسیدهای من' : `همهٔ رسیدها (${formatNumber(allRows.length)})`}
          </ThemedText>
        </ScreenHeader>

        <Card style={{ gap: Spacing.two }}>
          <View style={styles.filterGrid}>
            <View style={styles.filterCol}>
              <SelectField
                label="نوع رسید"
                value={kindFilter}
                onSelect={setKindFilter}
                options={[
                  { key: 'all', label: 'همه' },
                  { key: 'deposit', label: 'واریز ماهانه' },
                  { key: 'installment', label: 'قسط وام' },
                ]}
              />
            </View>
            <View style={styles.filterCol}>
              <SelectField
                label="ماه"
                value={monthFilter}
                onSelect={setMonthFilter}
                options={[{ key: 'all', label: 'همهٔ ماه‌ها' }, ...monthOptions]}
              />
            </View>
            {!isMember && (
              <View style={styles.filterCol}>
                <SelectField
                  label="عضو"
                  value={memberFilter}
                  onSelect={setMemberFilter}
                  options={[
                    { key: 'all', label: 'همهٔ اعضا' },
                    ...data.members.map((m) => ({ key: m.id, label: `${m.fullName} (${m.code})` })),
                  ]}
                />
              </View>
            )}
          </View>

          <View style={styles.summaryGrid}>
            <SummaryBox label="تعداد رسیدها" value={formatNumber(rows.length)} />
            <SummaryBox label="جمع مبلغ" value=<Money value={sum} /> />
          </View>
        </Card>

        {rows.length === 0 ? (
          <EmptyState title="رسیدی یافت نشد" message="با فیلترهای بالا ماه یا عضو دیگری را انتخاب کنید." />
        ) : (
          <Card style={{ gap: Spacing.one }}>
            <TableHead cells={['شناسه', 'عضو', 'بابت', 'مبلغ', 'تاریخ', 'وضعیت', 'چاپ']} widths={[1.4, 2, 1.8, 1.8, 1.5, 1.4, 1]} />
            {rows.map((r, i) => {
              const review = REVIEW_LABEL[r.review];
              return (
                <ZebraRow key={`${r.kind}-${r.id}`} index={i}>
                  <ThemedText type="small" style={{ flex: 1.4 }} numberOfLines={1}>
                    {toFaDigits(r.id)}
                  </ThemedText>
                  <ThemedText type="small" style={{ flex: 2 }} numberOfLines={1}>
                    {r.memberName}
                  </ThemedText>
                  <ThemedText type="small" style={{ flex: 1.8 }} numberOfLines={1}>
                    {receiptLabel(r)}
                  </ThemedText>
                  <ThemedText type="small" style={{ flex: 1.8 }}>
                    <Money value={r.amount} />
                  </ThemedText>
                  <ThemedText type="small" style={{ flex: 1.5 }}>
                    {r.date ? formatJalaliShort(r.date) : '—'}
                  </ThemedText>
                  <View style={{ flex: 1.4 }}>
                    <Pill label={review.label} tone={review.tone} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppButton label="🖨" variant="ghost" onPress={() => setPrintRow(r)} accessibilityLabel={`چاپ رسید ${r.id}`} />
                  </View>
                </ZebraRow>
              );
            })}
          </Card>
        )}

        <ThemedText type="small" themeColor="textSecondary">
          نکته: رسیدهای واریز بر اساس ماهِ ثبت‌شده و رسیدهای قسط بر اساس تاریخ وصول مرتب می‌شوند. برای هر رسید می‌توانید خروجی PDF بگیرید یا بفرستید.
        </ThemedText>
      </ScrollView>

      <ReceiptPrintModal row={printRow} onClose={() => setPrintRow(null)} />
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
    paddingBottom: Spacing.six,
  },
  filterGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: Spacing.two },
  filterCol: { flexBasis: '30%', minWidth: 180, flexGrow: 1 },
  summaryGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: Spacing.two },
  summaryBox: {
    flexGrow: 1,
    flexBasis: '30%',
    gap: 2,
    backgroundColor: 'rgba(127,127,127,0.06)',
    borderRadius: 10,
    padding: Spacing.two,
  },
  headerButtons: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: Spacing.one },
  modalContainer: { flex: 1 },
  modalContent: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingBottom: Spacing.six,
  },
  detailRow: { flexDirection: 'row-reverse', gap: Spacing.two },
  signatureRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    marginTop: Spacing.four,
    paddingTop: Spacing.two,
  },
});
