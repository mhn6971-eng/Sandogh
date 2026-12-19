/**
 * نوار پایینی سفارشی — چیدمان راست‌به‌چپ.
 */

import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';

import { ThemedText } from '@/shared/components/themed-text';
import { useAuth } from '@/shared/domain/auth';
import { isPaymentReviewer } from '@/shared/domain/reviewers';
import { useApp } from '@/shared/domain/store';
import { toFaDigits } from '@/shared/utils/format';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';
import type { UserRole } from '@/shared/domain/types';

/** همهٔ گزینه‌ها در نوار پایین — اسکرول چپ‌و‌راست — هر نقش فقط گزینه‌های خودش را می‌بیند */
const TAB_ORDER: { name: string; label: string; icon: string; badge?: boolean; roles: UserRole[] }[] = [
  // پرکاربردها جلو؛ «پیام‌ها» بعد از «پروفایل»، «اساسنامه» بلافاصله بعد از «پیام‌ها» (بعد از آن «اعضا» فقط برای مدیر/حسابدار)، «تنظیمات» قبلِ پروفایل
  { name: 'payments', label: 'واریز ماهانه', icon: '💰', roles: ['accountant', 'manager', 'member'] },
  { name: 'loans', label: 'وام‌ها', icon: '🏦', roles: ['accountant', 'manager', 'member'] },
  { name: 'member-report', label: 'گزارش عضو', icon: '📋', roles: ['accountant', 'manager', 'member'] },
  { name: 'notifications', label: 'اعلان‌ها', icon: '🔔', badge: true, roles: ['accountant', 'manager', 'member'] },
  { name: 'loan-breakdown', label: 'تفکیک وام', icon: '📊', roles: ['accountant', 'manager'] },
  { name: 'payment-breakdown', label: 'تفکیک واریز', icon: '💳', roles: ['accountant', 'manager'] },
  { name: 'expenses', label: 'هزینه‌ها', icon: '🧾', roles: ['accountant', 'manager'] },
  { name: 'balance', label: 'موجودی', icon: '📈', roles: ['accountant', 'manager'] },
  { name: 'fund-activity', label: 'تراکنش صندوق', icon: '🧾', roles: ['accountant'] },
  { name: 'cash', label: 'پول ماه', icon: '💵', roles: ['accountant', 'manager'] },
  { name: 'loan-requests', label: 'درخواست وام', icon: '📝', roles: ['accountant', 'manager', 'member'] },
  { name: 'settings', label: 'تنظیمات', icon: '⚙️', roles: ['accountant', 'manager', 'member'] },
  // «پروفایل» = یکی مانده به آخر، درست کنار «پیام‌ها» (درخواست صاحب صندوق)
  { name: 'profile', label: 'پروفایل', icon: '👤', roles: ['accountant', 'manager', 'member'] },
  { name: 'messages', label: 'پیام‌ها', icon: '✉️', badge: true, roles: ['accountant', 'manager', 'member'] },
  // «اساسنامه» بلافاصله بعد از «پیام‌ها» — فقط برای اعضا (حسابدار از «تنظیمات» ویرایش می‌کند؛ مدیر اساسنامه نمی‌بیند)
  { name: 'statute', label: 'اساسنامه', icon: '📜', roles: ['member'] },
  { name: 'home', label: 'اعضا', icon: '👥', roles: ['accountant', 'manager'] },
];

export function AppTabBar({ state, insets }: BottomTabBarProps) {
  const theme = useTheme();
  const { data } = useApp();
  const { user } = useAuth();
  const focusedKey = state.routes[state.index]?.key;
  const role = user?.role ?? 'member';
  // نشان «پیام جدید»: پیام‌های خوانده‌نشدهٔ کاربر + فیش‌های جدید (حسابدار)
  const unreadMessages = data.messages.filter((m) => {
    const relevant =
      role === 'member'
        ? m.to === 'member' && (m.toMemberId === null || m.toMemberId === user?.memberId)
        : m.to === (role === 'manager' ? 'manager' : 'accountant');
    return relevant && !m.readBy.includes('*') && !m.readBy.includes(user?.username ?? '');
  }).length;
  // فیش‌های در انتظار بررسی فقط به «مسئول بررسی» مربوط است — نشان اعضا با دیدن پیام‌ها پاک می‌شود
  const receiptAlerts = isPaymentReviewer(user?.username ?? '', data) ? data.notifications.filter((n) => !n.read).length : 0;
  const unread = receiptAlerts + unreadMessages;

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
                {tab.badge && unread > 0 ? (
                  <View style={styles.badge}>
                    <ThemedText style={styles.badgeText}>{unread > 9 ? '۹+' : toFaDigits(unread)}</ThemedText>
                  </View>
                ) : null}
              </View>
              <ThemedText
                type="smallBold"
                style={{ color: focused ? theme.primary : theme.textSecondary, textAlign: 'center' }}>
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
    paddingHorizontal: Spacing.two,
    gap: Spacing.one,
  },
  scrollContent: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  item: {
    minWidth: 84,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two,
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
