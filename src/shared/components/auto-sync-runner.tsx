/**
 * «همگام‌سازی خودکار هر ۳۰ ثانیه» (فقط وب) — برای همهٔ نقش‌ها (عضو، مدیر، حسابدار):
 * در هر چرخه، برنامه با همهٔ جاهایی که اطلاعات و نسخهٔ برنامه زندگی می‌کند به‌روز می‌شود:
 *  ۱) سرور همگام‌سازی ابری (Supabase): دریافت تغییرات دیگران + ارسال تغییرات خودی.
 *  ۲) سایت و مخزن (GitHub/Pages): بررسی version.json — اگر نسخهٔ جدید منتشر شده باشد
 *     نوار «نسخهٔ جدید آمده» با دکمهٔ بروزرسانی نشان داده می‌شود.
 *  ۳) گوگل‌درایو: به‌روزرسانی فایل پشتیبان (در صورت فعال بودن در تنظیمات).
 * وضعیت آخرین چرخه در sync-status نمایش داده می‌شود.
 */

import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { hardRefresh, manifestBase } from '@/shared/components/update-card';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { runBaleBackup, runDriveBackup } from '@/shared/utils/drive-backup';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export const AUTO_SYNC_INTERVAL_MS = 30 * 1000; // همگام‌سازی و بررسی نسخه: هر ۳۰ ثانیه
export const AUTO_BACKUP_INTERVAL_MS = 5 * 60 * 1000; // پشتیبان درایو/بله: هر ۵ دقیقه
export const SYNC_STATUS_KEY = 'sandogh-shab:auto-sync-status:v1';

export function writeSyncStatus(message: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SYNC_STATUS_KEY, JSON.stringify({ at: Date.now(), message }));
      window.dispatchEvent(new CustomEvent('sandogh:sync-status'));
    }
  } catch {
    // وضعیت فرعی است
  }
}

export function readSyncStatus(): { at: number; message: string } | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SYNC_STATUS_KEY);
    return raw ? (JSON.parse(raw) as { at: number; message: string }) : null;
  } catch {
    return null;
  }
}

/** بررسی نسخهٔ منتشرشده در برابر نسخهٔ در حال اجرا */
export async function checkPublishedVersion(): Promise<{ newer: boolean; builtAt?: string }> {
  try {
    const base = manifestBase();
    const res = await fetch(`${base}version.json?ts=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return { newer: false };
    const ver = (await res.json()) as { builtAt?: string };
    const local = typeof window !== 'undefined' ? (window as unknown as { __SANDOGH_BUILD__?: string }).__SANDOGH_BUILD__ : undefined;
    return { newer: !!ver.builtAt && !!local && ver.builtAt !== local, builtAt: ver.builtAt };
  } catch {
    return { newer: false };
  }
}

export function AutoSyncRunner() {
  const { user } = useAuth();
  const { data, syncData } = useApp();
  const theme = useTheme();
  const busyRef = useRef(false);
  const lastBackupRef = useRef(0);
  const updateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    if (!user || Platform.OS !== 'web' || typeof window === 'undefined') return;

    const runCycle = async () => {
      if (busyRef.current) return;
      busyRef.current = true;
      const parts: string[] = [];
      try {
        const ver = await checkPublishedVersion();
        if (ver.newer) {
          setUpdateReady(true);
          // بروزرسانی خودکار نسخه — مگر کاربر در حال تایپ باشد
          if (!updateTimerRef.current) {
            updateTimerRef.current = setTimeout(() => {
              updateTimerRef.current = null;
              const el = typeof document !== 'undefined' ? document.activeElement : null;
              const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable);
              if (!typing) void hardRefresh();
            }, 10000);
          }
        }
      } catch {
        /* وضعیت نسخه فرعی است */
      }
      try {
        const message = await syncData();
        parts.push(message);
      } catch {
        parts.push('همگام‌سازی ناموفق');
      }
      // پشتیبان درایو/بله هر ۵ دقیقه (نه در هر چرخهٔ ۳۰ ثانیه‌ای)
      if (data.settings.autoDriveBackup && Date.now() - lastBackupRef.current > AUTO_BACKUP_INTERVAL_MS) {
        lastBackupRef.current = Date.now();
        try {
          parts.push(await runDriveBackup(data.settings, data));
          const baleRes = await runBaleBackup(data.settings, data);
          if (baleRes) parts.push(baleRes.message);
        } catch {
          parts.push('درایو: خطا');
        }
      }
      writeSyncStatus(parts.filter(Boolean).join(' · ') || 'همگام‌سازی انجام شد');
      busyRef.current = false;
    };

    const first = setTimeout(() => void runCycle(), 4000);
    const timer = setInterval(() => void runCycle(), AUTO_SYNC_INTERVAL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (!updateReady) return null;

  return (
    <View style={[styles.bar, { backgroundColor: theme.warning + '22', borderColor: theme.warning }]}>
      <ThemedText type="small" numberOfLines={1} style={{ flex: 1, fontSize: 11, lineHeight: 15 }}>
        نسخهٔ جدید — بروزرسانی خودکار تا چند لحظهٔ دیگر
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="بروزرسانی برنامه"
        onPress={() => {
          void hardRefresh();
        }}
        style={({ pressed }) => [styles.button, { backgroundColor: theme.primary, opacity: pressed ? 0.6 : 1 }]}
      >
        <ThemedText type="small" style={{ color: theme.onPrimary, fontSize: 11 }}>
          بروزرسانی
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    borderRadius: Radius.three,
    borderWidth: 1,
    minHeight: 28,
  },
  button: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
    alignItems: 'center',
  },
});
