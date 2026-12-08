/**
 * صفحهٔ «آرشیو رسیدها» — مرور و چاپ رسیدهای واریز ماهانه و اقساط وام بر اساس عضو و ماه (گذشته و حال).
 * عضو فقط رسیدهای خودش را می‌بیند؛ مدیر/حسابدار همه را با فیلتر عضو/ماه/نوع.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';

import { ExportHeader, PdfButton, SendPdfButton, exportAreaStyle, useExportRef } from '@/shared/components/pdf-button';
import { ScreenHeader } from '@/shared/components/screen-header';
import { SelectField } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, Money, Pill } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { receiptArchive, receiptCaption, receiptLabel, receiptMonths, type ReceiptRow } from '@/shared/domain/receipts';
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

/** مودال «پرینت کلی» — همهٔ رسیدهای انتخاب‌شده در یک PDF؛ هر رسید یک جعبهٔ جدا (صفحه‌بندی بین جعبه‌ها) */
function ReceiptsPrintAllModal({ rows, onClose }: { rows: ReceiptRow[] | null; onClose: () => void }) {
  const theme = useTheme();
  const exportRef = useExportRef();
  if (!rows || rows.length === 0) return null;

  const filename = 'sandogh-receipts-all.pdf';

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={[styles.modalContainer, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.modalContent}>
          <ScreenHeader title="پرینت کلی رسیدها" subtitle={`${toFaDigits(rows.length)} رسید — هر رسید یک جعبهٔ جدا`}>
            <View style={styles.headerButtons}>
              <PdfButton captureRef={exportRef} filename={filename} />
              <SendPdfButton captureRef={exportRef} filename={filename} />
              <AppButton label="بستن ✕" variant="ghost" onPress={onClose} />
            </View>
          </ScreenHeader>

          <View ref={exportRef} style={exportAreaStyle.area} collapsable={false}>
            <ExportHeader
              title="آرشیو رسیدهای صندوق قرض‌الحسنه شب‌زنده‌داران"
              subtitle={`${toFaDigits(rows.length)} رسید — واریز ماهانه و اقساط وام`}
            />
            {rows.map((r) => {
              const cap = receiptCaption(r);
              return (
                <View
                  key={`${r.kind}-${r.id}`}
                  style={{ borderWidth: 1, borderColor: '#888', borderRadius: 8, padding: 10, marginTop: 12, gap: 4 }}>
                  <ThemedText type="smallBold">
                    {cap.title} — {r.memberName}
                  </ThemedText>
                  <ThemedText type="small">{cap.sentence}</ThemedText>
                  <ThemedText type="small">
                    مبلغ: {formatNumber(r.amount)} ریال · شمارهٔ پیگیری: {r.trackingNumber ?? '—'} · وضعیت:{' '}
                    {REVIEW_LABEL[r.review].label}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    امضای صندوق‌دار: ……………… — امضای عضو: ………………
                  </ThemedText>
                </View>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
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
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kindFilter, setKindFilter] = useState(
    params.kind === 'deposit' || params.kind === 'installment' ? params.kind : 'all',
  );
  const [monthFilter, setMonthFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [printRow, setPrintRow] = useState<ReceiptRow | null>(null);
  const [printAll, setPrintAll] = useState(false);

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
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' }}>
              <ThemedText type="smallBold" style={{ flex: 1, minWidth: 160 }}>
                {toFaDigits(rows.length)} رسید
              </ThemedText>
              <AppButton label="🖨 پرینت کلی همهٔ رسیدها" variant="primary" onPress={() => setPrintAll(true)} />
            </View>
            {rows.map((r) => {
              const cap = receiptCaption(r);
              const review = REVIEW_LABEL[r.review];
              return (
                <View
                  key={`${r.kind}-${r.id}`}
                  style={{
                    borderWidth: 1,
                    borderColor: theme.border,
                    borderRadius: 10,
                    padding: Spacing.two,
                    gap: 4,
                    backgroundColor: theme.backgroundElement,
                  }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two }}>
                    <ThemedText type="smallBold" style={{ flex: 1 }}>
                      {cap.title}
                    </ThemedText>
                    <Pill label={review.label} tone={review.tone} />
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {cap.sentence}
                  </ThemedText>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' }}>
                    <ThemedText type="small">
                      {r.memberName} · <Money value={r.amount} /> · شناسه: {toFaDigits(r.id)}
                    </ThemedText>
                    {!isMember ? (
                      <AppButton label="🖨 چاپ این رسید" variant="ghost" onPress={() => setPrintRow(r)} />
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Card>
        )}

        <ThemedText type="small" themeColor="textSecondary">
          نکته: رسیدهای واریز بر اساس ماهِ ثبت‌شده و رسیدهای قسط بر اساس تاریخ وصول مرتب می‌شوند. با «پرینت کلی» همهٔ رسیدهای انتخاب‌شده در یک فایل PDF چاپ می‌شوند.
        </ThemedText>
      </ScrollView>

      <ReceiptPrintModal row={printRow} onClose={() => setPrintRow(null)} />
      <ReceiptsPrintAllModal rows={printAll ? rows : null} onClose={() => setPrintAll(false)} />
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
  headerButtons: { flexDirection: 'row', width: '100%', flexWrap: 'wrap', gap: Spacing.one },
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
