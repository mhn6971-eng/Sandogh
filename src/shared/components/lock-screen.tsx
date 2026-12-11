/**
 * صفحهٔ قفل — وقتی برنامه قفل می‌شود (۵ دقیقه خروج از برنامه یا ۲ ساعت بی‌فعالیتی).
 * بازشدن: اثر انگشت (همهٔ نقش‌ها) یا ورود با رمز عبور.
 */

import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { bioEnroll, isBioDeviceAvailable, readBio } from '@/shared/utils/bio';
import { alertDialog } from '@/shared/utils/dialog';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const LOGO = require('@/assets/images/logo-truck-road.png');

export function LockScreen() {
  const { user, locked, bioUnlock, logout } = useAuth();
  const theme = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // وضعیت فعال‌بودن اثر انگشت در state نگه داشته می‌شود (خواندن مستقیم در render توسط کامپایلر کش می‌شود)
  const [enrolled, setEnrolled] = useState(() => typeof localStorage !== 'undefined' && readBio() !== null);

  useEffect(() => {
    if (!locked || !user) return;
    const t = setTimeout(() => {
      setEnrolled(typeof localStorage !== 'undefined' && readBio() !== null);
    }, 0);
    return () => clearTimeout(t);
  }, [locked, user?.username]);

  if (!locked || !user) return null;

  const unlockWithFinger = async () => {
    setBusy(true);
    setError(null);
    const result = await bioUnlock();
    setBusy(false);
    if (!result.ok) setError(result.error);
  };

  const enableFinger = async () => {
    const available = await isBioDeviceAvailable();
    if (!available) {
      alertDialog('امکان‌پذیر نیست', 'این دستگاه از ورود با اثر انگشت پشتیبانی نمی‌کند.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await bioEnroll(user.username);
    setBusy(false);
    if (result.ok) {
      setEnrolled(true);
      alertDialog('ورود با اثر انگشت فعال شد ✓', 'از این پس با اثر انگشت وارد برنامه می‌شوید.');
    } else {
      setError(result.error);
    }
  };

  return (
    <View style={[styles.overlay, { backgroundColor: theme.background }]}>
      <View style={styles.inner}>
        <Card style={{ width: '100%', maxWidth: MaxContentWidth, alignItems: 'center', padding: Spacing.four }}>
          <Image source={LOGO} style={styles.logo} resizeMode="contain" />
          <ThemedText type="title" style={styles.title}>
            🔒 برنامه قفل شد
          </ThemedText>
          <ThemedText style={[styles.body, { color: theme.textSecondary }]}>
            {enrolled
              ? 'برای ادامه، اثر انگشت خود را تأیید کنید.'
              : 'برای ادامه، وارد شوید یا ورود با اثر انگشت را فعال کنید.'}
          </ThemedText>

          {enrolled ? (
            <AppButton
              label="👆 ورود با اثر انگشت"
              onPress={unlockWithFinger}
              disabled={busy}
              style={styles.btn}
            />
          ) : (
            <AppButton
              label="👆 فعال‌سازی ورود با اثر انگشت"
              onPress={enableFinger}
              disabled={busy}
              style={styles.btn}
            />
          )}

          {error ? (
            <ThemedText type="small" style={{ color: theme.danger, textAlign: 'center', marginTop: Spacing.two }}>
              {error}
            </ThemedText>
          ) : null}

          <AppButton label="ورود با رمز عبور" variant="ghost" onPress={logout} style={styles.btn} />
        </Card>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
    elevation: 1000,
  },
  inner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.three,
  },
  logo: {
    width: 84,
    height: 84,
    borderRadius: 18,
    marginBottom: Spacing.three,
  },
  title: {
    textAlign: 'center',
    marginBottom: Spacing.two,
  },
  body: {
    textAlign: 'center',
    marginBottom: Spacing.three,
  },
  btn: {
    width: '100%',
    marginTop: Spacing.two,
  },
});
