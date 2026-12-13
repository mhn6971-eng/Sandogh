/**
 * «تاریخ امروز» زنده: هر ۳۰ ثانیه و هنگام برگشت به برنامه/تب، بررسی می‌شود.
 * با عوض شدن روز، همهٔ صفحه‌هایی که useToday() را صدا زده‌اند دوباره حساب می‌شوند
 * (وضعیت وام‌ها، معوق‌ها، موجودی و…) بدون نیاز به بستن و باز کردن برنامه.
 */
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { todayISO, type ISODate } from '@/shared/utils/jalali';

let current: ISODate = todayISO();
const listeners = new Set<() => void>();
let started = false;

function refresh(): void {
  const next = todayISO();
  if (next !== current) {
    current = next;
    listeners.forEach((l) => l());
  }
}

function start(): void {
  if (started) return;
  started = true;
  setInterval(refresh, 30_000);
  AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
  });
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh();
    });
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** تاریخ امروز (میلادی ISO) که با گذشت زمان و عوض شدن روز به‌روز می‌شود */
export function useToday(): ISODate {
  start();
  return useSyncExternalStore(subscribe, () => current, () => current);
}
