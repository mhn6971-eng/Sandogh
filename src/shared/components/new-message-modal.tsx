/**
 * «پیام جدید» — با ورود به برنامه، اگر پیام‌خوانده‌نشده‌ای باشد اول نمایش داده می‌شود؛
 * با زدن «دیدم»، پیام به «صندوق پیام‌ها» می‌رود (و پیام بعدی نشان داده می‌شود).
 */

import { Modal, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import type { UserMessage } from '@/shared/domain/types';
import { toFaDigits } from '@/shared/utils/format';
import { Radius, Spacing } from '@/theme/theme';

/** پیام‌های خوانده‌نشدهٔ کاربر فعلی */
export function useInboxMessages(): UserMessage[] {
  const { user } = useAuth();
  const { data } = useApp();
  if (!user) return [];
  return data.messages.filter((m) => {
    const relevant =
      user.role === 'member'
        ? m.to === 'member' && (m.toMemberId === null || m.toMemberId === user.memberId)
        : m.to === (user.role === 'manager' ? 'manager' : 'accountant');
    if (!relevant) return false;
    return !m.readBy.includes('*') && !m.readBy.includes(user.username);
  });
}

export function NewMessageModal() {
  const { user } = useAuth();
  const { markMessageRead } = useApp();
  const pending = useInboxMessages();
  const current = pending[0] ?? null;

  // با سرور یدک «دیدم» ذخیره نمی‌شود و پنجره بسته نمی‌ماند؛ پیام در صندوق پیام‌ها دیده می‌شود
  return (
    <Modal visible={!!current && !user?.standbyAt} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <Card style={styles.sheet}>
          <ThemedText type="subtitle">📩 پیام جدید</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            از {current?.fromName ?? ''}
            {pending.length > 1 ? ` — ${toFaDigits(pending.length)} پیام جدید` : ''}
          </ThemedText>
          <View style={styles.bodyBox}>
            <ThemedText type="small">{current?.body ?? ''}</ThemedText>
          </View>
          <AppButton
            label="دیدم ✓"
            onPress={() => {
              if (current && user) markMessageRead(current.id, user.username);
            }}
          />
          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            این پیام در «صندوق پیام‌ها» می‌ماند.
          </ThemedText>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: Spacing.three,
  },
  sheet: {
    gap: Spacing.two,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
  bodyBox: {
    backgroundColor: 'rgba(127,127,127,0.08)',
    borderRadius: Radius.two,
    padding: Spacing.two,
    minHeight: 60,
  },
});
