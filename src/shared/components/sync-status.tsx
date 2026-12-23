/**
 * «وضعیت اتصال و همگام‌سازی» — نوار باریک بالای برنامه (یک سطر کوتاه):
 * وضعیت اتصال + آخرین همگام‌سازی + دکمهٔ کوچک «↻». پیام بلند فقط وقتی لازم باشد
 * (آفلاین یا خطای همگام‌سازی) و در همان سطر، بریده‌شده نمایش داده می‌شود.
 */

import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { readSyncStatus } from '@/shared/components/auto-sync-runner';
import { ThemedText } from '@/shared/components/themed-text';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { primaryAlive } from '@/shared/utils/standby';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

function shortTime(at: number): string {
  return new Date(at).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
}

/** ورود با سرور یدک: «فقط مشاهده»؛ وقتی سرور اصلی برگشت، دکمهٔ ورود دوباره */
function StandbyBar({ at }: { at: number }) {
  const { data } = useApp();
  const { logout } = useAuth();
  const theme = useTheme();
  const [back, setBack] = useState(false);
  const url = data.settings.cloudUrl;
  useEffect(() => {
    let cancelled = false;
    const check = () =>
      void primaryAlive(url).then((alive) => {
        if (!cancelled) setBack(alive);
      });
    check();
    const timer = setInterval(check, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [url]);
  const when = new Date(at).toLocaleString('fa-IR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <View style={[styles.bar, { backgroundColor: theme.warning + '22', borderColor: theme.warning }]}>
      <ThemedText type="small" numberOfLines={1} style={[styles.text, { color: theme.warning }]}>
        {back ? '● سرور اصلی وصل شد' : `● سرور اصلی قطع است — فقط مشاهده · اطلاعات تا ${when}`}
      </ThemedText>
      {back ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            logout();
            router.replace('/');
          }}
          style={({ pressed }) => [styles.button, { backgroundColor: theme.primary, opacity: pressed ? 0.6 : 1 }]}
        >
          <ThemedText type="small" style={{ color: theme.onPrimary, fontSize: 11 }}>
            ورود دوباره
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

export function SyncStatusBanner() {
  const { user } = useAuth();
  return user?.standbyAt ? <StandbyBar at={user.standbyAt} /> : <SyncBar />;
}

function SyncBar() {
  const { syncData } = useApp();
  const theme = useTheme();
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [busy, setBusy] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // وضعیت «همگام‌سازی خودکار هر ۳۰ ثانیه»
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const refresh = () => {
      const s = readSyncStatus();
      if (s) setLastSyncAt(s.at);
    };
    refresh();
    window.addEventListener('sandogh:sync-status', refresh);
    return () => window.removeEventListener('sandogh:sync-status', refresh);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const handleRefresh = async () => {
    if (busy) return;
    setBusy(true);
    const message = await syncData();
    setBusy(false);
    setLastSyncAt(Date.now());
    setFlash(message);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 6000);
  };

  // سطر وضعیت: «● متصل · همگام ۱۳:۴۵» — پیام فقط وقتی لازم است
  const statusText = !online
    ? '● آفلاین — تغییرات روی دستگاه ذخیره می‌شود'
    : flash
      ? `${flash}`
      : lastSyncAt
        ? `● متصل · همگام ${shortTime(lastSyncAt)}`
        : '● متصل';

  return (
    <View style={[styles.bar, { backgroundColor: online ? theme.backgroundElement : theme.warning + '22', borderColor: theme.border }]}>
      <ThemedText
        type="small"
        numberOfLines={1}
        style={[styles.text, { color: online ? (flash ? theme.success : theme.textSecondary) : theme.warning }]}
      >
        {statusText}
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="بروزرسانی اطلاعات"
        onPress={handleRefresh}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: theme.primary, opacity: pressed || busy ? 0.6 : 1 },
        ]}
      >
        <ThemedText type="small" style={{ color: theme.onPrimary, fontSize: 11 }}>
          {busy ? '…' : '↻'}
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    borderBottomWidth: 1,
    minHeight: 28,
  },
  text: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
  },
  button: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
    minWidth: 26,
    alignItems: 'center',
  },
});
