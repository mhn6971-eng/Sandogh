/**
 * صفحهٔ وام: جدول اقساط، ثبت پرداخت و مدیریت وام.
 */

import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppButton, Card, EmptyState, Pill, ProgressBar, ScreenHeader } from '@/components/ui';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { installmentState, loanPaidTotal, loanProgress, loanRemaining, memberName } from '@/domain/loan';
import { useApp } from '@/domain/store';
import { useTheme } from '@/hooks/use-theme';
import { alertDialog, confirmDialog } from '@/utils/dialog';
import { formatMoney, formatNumber } from '@/utils/format';
import { formatJalaliLong, formatJalaliShort, todayISO } from '@/utils/jalali';

const STATUS_LABELS = { active: 'جاری', paid: 'تسویه‌شده', cancelled: 'لغوشده' } as const;

export default function LoanDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { data, payInstallment, cancelLoan, deleteLoan } = useApp();
  const theme = useTheme();
  const currency = data.settings.currency;
  const today = todayISO();

  const loan = useMemo(() => data.loans.find((l) => l.id === id), [data.loans, id]);

  if (!loan) {
    return (
      <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
        <ScreenHeader title="وام" onBack={() => router.back()} />
        <EmptyState title="وام پیدا نشد" message="این وام حذف شده یا شناسه نامعتبر است." />
      </SafeAreaView>
    );
  }

  const remaining = loanRemaining(loan);
  const paid = loanPaidTotal(loan);
  const canCancel = loan.status === 'active' && paid === 0;

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title={`وام ${memberName(data, loan.memberId)}`}
        subtitle={`پرداخت ${formatJalaliLong(loan.issuedAt)}`}
        onBack={() => router.back()}
        right={<Pill label={STATUS_LABELS[loan.status]} tone={loan.status === 'active' ? 'primary' : loan.status === 'paid' ? 'success' : 'neutral'} />}
      />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, paddingBottom: BottomTabInset + Spacing.five }}>
        {/* خلاصه */}
        <Card style={{ gap: Spacing.three }}>
          <View style={styles.summaryRow}>
            <ThemedText type="small" themeColor="textSecondary">
              مبلغ وام
            </ThemedText>
            <ThemedText type="smallBold">{formatMoney(loan.amount, currency)}</ThemedText>
          </View>
          <View style={styles.summaryRow}>
            <ThemedText type="small" themeColor="textSecondary">
              تعداد اقساط
            </ThemedText>
            <ThemedText type="smallBold">{formatNumber(loan.installmentCount)} قسط</ThemedText>
          </View>
          {loan.note ? (
            <View style={styles.summaryRow}>
              <ThemedText type="small" themeColor="textSecondary">
                یادداشت
              </ThemedText>
              <ThemedText type="smallBold">{loan.note}</ThemedText>
            </View>
          ) : null}
          <ProgressBar ratio={loanProgress(loan)} tone={loan.status === 'paid' ? 'success' : 'primary'} />
          <View style={styles.summaryRow}>
            <ThemedText type="small" themeColor="textSecondary">
              پرداخت‌شده: {formatMoney(paid, currency)}
            </ThemedText>
            <ThemedText type="smallBold" style={{ color: remaining > 0 ? theme.warning : theme.success }}>
              مانده: {formatMoney(remaining, currency)}
            </ThemedText>
          </View>
        </Card>

        {/* جدول اقساط */}
        <ThemedText style={{ fontWeight: '700' }}>جدول اقساط</ThemedText>
        <View style={{ gap: Spacing.two }}>
          {loan.installments.map((inst) => {
            const state = installmentState(inst, today);
            const instRemaining = Math.max(0, inst.amount - inst.paidAmount);
            return (
              <Card key={inst.id} style={styles.installmentRow}>
                <View style={styles.installmentIndex}>
                  <ThemedText type="smallBold" style={{ color: theme.primary }}>
                    {formatNumber(inst.index)}
                  </ThemedText>
                </View>
                <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
                  <ThemedText type="smallBold">
                    {formatMoney(inst.amount, currency)}
                    {inst.paidAmount > 0 && inst.paidAmount < inst.amount
                      ? ` (پرداخت‌شده: ${formatMoney(inst.paidAmount, currency)})`
                      : ''}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    سررسید {formatJalaliShort(inst.dueDate)}
                    {inst.paidAt ? ` · پرداخت ${formatJalaliShort(inst.paidAt)}` : ''}
                  </ThemedText>
                </View>
                {state === 'paid' ? (
                  <Pill label="پرداخت‌شده" tone="success" />
                ) : loan.status === 'active' ? (
                  <View style={{ alignItems: 'center', gap: Spacing.one }}>
                    <Pill label={state === 'overdue' ? 'معوق' : 'پیش‌رو'} tone={state === 'overdue' ? 'danger' : 'neutral'} />
                    <AppButton
                      label="پرداخت"
                      variant="primary"
                      onPress={() =>
                        confirmDialog(
                          'ثبت پرداخت',
                          `پرداخت قسط ${formatNumber(inst.index)} به مبلغ ${formatMoney(instRemaining, currency)} ثبت شود؟`,
                          () => payInstallment(loan.id, inst.id, today),
                          { confirmLabel: 'ثبت پرداخت', destructive: false },
                        )
                      }
                      style={styles.payButton}
                    />
                  </View>
                ) : (
                  <Pill label={state === 'overdue' ? 'معوق' : 'پیش‌رو'} tone="neutral" />
                )}
              </Card>
            );
          })}
        </View>

        {/* عملیات */}
        {loan.status === 'active' && canCancel ? (
          <AppButton
            label="لغو وام"
            variant="secondary"
            onPress={() =>
              confirmDialog('لغو وام', 'وام لغو می‌شود و اقساط آن از محاسبات کنار گذاشته می‌شوند. ادامه می‌دهید؟', () => {
                cancelLoan(loan.id);
                alertDialog('لغو شد', 'وام لغو شد.');
              })
            }
          />
        ) : null}
        <AppButton
          label="حذف وام"
          variant="danger"
          onPress={() =>
            confirmDialog(
              'حذف وام',
              'وام و همهٔ اقساط آن برای همیشه حذف می‌شوند. این عمل برگشت‌پذیر نیست.',
              () => {
                deleteLoan(loan.id);
                alertDialog('انجام شد', 'وام حذف شد.');
                router.back();
              },
              { confirmLabel: 'حذف وام' },
            )
          }
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  summaryRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  installmentRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
  },
  installmentIndex: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 118, 110, 0.12)',
  },
  payButton: {
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.three,
  },
});
