/**
 * صفحهٔ قفل — بعد از ۵ دقیقه خروج از برنامه (فقط بدون «مرا به خاطر بسپار»).
 * بازشدن: ورود با رمز عبور.
 */

import { Image, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const LOGO = require('@/assets/images/logo-truck-road.png');

export function LockScreen() {
  const { user, locked, logout } = useAuth();
  const theme = useTheme();

  if (!locked || !user) return null;

  return (
    <View style={[styles.overlay, { backgroundColor: theme.background }]}>
      <View style={styles.inner}>
        <Card style={{ width: '100%', maxWidth: MaxContentWidth, alignItems: 'center', padding: Spacing.four }}>
          <Image source={LOGO} style={styles.logo} resizeMode="contain" />
          <ThemedText type="title" style={styles.title}>
            🔒 برنامه قفل شد
          </ThemedText>
          <ThemedText style={[styles.body, { color: theme.textSecondary }]}>
            برای ادامه، با رمز عبور وارد شوید.
          </ThemedText>

          <AppButton label="ورود با رمز عبور" onPress={logout} style={styles.btn} />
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
