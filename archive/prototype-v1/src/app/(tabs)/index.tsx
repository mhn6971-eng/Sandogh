/**
 * داشبورد صندوق: آمار کلی و اقساط پیش‌رو.
 */

import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppButton, Card, EmptyState, Pill, StatCard } from '@/components/ui';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { computeStats, dueInstallments, installmentState } from '@/domain/loan';
import { useApp } from '@/domain/store';
import { useTheme } from '@/hooks/use-theme';
import { formatMoney, formatNumber } from '@/utils/format';
import { confirmDialog } from '@/utils/dialog';
import { formatJalaliLong, todayISO, weekdayName } from '@/utils/jalali';

export default function DashboardScreen() {
  const { data, payInstallment, loadSample } = useApp();
  const theme = useTheme();
  const today = todayISO();
  const currency = data.settings.currency;

  const stats = useMemo(() => computeStats(data, today), [data, today]);
  const upcoming = useMemo(() => dueInstallments(data, today).slice(0, 6), [data, today]);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: BottomTabInset + Spacing.five }]}
        showsVerticalScrollIndicator={false}>
        {/* سرصفحه */}
        <View style={styles.hero}>
          <ThemedText type="subtitle">{data.settings.fundName}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {weekdayName(today)}، {formatJalaliLong(today)}
          </ThemedText>
        </View>

        {data.members.length === 0 ? (
          <EmptyState
            title="به صندوق خوش آمدید"
            message="هنوز عضوی ثبت نشده است. اولین عضو صندوق را اضافه کنید یا برای آشنایی، دادهٔ نمونه بارگذاری کنید."
            actionLabel="افزودن اولین عضو"
            onAction={() => router.push('/member-form')}
          />
        ) : (
          <>
            {/* آمار */}
            <View style={styles.statsGrid}>
              <StatCard
                label="موجودی صندوق"
                value={formatMoney(stats.cashBalance, currency)}
                tone="primary"
                style={styles.stat}
              />
              <StatCard
                label="ماندهٔ وام‌ها"
                value={formatMoney(stats.outstanding, currency)}
                hint={`${formatNumber(stats.activeLoanCount)} وام جاری`}
                style={styles.stat}
              />
              <StatCard
                label="اعضا"
                value={formatNumber(stats.memberCount)}
                hint="عضو فعال"
                style={styles.stat}
              />
              <StatCard
                label="اقساط معوق"
                value={formatNumber(stats.overdueCount)}
                hint={stats.overdueAmount > 0 ? formatMoney(stats.overdueAmount, currency) : 'همه به‌روز'}
                tone={stats.overdueCount > 0 ? 'danger' : 'success'}
                style={styles.stat}
              />
            </View>

            {/* دسترسی سریع */}
            <View style={styles.quickRow}>
              <AppButton
                label="＋ عضو جدید"
                variant="secondary"
                onPress={() => router.push('/member-form')}
                style={styles.quickButton}
              />
              <AppButton
                label="＋ سپرده"
                variant="secondary"
                onPress={() => router.push('/deposit-form')}
                style={styles.quickButton}
              />
              <AppButton
                label="＋ وام جدید"
                variant="secondary"
                onPress={() => router.push('/loan-form')}
                style={styles.quickButton}
              />
            </View>

            {/* اقساط پیش‌رو */}
            <View style={styles.sectionHeader}>
              <ThemedText type="default" style={{ fontWeight: '700' }}>
                اقساط پیش‌رو
              </ThemedText>
              {upcoming.length > 0 ? (
                <Pressable accessibilityRole="button" onPress={() => router.push('/loans')}>
                  <ThemedText type="smallBold" style={{ color: theme.primary }}>
                    همهٔ وام‌ها
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>

            {upcoming.length === 0 ? (
              <Card>
                <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                  قسط پرداخت‌نشده‌ای وجود ندارد 🎉
                </ThemedText>
              </Card>
            ) : (
              <View style={{ gap: Spacing.two }}>
                {upcoming.map(({ loan, installment, memberName, remaining }) => {
                  const state = installmentState(installment, today);
                  return (
                    <Pressable
                      key={installment.id}
                      accessibilityRole="button"
                      onPress={() => router.push(`/loan/${loan.id}`)}
                      style={({ pressed }) => [
                        styles.dueRow,
                        {
                          backgroundColor: theme.backgroundElement,
                          borderColor: theme.border,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}>
                      <View style={styles.dueMain}>
                        <ThemedText type="smallBold">{memberName}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          قسط {formatNumber(installment.index)} · سررسید {formatJalaliLong(installment.dueDate)}
                        </ThemedText>
                        <View style={{ flexDirection: 'row-reverse', gap: Spacing.two, alignItems: 'center' }}>
                          <Pill
                            label={state === 'overdue' ? 'معوق' : 'پیش‌رو'}
                            tone={state === 'overdue' ? 'danger' : 'neutral'}
                          />
                          <ThemedText type="smallBold">{formatMoney(remaining, currency)}</ThemedText>
                        </View>
                      </View>
                      <AppButton
                        label="پرداخت"
                        variant="primary"
                        onPress={() =>
                          confirmDialog(
                            'ثبت پرداخت',
                            `پرداخت قسط ${formatNumber(installment.index)} به مبلغ ${formatMoney(remaining, currency)} ثبت شود؟`,
                            () => payInstallment(loan.id, installment.id, today),
                            { confirmLabel: 'ثبت پرداخت', destructive: false },
                          )
                        }
                        style={styles.payButton}
                      />
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        )}

        {data.members.length === 0 ? (
          <View style={{ paddingHorizontal: Spacing.four }}>
            <AppButton label="بارگذاری دادهٔ نمونه" variant="ghost" onPress={() => confirmDialog('دادهٔ نمونه', 'چند عضو و وام نمونه بارگذاری شود؟', loadSample, { destructive: false })} />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
  hero: {
    gap: Spacing.half,
    paddingVertical: Spacing.two,
  },
  statsGrid: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  stat: {
    flexGrow: 1,
  },
  quickRow: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
  },
  quickButton: {
    flex: 1,
    paddingVertical: Spacing.two,
  },
  sectionHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.two,
  },
  dueRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.three,
  },
  dueMain: {
    flex: 1,
    gap: Spacing.one,
    alignItems: 'flex-end',
  },
  payButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
});
