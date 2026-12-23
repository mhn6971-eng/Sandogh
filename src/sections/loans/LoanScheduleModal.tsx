/**
 * مودال «جدول اقساط وام» — نمایش لیست اقساط + خروجی PDF کامل (همهٔ ماه‌ها).
 * ناحیهٔ خروجی چاپی مثل همهٔ خروجی‌ها «عرض ثابت ۹۰۰» و بیرون از دید است تا
 * اندازه‌گیری و عکس‌برداری دقیقاً هم‌اندازه باشند و هیچ قسطی از PDF جا نماند.
 */

import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import {
  ExportHeader,
  PdfButton,
  SendPdfButton,
  exportAreaStyle,
  useExportRef,
} from '@/shared/components/pdf-button';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, Money, TableHead, ZebraRow } from '@/shared/components/ui';
import { installmentSchedule, isLoanPlanned, loanInstallment, type InstallmentRow } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import type { Loan } from '@/shared/domain/types';
import { JALALI_MONTHS, jalaliToISO, todayISO } from '@/shared/utils/jalali';
import { formatRialOnly, toFaDigits } from '@/shared/utils/format';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const STATUS_LABEL: Record<string, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  paid: { label: 'پرداخت‌شده', tone: 'success' },
  due: { label: 'سررسید امروز', tone: 'warning' },
  upcoming: { label: 'آینده', tone: 'neutral' },
};

function dueText(r: { due: { jd: number; jm: number; jy: number } }): string {
  return `${toFaDigits(r.due.jd)} ${JALALI_MONTHS[r.due.jm - 1]} ${toFaDigits(r.due.jy)}`;
}

function statusText(r: InstallmentRow): string {
  if (r.previous) return 'قبلی تأییدشده';
  const overdue = r.status === 'due' && jalaliToISO(r.due) < todayISO();
  if (r.status !== 'paid' && r.received > 0) return overdue ? 'پرداخت جزئی — معوق' : 'پرداخت جزئی';
  if (overdue) return 'معوق';
  return STATUS_LABEL[r.status].label;
}

export function LoanScheduleModal({ loan, onClose }: { loan: Loan | null; onClose: () => void }) {
  const theme = useTheme();
  const { data } = useApp();
  const rows = loan ? installmentSchedule(loan, todayISO(), data.installmentReceipts) : [];
  const exportRef = useExportRef();

  return (
    <Modal visible={!!loan} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Card style={styles.sheet}>
          <ThemedText type="subtitle">جدول اقساط — {loan?.id ?? ''}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {loan?.borrowerName ?? ''} · {loan ? `${toFaDigits(loan.installments)} قسط${isLoanPlanned(loan) ? ' · برنامه‌ریزی‌شده، هنوز پرداخت نشده' : ''}` : ''}
          </ThemedText>

          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: Spacing.one }}>
            <TableHead cells={['قسط', 'سررسید', 'مبلغ', 'مانده', 'وضعیت']} widths={[0.8, 2.3, 2.4, 2.4, 2]} />
            {rows.map((r, i) => (
              <ZebraRow key={r.n} index={i}>
                <ThemedText type="small" style={{ flex: 0.8 }}>{toFaDigits(r.n)}</ThemedText>
                <ThemedText type="small" style={{ flex: 2.3 }}>{dueText(r)}</ThemedText>
                <ThemedText type="small" style={{ flex: 2.4 }}><Money value={r.amount} /></ThemedText>
                <ThemedText type="small" style={{ flex: 2.4 }}><Money value={r.remaining} /></ThemedText>
                <ThemedText
                  type="small"
                  style={{
                    flex: 2,
                    color:
                      STATUS_LABEL[r.status].tone === 'success'
                        ? theme.success
                        : STATUS_LABEL[r.status].tone === 'warning'
                          ? theme.warning
                          : theme.textSecondary,
                  }}
                >
                  {statusText(r)}
                </ThemedText>
              </ZebraRow>
            ))}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <PdfButton captureRef={exportRef} filename={`sandogh-loan-schedule-${loan?.id ?? 'loan'}.pdf`} label="📄 خروجی PDF" />
            <SendPdfButton captureRef={exportRef} filename={`sandogh-loan-schedule-${loan?.id ?? 'loan'}.pdf`} />
            <AppButton label="بستن" variant="ghost" onPress={onClose} style={{ flex: 1 }} />
          </View>

          {/* ناحیهٔ خروجی چاپی — عرض ثابت ۹۰۰، بیرون از دید؛ همهٔ اقساط در PDF چندصفحه‌ای */}
          <View ref={exportRef} collapsable={false} style={exportAreaStyle.area}>
            <ExportHeader
              title={`جدول اقساط ${loan?.id ?? ''}`}
              subtitle={
                loan
                  ? `${loan.borrowerName} · ${toFaDigits(loan.installments)} قسط · مبلغ هر قسط ${formatRialOnly(loanInstallment(loan))}`
                  : ''
              }
            />
            <TableHead cells={['قسط', 'سررسید', 'مبلغ (ریال)', 'مانده (ریال)', 'وضعیت']} widths={[0.8, 2.3, 2.4, 2.4, 2]} />
            {rows.map((r, i) => (
              <ZebraRow key={r.n} index={i}>
                <ThemedText type="small" style={{ flex: 0.8 }}>{toFaDigits(r.n)}</ThemedText>
                <ThemedText type="small" style={{ flex: 2.3 }}>{dueText(r)}</ThemedText>
                <ThemedText type="small" style={{ flex: 2.4 }}>{formatRialOnly(r.amount)}</ThemedText>
                <ThemedText type="small" style={{ flex: 2.4 }}>{formatRialOnly(r.remaining)}</ThemedText>
                <ThemedText
                  type="small"
                  style={{
                    flex: 2,
                    color:
                      STATUS_LABEL[r.status].tone === 'success'
                        ? theme.success
                        : STATUS_LABEL[r.status].tone === 'warning'
                          ? theme.warning
                          : theme.textSecondary,
                  }}
                >
                  {statusText(r)}
                </ThemedText>
              </ZebraRow>
            ))}
            <ThemedText type="small" themeColor="textSecondary">
              مبالغ به ریال · وضعیت اقساط تا تاریخ گزارش
            </ThemedText>
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: Spacing.three,
  },
  sheet: {
    gap: Spacing.two,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
});
