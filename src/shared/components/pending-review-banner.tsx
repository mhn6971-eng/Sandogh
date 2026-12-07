/**
 * هشدار «واریزی برای بررسی» برای حسابدار/مدیر (فقط وب):
 * وقتی واریز جدیدی در وضعیت «در حال بررسی» باشد، نوار هشدار بالای صفحه + اعلان گوشی می‌رود.
 */

import { useEffect, useMemo, useRef } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { ThemedText } from '@/shared/components/themed-text';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { toFaDigits } from '@/shared/utils/format';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export function PendingReviewBanner() {
  const theme = useTheme();
  const { user } = useAuth();
  const { data } = useApp();
  const notifiedRef = useRef<Set<string>>(new Set());

  const isStaff = user?.role === 'accountant' || user?.role === 'manager';
  const pending = useMemo(
    () => (isStaff ? data.payments.filter((p) => p.review === 'pending') : []),
    [isStaff, data.payments],
  );

  // اعلان گوشی — فقط یک بار برای هر واریزِ در انتظار
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    for (const p of pending) {
      if (notifiedRef.current.has(p.id)) continue;
      notifiedRef.current.add(p.id);
      const body = 'واریز جدیدی ثبت شده است؛ لطفاً بررسی شود.';
      const options: NotificationOptions = { body, tag: `pend:${p.id}`, dir: 'rtl', lang: 'fa' };
      void (async () => {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) await reg.showNotification('صندوق شب‌زنده‌داران — واریزی برای بررسی', options);
          else new Notification('صندوق شب‌زنده‌داران — واریزی برای بررسی', options);
        } catch {
          // نادیده
        }
      })();
    }
  }, [pending]);

  if (pending.length === 0) return null;

  return (
    <View style={[styles.banner, { backgroundColor: theme.warning, borderColor: theme.border }]}>
      <ThemedText type="smallBold" style={{ flex: 1, color: '#fff' }}>
        {`🔔 ${toFaDigits(pending.length)} واریزی برای بررسی دارید — لطفاً واریزی‌ها را بررسی کنید.`}
      </ThemedText>
      <Pressable accessibilityRole="button" onPress={() => router.push('/payments' as never)}>
        <ThemedText type="smallBold" style={{ color: '#fff', textDecorationLine: 'underline' }}>
          بررسی
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.two,
    marginHorizontal: Spacing.two,
    marginTop: Spacing.one,
    zIndex: 60,
  },
});
