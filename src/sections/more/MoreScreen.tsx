/**
 * صفحهٔ «بیشتر» — دسترسی به بخش‌های دیگر (طبق شیت‌های اکسل)، بدون شلوغ کردن نوار تب‌ها.
 */

import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle } from '@/shared/components/ui';
import { SyncButton } from '@/shared/components/sync-button';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const ITEMS: { href: string; icon: string; title: string; subtitle: string }[] = [
  { href: '/loans', icon: '🏦', title: 'وام‌ها', subtitle: 'ثبت قرارداد وام + گزارش اقساط/معوقه + ثبت رسید قسط' },
  { href: '/expenses', icon: '🧾', title: 'هزینه‌ها', subtitle: 'ثبت هزینه‌های جدیدِ خارج از ماندهٔ اعلامی حساب' },
  { href: '/balance', icon: '📈', title: 'موجودی ماه بعد', subtitle: 'پول حساب، طلب از وام‌گیرندگان و پیش‌بینی ماه بعد' },
  { href: '/cash', icon: '💵', title: 'پول همین ماه', subtitle: 'ریز دریافت/پرداخت ماه بدون دوباره‌شماری' },
];

export default function MoreScreen() {
  const theme = useTheme();

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader
          title="بیشتر"
          subtitle="بخش‌های تکمیلی صندوق (طبق شیت‌های اکسل)"
        >
          <SyncButton />
        </ScreenHeader>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>بخش‌ها</SectionTitle>
          {ITEMS.map((item) => (
            <View key={item.href} style={styles.itemRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="smallBold">
                  {item.icon} {item.title}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {item.subtitle}
                </ThemedText>
              </View>
              <AppButton label="باز کردن" variant="secondary" onPress={() => router.push(item.href as never)} />
            </View>
          ))}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row-reverse', alignItems: 'center', gap: Spacing.two },
  itemRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
});
