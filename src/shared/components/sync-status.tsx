/**
 * «وضعیت اتصال و همگام‌سازی» — نوار بالای برنامه:
 * آیا دستگاه به اینترنت متصل است؟ چرا داده‌ها همگام نیستند؟ + دکمهٔ «بروزرسانی اطلاعات».
 * داده‌ها ابتدا روی دستگاه ذخیره می‌شوند (آفلاین‌محور) و با بروزرسانی، همگام می‌شوند.
 */

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { readSyncStatus } from '@/shared/components/auto-sync-runner';
import { ThemedText } from '@/shared/components/themed-text';
import { useApp } from '@/shared/domain/store';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export function SyncStatusBanner() {
  const { syncData } = useApp();
  const theme = useTheme();
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [busy, setBusy] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [autoStatus, setAutoStatus] = useState<string | null>(null);

  // وضعیت «همگام‌سازی خودکار هر ۵ دقیقه»
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const refresh = () => {
      const s = readSyncStatus();
      if (s) {
        const t = new Date(s.at).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
        setAutoStatus(`${s.message} — ${t}`);
      }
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
    setLastSync(new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }));
    setLastMessage(message);
  };

  return (
    <View style={[styles.bar, { backgroundColor: online ? theme.backgroundElement : theme.warning + '22', borderColor: theme.border }]}>
      <View style={styles.status}>
        <ThemedText type="small" style={{ color: online ? theme.success : theme.warning }}>
          {online ? '● متصل' : '● آفلاین'}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {online
            ? lastMessage ?? (lastSync
              ? `همگام‌سازی انجام شد — ${lastSync}`
              : 'داده‌ها روی دستگاه ذخیره می‌شوند؛ برای همگام‌سازی «بروزرسانی اطلاعات» را بزنید.')
            : 'اینترنت قطع است — تغییرات روی دستگاه ذخیره شد و پس از اتصال، با «بروزرسانی اطلاعات» همگام می‌شود.'}
        </ThemedText>
        {autoStatus ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            خودکار: {autoStatus}
          </ThemedText>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="بروزرسانی اطلاعات"
        onPress={handleRefresh}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: theme.primary, opacity: pressed || busy ? 0.6 : 1 },
        ]}
      >
        <ThemedText type="small" style={{ color: theme.onPrimary }}>
          {busy ? 'در حال همگام‌سازی…' : 'بروزرسانی اطلاعات'}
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
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderBottomWidth: 1,
  },
  status: {
    flex: 1,
    gap: 1,
  },
  button: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
});
