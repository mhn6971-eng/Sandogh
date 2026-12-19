/**
 * اعلان «نسخهٔ جدید آمد» + ثبت Service Worker (فقط وب).
 * وقتی نسخهٔ جدیدی روی هاست منتشر شود، نوار کوچکی پایین صفحه می‌آید:
 * «نسخهٔ جدید برنامه آمده» با دکمهٔ «بروزرسانی» و «فعلاً نه».
 */

import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export function UpdateBanner() {
  const theme = useTheme();
  const [updateReady, setUpdateReady] = useState(false);
  const waitingRef = useRef<ServiceWorker | null>(null);
  // آیا صفحه از قبل کنترل‌کننده (نسخهٔ قبلی SW) داشت؟
  // اگر نه، نصب بار اول است و نباید صفحه رفرش شود (فیلدهای کاربر پاک می‌شود).
  const hadControllerRef = useRef(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    hadControllerRef.current = !!navigator.serviceWorker.controller;
    let cleanupPoll: (() => void) | null = null;

    const register = async () => {
      try {
        // مسیر sw از روی manifest تعیین می‌شود تا در زیرمسیر (مثل /Sandogh/) هم درست باشد
        const manifestHref =
          (typeof document !== 'undefined' && document.querySelector('link[rel="manifest"]')?.getAttribute('href')) ||
          '/manifest.json';
        const base = manifestHref.replace(/manifest\.json$/, '');
        const registration = await navigator.serviceWorker.register(`${base}sw.js`, { scope: base });

        // بار اول که صفحه باز می‌شود: اگر نسخهٔ جدید از قبل آماده باشد، همان‌جا اعمال می‌شود
        // (بدون پرسیدن). در طول کار، اگر نسخهٔ جدیدی برسد، نوار «بروزرسانی» نشان داده می‌شود
        // تا ورودی‌های نیمه‌کارهٔ کاربر پاک نشود.
        let openingCheck = true;
        const checkWaiting = () => {
          if (registration.waiting && navigator.serviceWorker.controller) {
            waitingRef.current = registration.waiting;
            if (openingCheck) {
              registration.waiting.postMessage('SKIP_WAITING');
            } else {
              setUpdateReady(true);
            }
          }
        };

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed') checkWaiting();
          });
        });
        checkWaiting();
        openingCheck = false;

        // بررسی دوره‌ای نسخهٔ جدید — هر ۶۰ ثانیه و هر بار بازگشت به برنامه
        const poll = setInterval(() => {
          registration.update().catch(() => {});
        }, 60_000);
        const onVis = () => {
          if (document.visibilityState === 'visible') registration.update().catch(() => {});
        };
        document.addEventListener('visibilitychange', onVis);
        cleanupPoll = () => {
          clearInterval(poll);
          document.removeEventListener('visibilitychange', onVis);
        };
      } catch {
        // ثبت SW شکست بخورد؛ برنامه عادی کار می‌کند.
      }
    };

    void register();

    const onControllerChange = () => {
      // فقط وقتی «نسخهٔ جدید» جایگزین نسخه‌ای شد که از قبل صفحه را کنترل می‌کرد،
      // یک‌بار تازه می‌شویم — نه در نصب بار اول (وگرنه ورودی‌های کاربر پاک می‌شود).
      if (hadControllerRef.current) window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      if (cleanupPoll) cleanupPoll();
    };
  }, []);

  if (!updateReady) return null;

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: theme.backgroundElement, borderColor: theme.border, shadowColor: theme.text },
      ]}>
      <ThemedText type="smallBold" style={{ flex: 1 }}>
        🔄 نسخهٔ جدید برنامه آمده
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          waitingRef.current?.postMessage('SKIP_WAITING');
        }}
        style={({ pressed }) => [styles.button, { backgroundColor: theme.primary, opacity: pressed ? 0.8 : 1 }]}>
        <ThemedText type="smallBold" style={{ color: '#fff' }}>
          بروزرسانی
        </ThemedText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => setUpdateReady(false)}
        style={({ pressed }) => [styles.button, { backgroundColor: 'transparent', opacity: pressed ? 0.7 : 1 }]}>
        <ThemedText type="small" themeColor="textSecondary">
          فعلاً نه
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: Spacing.six,
    left: Spacing.two,
    right: Spacing.two,
    maxWidth: 480,
    marginHorizontal: 'auto',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.two,
    borderRadius: Radius.three,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
    zIndex: 100,
  },
  button: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: Radius.two,
  },
});
