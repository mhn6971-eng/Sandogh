/**
 * فهرست وام‌ها با فیلتر وضعیت.
 */

import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppButton, EmptyState, Pill, ProgressBar } from '@/components/ui';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { loanPaidTotal, loanProgress, loanRemaining, memberName } from '@/domain/loan';
import { useApp } from '@/domain/store';
import { useTheme } from '@/hooks/use-theme';
import { formatMoney, formatNumber } from '@/utils/format';
import { formatJalaliShort } from '@/utils/jalali';
import type { LoanStatus } from '@/domain/types';

type Filter = 'all' | LoanStatus;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'همه' },
  { key: 'active', label: 'جاری' },
  { key: 'paid', label: 'تسویه‌شده' },
  { key: 'cancelled', label: 'لغوشده' },
];

const STATUS_LABELS: Record<LoanStatus, string> = {
  active: 'جاری',
  paid: 'تسویه‌شده',
  cancelled: 'لغوشده',
};

const STATUS_TONES: Record<LoanStatus, 'primary' | 'success' | 'neutral'> = {
  active: 'primary',
  paid: 'success',
  cancelled: 'neutral',
};

export default function LoansScreen() {
  const { data } = useApp();
  const theme = useTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const currency = data.settings.currency;

  const loans = useMemo(() => {
    const list = filter === 'all' ? data.loans : data.loans.filter((l) => l.status === filter);
    return [...list].sort((a, b) => (a.issuedAt < b.issuedAt ? 1 : -1));
  }, [data.loans, filter]);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type="subtitle">وام‌ها</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {formatNumber(data.loans.filter((l) => l.status === 'active').length)} وام جاری
          </ThemedText>
        </View>
        <AppButton label="＋ وام جدید" onPress={() => router.push('/loan-form')} style={styles.addButton} />
      </View>

      {data.loans.length > 0 ? (
        <View style={styles.filterRow}>
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <Pressable
                key={f.key}
                accessibilityRole="button"
                onPress={() => setFilter(f.key)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active ? theme.primary : theme.backgroundElement,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}>
                <ThemedText type="smallBold" style={{ color: active ? theme.onPrimary : theme.textSecondary }}>
                  {f.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <FlatList
        data={loans}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: Spacing.three, gap: Spacing.two, paddingBottom: BottomTabInset + Spacing.five }}
        ListEmptyComponent={
          <EmptyState
            title={data.loans.length === 0 ? 'هنوز وامی ثبت نشده' : 'وامی در این دسته نیست'}
            message={
              data.loans.length === 0
                ? 'وام جدید ثبت کنید تا جدول اقساط آن به‌صورت خودکار ساخته شود.'
                : 'فیلتر دیگری را انتخاب کنید.'
            }
            actionLabel={data.loans.length === 0 ? 'ثبت وام جدید' : undefined}
            onAction={data.loans.length === 0 ? () => router.push('/loan-form') : undefined}
          />
        }
        renderItem={({ item }) => {
          const remaining = loanRemaining(item);
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/loan/${item.id}`)}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: theme.backgroundElement,
                  borderColor: theme.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <View style={styles.rowTop}>
                <ThemedText type="smallBold">{memberName(data, item.memberId)}</ThemedText>
                <Pill label={STATUS_LABELS[item.status]} tone={STATUS_TONES[item.status]} />
              </View>
              <View style={styles.rowAmounts}>
                <ThemedText type="small" themeColor="textSecondary">
                  وام {formatMoney(item.amount, currency)} · {formatNumber(item.installmentCount)} قسط
                </ThemedText>
                <ThemedText type="smallBold" style={{ color: remaining > 0 ? theme.warning : theme.success }}>
                  {item.status === 'cancelled' ? 'لغوشده' : remaining > 0 ? `مانده: ${formatMoney(remaining, currency)}` : 'تسویه‌شده'}
                </ThemedText>
              </View>
              <ProgressBar ratio={loanProgress(item)} tone={item.status === 'paid' ? 'success' : 'primary'} />
              <ThemedText type="small" themeColor="textSecondary">
                پرداخت‌شده: {formatMoney(loanPaidTotal(item), currency)} · پرداخت {formatJalaliShort(item.issuedAt)}
              </ThemedText>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  addButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  filterRow: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  filterPill: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  row: {
    borderWidth: 1,
    borderRadius: Radius.four,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  rowTop: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowAmounts: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
