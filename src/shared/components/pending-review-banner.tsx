/**
 * هشدار «واریزی برای بررسی» برای حسابدار/مدیر (فقط وب):
 * هر واریزِ در انتظار با نام عضو و مبلغ و ماه فهرست می‌شود؛ با زدن «بررسی»
 * مستقیم به همان واریز می‌رود و کارت آن چشمک می‌زند.
 * تا وقتی واریزی بررسی نشده باشد، هشدار می‌ماند؛ با بررسیِ یک نفر، برای همه برداشته می‌شود.
 */

import { useEffect, useMemo, useRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { ThemedText } from '@/shared/components/themed-text';
import { useAuth } from '@/shared/domain/auth';
import { isPaymentReviewer } from '@/shared/domain/reviewers';
import { useApp } from '@/shared/domain/store';
import { formatNumber, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';
import { Radius, Spacing } from '@/theme/theme';

export const FOCUS_PAYMENT_EVENT = 'sandogh:focus-payment';

export function PendingReviewBanner() {
  const { user } = useAuth();
  const { data } = useApp();
  const notifiedRef = useRef<Set<string>>(new Set());

  // فقط «یک مدیر + یک حسابدار» (مسئولان بررسی) هشدار را می‌بینند — نه همه
  const isStaff = !!user && isPaymentReviewer(user.username, data);
  const pending = useMemo(
    () =>
      isStaff
        ? data.payments
            .filter((p) => p.review === 'pending')
            .map((p) => ({
              ...p,
              memberName: data.members.find((m) => m.id === p.memberId)?.fullName ?? p.memberId,
            }))
            .sort((a, b) => (a.memberName > b.memberName ? 1 : -1))
        : [],
    [isStaff, data.payments, data.members],
  );

  // اعلان گوشی — فقط یک بار برای هر واریزِ در انتظار
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    for (const p of pending) {
      if (notifiedRef.current.has(p.id)) continue;
      notifiedRef.current.add(p.id);
      const body = `${p.memberName} — ${formatNumber(p.amount)} ریال (${JALALI_MONTHS[p.month - 1]} ${toFaDigits(p.year)}) را بررسی کنید.`;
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

  const focus = (memberId: string, paymentId: string) => {
    router.push('/payments' as never);
    setTimeout(() => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(FOCUS_PAYMENT_EVENT, { detail: { memberId, paymentId } }));
      }
    }, 350);
  };

  return (
    <View style={[styles.banner, { backgroundColor: '#B45309', borderColor: '#92400E' }]}>
      <ThemedText type="smallBold" style={{ color: '#fff' }}>
        {`🔔 ${toFaDigits(pending.length)} واریزی برای بررسی دارید:`}
      </ThemedText>
      <ScrollView style={{ maxHeight: 132 }} contentContainerStyle={{ gap: 4 }}>
        {pending.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            onPress={() => focus(p.memberId, p.id)}
            style={({ pressed }) => [styles.item, { opacity: pressed ? 0.7 : 1 }]}>
            <ThemedText type="small" style={{ color: '#fff', flex: 1 }}>
              {`${p.memberName} — ${JALALI_MONTHS[p.month - 1]} ${toFaDigits(p.year)}`}
            </ThemedText>
            <ThemedText type="small" style={{ color: '#fff' }}>{`${formatNumber(p.amount)} ریال`}</ThemedText>
            <ThemedText type="smallBold" style={{ color: '#FDE68A', textDecorationLine: 'underline' }}>
              بررسی
            </ThemedText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.two,
    marginHorizontal: Spacing.two,
    marginTop: Spacing.one,
    zIndex: 60,
  },
  item: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: 2,
  },
});
