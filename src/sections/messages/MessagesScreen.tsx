/**
 * «پیام‌ها» — وقتی عضوی فیش/واریز با توضیحات می‌فرستد، اینجا «پیغام جدید» ثبت می‌شود.
 * حسابدار می‌بیند چه کسی، چه زمانی، چقدر و با چه توضیحاتی فیش فرستاده است.
 */

import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, Pill } from '@/shared/components/ui';
import { SyncButton } from '@/shared/components/sync-button';
import { useApp } from '@/shared/domain/store';
import { formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, formatJalaliShort } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

function formatCreated(iso: string): string {
  try {
    const d = new Date(iso);
    return `${formatJalaliShort(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)} — ${toFaDigits(String(d.getHours()).padStart(2, '0'))}:${toFaDigits(String(d.getMinutes()).padStart(2, '0'))}`;
  } catch {
    return '';
  }
}

export default function MessagesScreen() {
  const { data, markNotificationsRead } = useApp();
  const theme = useTheme();

  const items = data.notifications;
  const unread = items.filter((n) => !n.read).length;

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader
          title="پیام‌ها"
          subtitle={unread > 0 ? `📩 ${toFaDigits(unread)} پیغام جدید دارید` : 'فیش‌ها و توضیحات ارسالی اعضا'}
        >
          {unread > 0 ? <AppButton label="خواندن همه" variant="secondary" onPress={markNotificationsRead} /> : null}
          <SyncButton />
        </ScreenHeader>

        {items.length === 0 ? (
          <EmptyState title="پیغامی نیست" message="وقتی عضوی فیش یا واریز با توضیحات بفرستد، اینجا نمایش داده می‌شود." />
        ) : (
          items.map((n) => (
            <Card key={n.id} style={{ gap: Spacing.one }}>
              <View style={styles.rowHeader}>
                <ThemedText type="smallBold" style={{ flex: 1 }}>
                  {n.memberName}
                </ThemedText>
                {!n.read ? <Pill label="جدید" tone="warning" /> : null}
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {formatCreated(n.createdAt)} ·{' '}
                {n.month >= 1 && n.month <= 12 ? `${JALALI_MONTHS[n.month - 1]} ${toFaDigits(n.year)}` : 'ماه نامشخص'} · مبلغ:{' '}
                {formatRial(n.amount)}
              </ThemedText>
              {n.notes ? <ThemedText type="small">توضیحات عضو: {n.notes}</ThemedText> : null}
              {n.receiptImage ? (
                <Image source={{ uri: n.receiptImage }} style={styles.receipt} resizeMode="cover" />
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  (فیشی پیوست نشده)
                </ThemedText>
              )}
            </Card>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingBottom: Spacing.six,
  },
  rowHeader: { flexDirection: 'row-reverse', alignItems: 'center', gap: Spacing.two },
  receipt: { width: '100%', height: 220, borderRadius: 10 },
});
