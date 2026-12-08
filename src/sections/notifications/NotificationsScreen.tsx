/**
 * «صفحهٔ اعلان‌ها» — همهٔ اعلان‌های «حسابِ فعالِ این دستگاه» در یک جا:
 * اعلان‌ها بر اساس حسابِ واردشده جدا می‌شوند (اعضا: اعلان‌های خودشان؛
 * مدیر/حسابدار: اعلان‌های خودشان + هشدار بررسی واریزها اگر مسئول باشند).
 */

import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { isPaymentReviewer } from '@/shared/domain/reviewers';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, Pill, SectionTitle } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import type { UserMessage } from '@/shared/domain/types';
import { formatJalaliShort } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

function tagLabel(m: UserMessage): string {
  if (m.tag?.startsWith('rem:dep:')) return 'یادآور واریز ماهانه';
  if (m.tag?.startsWith('rem:loan:')) return 'یادآور قسط وام';
  if (m.reply) return 'پاسخ مدیر/حسابدار';
  return 'پیام';
}

export default function NotificationsScreen() {
  const { user } = useAuth();
  const { data, markMessageRead, markNotificationsRead } = useApp();
  const theme = useTheme();
  const [showRead, setShowRead] = useState(false);

  const mine = useMemo(() => {
    const list = data.messages.filter((m) => {
      if (!user) return false;
      if (user.role === 'member') {
        return m.toMemberId === user.memberId || (m.to === 'member' && m.toMemberId === null);
      }
      if (user.role === 'manager') return m.to === 'manager';
      return m.to === 'accountant';
    });
    const unread = list.filter((m) => !m.readBy.includes('*') && !m.readBy.includes(user?.username ?? ''));
    const read = list.filter((m) => m.readBy.includes('*') || m.readBy.includes(user?.username ?? ''));
    return { unread, read };
  }, [data.messages, user]);

  // «دیده‌شدن = خوانده‌شدن» — نشان‌های بالای برنامه با باز کردن این صفحه پاک می‌شوند
  useEffect(() => {
    if (!user) return;
    const markAll = () => {
      for (const m of mine.unread) markMessageRead(m.id, user.username);
      if (data.notifications.some((n) => !n.read)) markNotificationsRead();
    };
    const timer = setTimeout(markAll, 200);
    return () => {
      clearTimeout(timer);
      markAll();
    };
  }, [mine, user, data.notifications, markMessageRead, markNotificationsRead]);

  const pendingCount = data.payments.filter((p) => p.review === 'pending').length;
  const reviewer = !!user && isPaymentReviewer(user.username, data);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="اعلان‌ها" subtitle={`اعلان‌های حساب ${user?.username ?? ''} — دیگر حساب‌ها اعلانی اینجا نمی‌بینند`} />

        {reviewer && pendingCount > 0 ? (
          <Card style={{ gap: Spacing.two, borderColor: theme.warning, borderWidth: 1 }}>
            <SectionTitle>⚠️ واریز در انتظار بررسی</SectionTitle>
            <ThemedText type="small" themeColor="textSecondary">
              {pendingCount} واریز منتظر تأیید شماست.
            </ThemedText>
            <AppButton label="بررسی واریزها" onPress={() => router.push('/payments')} />
          </Card>
        ) : null}

        {mine.unread.length > 0 ? (
          <>
            <SectionTitle>جدید ({mine.unread.length})</SectionTitle>
            {mine.unread.map((m) => (
              <Card key={m.id} style={{ gap: Spacing.one, borderColor: theme.primary, borderWidth: 1 }}>
                <View style={styles.rowBetween}>
                  <Pill label={tagLabel(m)} />
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatJalaliShort(m.createdAt.slice(0, 10))}
                  </ThemedText>
                </View>
                <ThemedText type="small">{m.body}</ThemedText>
                {m.reply ? (
                  <ThemedText type="small" style={{ color: theme.primary }}>
                    پاسخ: {m.reply}
                  </ThemedText>
                ) : null}
                <AppButton label="✓ دیدم" variant="secondary" onPress={() => user && markMessageRead(m.id, user.username)} />
              </Card>
            ))}
          </>
        ) : (
          <EmptyState title="اعلان جدیدی نیست" message="یادآورها، پاسخ‌ها و هشدارهای مربوط به حساب شما اینجا نمایش داده می‌شود." />
        )}

        {mine.read.length > 0 ? (
          <>
            <SectionTitle>قبلی‌ها ({mine.read.length})</SectionTitle>
            <AppButton
              label={showRead ? 'پنهان کردن' : 'نمایش اعلان‌های قبلی'}
              variant="ghost"
              onPress={() => setShowRead((v) => !v)}
            />
            {showRead
              ? mine.read
                  .slice(0, 30)
                  .map((m) => (
                    <Card key={m.id} style={{ gap: Spacing.one, opacity: 0.75 }}>
                      <View style={styles.rowBetween}>
                        <Pill label={tagLabel(m)} />
                        <ThemedText type="small" themeColor="textSecondary">
                          {formatJalaliShort(m.createdAt.slice(0, 10))}
                        </ThemedText>
                      </View>
                      <ThemedText type="small">{m.body}</ThemedText>
                    </Card>
                  ))
              : null}
          </>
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
    paddingBottom: Spacing.six,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  rowBetween: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
});
