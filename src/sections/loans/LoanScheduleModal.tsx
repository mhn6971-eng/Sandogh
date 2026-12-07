/**
 * مودال «جدول اقساط وام» — لیست دقیق اقساط با تاریخ سررسید شمسی و وضعیت.
 */

import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, Money, TableHead, ZebraRow } from '@/shared/components/ui';
import { installmentSchedule } from '@/shared/domain/calc';
import type { Loan } from '@/shared/domain/types';
import { JALALI_MONTHS } from '@/shared/utils/jalali';
import { formatRial, toFaDigits } from '@/shared/utils/format';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const STATUS_LABEL: Record<string, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  paid: { label: 'پرداخت‌شده', tone: 'success' },
  due: { label: 'سررسید رسیده', tone: 'warning' },
  upcoming: { label: 'آینده', tone: 'neutral' },
};

export function LoanScheduleModal({ loan, onClose }: { loan: Loan | null; onClose: () => void }) {
  const theme = useTheme();
  const rows = loan ? installmentSchedule(loan) : [];

  return (
    <Modal visible={!!loan} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Card style={styles.sheet}>
          <ThemedText type="subtitle">جدول اقساط — {loan?.id ?? ''}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {loan?.borrowerName ?? ''} · {loan ? `${toFaDigits(loan.installments)} قسط` : ''}
          </ThemedText>

          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: Spacing.one }}>
            <TableHead cells={['قسط', 'سررسید', 'مبلغ', 'وضعیت']} widths={[1, 2.5, 2.5, 2]} />
            {rows.map((r, i) => (
              <ZebraRow key={r.n} index={i}>
                <ThemedText type="small" style={{ flex: 1 }}>{toFaDigits(r.n)}</ThemedText>
                <ThemedText type="small" style={{ flex: 2.5 }}>
                  {toFaDigits(r.due.jd)} {JALALI_MONTHS[r.due.jm - 1]} {toFaDigits(r.due.jy)}
                </ThemedText>
                <ThemedText type="small" style={{ flex: 2.5 }}><Money value={r.amount} /></ThemedText>
                <ThemedText
                  type="small"
                  style={{ flex: 2, color: STATUS_LABEL[r.status].tone === 'success' ? theme.success : STATUS_LABEL[r.status].tone === 'warning' ? theme.warning : theme.textSecondary }}
                >
                  {STATUS_LABEL[r.status].label}
                </ThemedText>
              </ZebraRow>
            ))}
          </ScrollView>

          <AppButton label="بستن" variant="ghost" onPress={onClose} />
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
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
});
