/**
 * صفحهٔ عضو: اطلاعات، سپرده‌ها و وام‌ها.
 */

import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppButton, Card, EmptyState, Pill, ScreenHeader } from '@/components/ui';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { loanRemaining, memberOf } from '@/domain/loan';
import { useApp } from '@/domain/store';
import { useTheme } from '@/hooks/use-theme';
import { confirmDialog, alertDialog } from '@/utils/dialog';
import { formatMoney, formatNumber } from '@/utils/format';
import { formatJalaliLong, formatJalaliShort } from '@/utils/jalali';

export default function MemberDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { data, deleteMember, deleteDeposit } = useApp();
  const theme = useTheme();
  const currency = data.settings.currency;

  const member = useMemo(() => (id ? memberOf(data, id) : undefined), [data, id]);
  const deposits = useMemo(
    () => (member ? data.deposits.filter((d) => d.memberId === member.id).sort((a, b) => (a.date < b.date ? 1 : -1)) : []),
    [data.deposits, member],
  );
  const loans = useMemo(() => (member ? data.loans.filter((l) => l.memberId === member.id) : []), [data.loans, member]);

  if (!member) {
    return (
      <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
        <ScreenHeader title="عضو" onBack={() => router.back()} />
        <EmptyState title="عضو پیدا نشد" message="این عضو حذف شده یا شناسه نامعتبر است." />
      </SafeAreaView>
    );
  }

  const totalDeposits = deposits.reduce((sum, d) => sum + d.amount, 0);
  const totalDebt = loans.filter((l) => l.status === 'active').reduce((sum, l) => sum + loanRemaining(l), 0);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title={member.fullName}
        subtitle={`عضویت از ${formatJalaliLong(member.joinedAt)}`}
        onBack={() => router.back()}
        right={
          <AppButton
            label="ویرایش"
            variant="secondary"
            onPress={() => router.push({ pathname: '/member-form', params: { id: member.id } })}
            style={styles.headerButton}
          />
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, paddingBottom: BottomTabInset + Spacing.five }}>
        {/* اطلاعات */}
        <Card style={{ gap: Spacing.two }}>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">
              تلفن
            </ThemedText>
            <ThemedText type="smallBold">{member.phone || '—'}</ThemedText>
          </View>
          {member.note ? (
            <View style={styles.infoRow}>
              <ThemedText type="small" themeColor="textSecondary">
                یادداشت
              </ThemedText>
              <ThemedText type="smallBold">{member.note}</ThemedText>
            </View>
          ) : null}
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">
              مجموع سپرده‌ها
            </ThemedText>
            <ThemedText type="smallBold" style={{ color: theme.primary }}>
              {formatMoney(totalDeposits, currency)}
            </ThemedText>
          </View>
          <View style={styles.infoRow}>
            <ThemedText type="small" themeColor="textSecondary">
              ماندهٔ بدهی
            </ThemedText>
            <ThemedText type="smallBold" style={{ color: totalDebt > 0 ? theme.warning : theme.success }}>
              {formatMoney(totalDebt, currency)}
            </ThemedText>
          </View>
        </Card>

        {/* سپرده‌ها */}
        <View style={styles.sectionHeader}>
          <ThemedText style={{ fontWeight: '700' }}>سپرده‌ها</ThemedText>
          <AppButton
            label="＋ سپرده"
            variant="secondary"
            onPress={() => router.push({ pathname: '/deposit-form', params: { memberId: member.id } })}
            style={styles.headerButton}
          />
        </View>
        {deposits.length === 0 ? (
          <Card>
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              سپرده‌ای ثبت نشده است.
            </ThemedText>
          </Card>
        ) : (
          <View style={{ gap: Spacing.two }}>
            {deposits.map((d) => (
              <Card key={d.id} style={styles.depositRow}>
                <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
                  <ThemedText type="smallBold">{formatMoney(d.amount, currency)}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatJalaliShort(d.date)}
                    {d.note ? ` · ${d.note}` : ''}
                  </ThemedText>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="حذف سپرده"
                  hitSlop={8}
                  onPress={() =>
                    confirmDialog('حذف سپرده', `سپردهٔ ${formatMoney(d.amount, currency)} حذف شود؟`, () => deleteDeposit(d.id), {
                      confirmLabel: 'حذف',
                    })
                  }>
                  <ThemedText type="smallBold" style={{ color: theme.danger }}>
                    ✕
                  </ThemedText>
                </Pressable>
              </Card>
            ))}
          </View>
        )}

        {/* وام‌ها */}
        <View style={styles.sectionHeader}>
          <ThemedText style={{ fontWeight: '700' }}>وام‌ها</ThemedText>
          <AppButton
            label="＋ وام"
            variant="secondary"
            onPress={() => router.push({ pathname: '/loan-form', params: { memberId: member.id } })}
            style={styles.headerButton}
          />
        </View>
        {loans.length === 0 ? (
          <Card>
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              وامی ثبت نشده است.
            </ThemedText>
          </Card>
        ) : (
          <View style={{ gap: Spacing.two }}>
            {loans.map((l) => (
              <Pressable
                key={l.id}
                accessibilityRole="button"
                onPress={() => router.push(`/loan/${l.id}`)}
                style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
                <Card style={styles.loanRow}>
                  <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
                    <ThemedText type="smallBold">{formatMoney(l.amount, currency)}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatNumber(l.installmentCount)} قسط · پرداخت {formatJalaliShort(l.issuedAt)}
                    </ThemedText>
                  </View>
                  <Pill
                    label={l.status === 'active' ? 'جاری' : l.status === 'paid' ? 'تسویه‌شده' : 'لغوشده'}
                    tone={l.status === 'active' ? 'primary' : l.status === 'paid' ? 'success' : 'neutral'}
                  />
                  <ThemedText type="small" themeColor="textSecondary">
                    ←
                  </ThemedText>
                </Card>
              </Pressable>
            ))}
          </View>
        )}

        {/* حذف عضو */}
        <AppButton
          label="حذف عضو"
          variant="danger"
          onPress={() =>
            confirmDialog(
              'حذف عضو',
              `${member.fullName} همراه با سپرده‌ها و وام‌هایش حذف می‌شود. این عمل برگشت‌پذیر نیست.`,
              () => {
                deleteMember(member.id);
                alertDialog('انجام شد', 'عضو حذف شد.');
                router.back();
              },
              { confirmLabel: 'حذف عضو' },
            )
          }
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerButton: {
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.three,
  },
  infoRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  sectionHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.two,
  },
  depositRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
  },
  loanRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.four,
  },
});
