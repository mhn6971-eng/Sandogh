/**
 * فهرست اعضا با جستجو.
 */

import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppButton, EmptyState } from '@/components/ui';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { loanRemaining } from '@/domain/loan';
import { useApp } from '@/domain/store';
import { useTheme } from '@/hooks/use-theme';
import { formatMoney, formatNumber } from '@/utils/format';
import { formatJalaliShort } from '@/utils/jalali';

export default function MembersScreen() {
  const { data } = useApp();
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const currency = data.settings.currency;

  const rows = useMemo(() => {
    const q = query.trim();
    return data.members
      .filter((m) => !q || m.fullName.includes(q) || m.phone.includes(q))
      .map((m) => {
        const debt = data.loans
          .filter((l) => l.memberId === m.id && l.status === 'active')
          .reduce((sum, l) => sum + loanRemaining(l), 0);
        return { member: m, debt };
      });
  }, [data, query]);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type="subtitle">اعضا</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {formatNumber(data.members.length)} عضو ثبت‌شده
          </ThemedText>
        </View>
        <AppButton label="＋ عضو جدید" onPress={() => router.push('/member-form')} style={styles.addButton} />
      </View>

      {data.members.length > 0 ? (
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="جستجوی نام یا شمارهٔ تلفن…"
          placeholderTextColor={theme.textSecondary}
          style={[styles.search, { backgroundColor: theme.backgroundElement, borderColor: theme.border, color: theme.text }]}
        />
      ) : null}

      <FlatList
        data={rows}
        keyExtractor={(item) => item.member.id}
        contentContainerStyle={{ padding: Spacing.three, gap: Spacing.two, paddingBottom: BottomTabInset + Spacing.five }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          data.members.length === 0 ? (
            <EmptyState
              title="هنوز عضوی نیست"
              message="اولین عضو صندوق را ثبت کنید تا سپرده‌ها و وام‌ها را مدیریت کنید."
              actionLabel="افزودن عضو"
              onAction={() => router.push('/member-form')}
            />
          ) : (
            <EmptyState title="نتیجه‌ای پیدا نشد" message="عبارت دیگری را جستجو کنید." />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/member/${item.member.id}`)}
            style={({ pressed }) => [
              styles.row,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}>
            <View style={styles.rowMain}>
              <ThemedText type="smallBold">{item.member.fullName}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {item.member.phone || 'بدون شماره'} · عضویت {formatJalaliShort(item.member.joinedAt)}
              </ThemedText>
            </View>
            <View style={styles.rowSide}>
              <ThemedText type="smallBold" style={{ color: item.debt > 0 ? theme.warning : theme.success }}>
                {item.debt > 0 ? `مانده: ${formatMoney(item.debt, currency)}` : 'بدون بدهی'}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                ←
              </ThemedText>
            </View>
          </Pressable>
        )}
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
  search: {
    marginHorizontal: Spacing.three,
    borderWidth: 1,
    borderRadius: Radius.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
    fontSize: 16,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.four,
    padding: Spacing.three,
  },
  rowMain: {
    flex: 1,
    gap: 2,
    alignItems: 'flex-end',
  },
  rowSide: {
    alignItems: 'center',
    gap: Spacing.one,
  },
});
