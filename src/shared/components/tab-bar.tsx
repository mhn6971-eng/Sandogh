/**
 * نوار پایینی سفارشی — چیدمان راست‌به‌چپ.
 */

import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';

import { ThemedText } from '@/shared/components/themed-text';
import { useAuth } from '@/shared/domain/auth';
import { unreadMessageCount } from '@/shared/domain/unread';
import { useApp } from '@/shared/domain/store';
import { toFaDigits } from '@/shared/utils/format';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';
import type { UserRole } from '@/shared/domain/types';

/**
 * منوی پایین — فقط کارهای هرروزه؛ بقیهٔ صفحه‌ها از «تنظیمات» باز می‌شوند.
 * badge: pending = واریزهای منتظر تأیید · messages = پیام‌های خوانده‌نشده
 */
const TAB_ORDER: { name: string; label: string; icon: string; badge?: 'pending' | 'messages'; roles: UserRole[] }[] = [
  { name: 'payments', label: 'واریزها', icon: '💰', badge: 'pending', roles: ['accountant', 'manager'] },
  { name: 'loans', label: 'وام‌ها', icon: '🏦', roles: ['accountant', 'manager'] },
  { name: 'fund-transactions', label: 'تراکنش‌ها', icon: '🔁', roles: ['accountant', 'manager'] },
  { name: 'member-report', label: 'گزارش عضو', icon: '📋', roles: ['accountant', 'manager'] },
  { name: 'balance', label: 'موجودی', icon: '📈', roles: ['accountant', 'manager'] },
  { name: 'settings', label: 'تنظیمات', icon: '⚙️', badge: 'messages', roles: ['accountant', 'manager'] },
  // عضو: فقط حساب خودش
  { name: 'member-report', label: 'حساب من', icon: '📋', roles: ['member'] },
  { name: 'payments', label: 'واریزها', icon: '💰', roles: ['member'] },
  { name: 'loans', label: 'وام‌ها', icon: '🏦', roles: ['member'] },
  { name: 'loan-requests', label: 'درخواست', icon: '📝', roles: ['member'] },
  { name: 'settings', label: 'تنظیمات', icon: '⚙️', badge: 'messages', roles: ['member'] },
];

export function AppTabBar({ state, insets }: BottomTabBarProps) {
  const theme = useTheme();
  const { data } = useApp();
  const { user } = useAuth();
  const focusedKey = state.routes[state.index]?.key;
  const role = user?.role ?? 'member';
  const badges = {
    pending: data.payments.filter((p) => p.review === 'pending').length,
    messages: unreadMessageCount(data, user),
  };

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.backgroundElement,
          borderTopColor: theme.border,
          paddingBottom: Math.max(insets.bottom, Spacing.two),
        },
      ]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}>
        {TAB_ORDER.filter((tab) => tab.roles.includes(role)).map((tab) => {
          const route = state.routes.find((r) => r.name === tab.name);
          if (!route) return null;
          const focused = route.key === focusedKey;
          const unread = tab.badge ? badges[tab.badge] : 0;

          return (
            <Pressable
              key={tab.name}
              accessibilityRole="button"
              accessibilityState={focused ? { selected: true } : {}}
              style={({ pressed }) => [
                styles.item,
                {
                  backgroundColor: focused ? theme.backgroundSelected : 'transparent',
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
              onPress={() => {
                if (!focused) {
                  // push (نه jumpTo) تا دکمهٔ برگشت گوشی/مرورگر به صفحهٔ قبلی برگردد
                  router.push(`/${route.name}` as never);
                }
              }}>
              <View style={styles.iconWrap}>
                <ThemedText style={{ fontSize: 18, textAlign: 'center' }}>{tab.icon}</ThemedText>
                {unread > 0 ? (
                  <View style={styles.badge}>
                    <ThemedText style={styles.badgeText}>{unread > 9 ? '۹+' : toFaDigits(unread)}</ThemedText>
                  </View>
                ) : null}
              </View>
              <ThemedText
                type="smallBold"
                numberOfLines={1}
                style={{ fontSize: 12, color: focused ? theme.primary : theme.textSecondary, textAlign: 'center' }}>
                {tab.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    paddingHorizontal: 2,
  },
  scrollContent: {
    flexGrow: 1,
    flexDirection: 'row',
  },
  item: {
    flexGrow: 1,
    minWidth: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.two,
    paddingHorizontal: 2,
    borderRadius: Radius.three,
    gap: 2,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -12,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#e11d48',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#fff',
    fontSize: 9.5,
    fontWeight: '800',
  },
});
