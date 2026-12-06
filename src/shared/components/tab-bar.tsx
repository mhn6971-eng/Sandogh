/**
 * نوار پایینی سفارشی — چیدمان راست‌به‌چپ.
 */

import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';

import { ThemedText } from '@/shared/components/themed-text';
import { useApp } from '@/shared/domain/store';
import { toFaDigits } from '@/shared/utils/format';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

/** همهٔ گزینه‌ها در نوار پایین — اسکرول چپ‌و‌راست */
const TAB_ORDER: { name: string; label: string; icon: string; badge?: boolean }[] = [
  { name: 'home', label: 'اعضا', icon: '👥' },
  { name: 'payments', label: 'واریز ماهانه', icon: '💰' },
  { name: 'member-report', label: 'گزارش عضو', icon: '👤' },
  { name: 'loans', label: 'وام‌ها', icon: '🏦' },
  { name: 'loan-breakdown', label: 'تفکیک وام', icon: '📊' },
  { name: 'payment-breakdown', label: 'تفکیک واریز', icon: '💳' },
  { name: 'messages', label: 'پیام‌ها', icon: '✉️', badge: true },
  { name: 'expenses', label: 'هزینه‌ها', icon: '🧾' },
  { name: 'balance', label: 'موجودی', icon: '📈' },
  { name: 'cash', label: 'پول ماه', icon: '💵' },
  { name: 'settings', label: 'تنظیمات', icon: '⚙️' },
];

export function AppTabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const theme = useTheme();
  const { data } = useApp();
  const focusedKey = state.routes[state.index]?.key;
  const unread = data.notifications.filter((n) => !n.read).length;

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
        {TAB_ORDER.map((tab) => {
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
                if (!focused) navigateToTab(route.key);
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
    flexDirection: 'row-reverse',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    paddingHorizontal: Spacing.two,
    gap: Spacing.one,
  },
  scrollContent: {
    flexDirection: 'row-reverse',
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
