/**
 * نوار پایینی سفارشی — چیدمان راست‌به‌چپ.
 */

import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';

import { ThemedText } from '@/shared/components/themed-text';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

/** همهٔ گزینه‌ها در نوار پایین — اسکرول چپ‌و‌راست */
const TAB_ORDER: { name: string; label: string; icon: string }[] = [
  { name: 'home', label: 'اعضا', icon: '👥' },
  { name: 'payments', label: 'واریز ماهانه', icon: '💰' },
  { name: 'member-report', label: 'گزارش عضو', icon: '👤' },
  { name: 'loans', label: 'وام‌ها', icon: '🏦' },
  { name: 'expenses', label: 'هزینه‌ها', icon: '🧾' },
  { name: 'balance', label: 'موجودی', icon: '📈' },
  { name: 'cash', label: 'پول ماه', icon: '💵' },
];

export function AppTabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const theme = useTheme();
  const focusedKey = state.routes[state.index]?.key;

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
              <ThemedText style={{ fontSize: 18, textAlign: 'center' }}>{tab.icon}</ThemedText>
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
});
