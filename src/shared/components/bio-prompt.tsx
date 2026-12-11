/**
 * پیشنهاد فعال‌سازی ورود با اثر انگشت — بعد از ورود و تعیین رمز، یک بار نمایش داده می‌شود.
 * همهٔ نقش‌ها: عضو · مدیر · حسابدار. با «بعداً» دیگر پرسیده نمی‌شود.
 */

import { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { bioEnroll, dismissBioPrompt, isBioDeviceAvailable, isBioDismissed, readBio } from '@/shared/utils/bio';
import { alertDialog } from '@/shared/utils/dialog';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export function BioPrompt() {
  const { user } = useAuth();
  const { data } = useApp();
  const theme = useTheme();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const profileCompleted = user?.memberId
    ? Boolean(data.members.find((m) => m.id === user.memberId)?.profileCompletedAt)
    : true;

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (!user || user.mustChangePassword) return;
    if (!profileCompleted) return; // بعد از تکمیل اطلاعات حساب
    if (readBio() || isBioDismissed()) return;
    const timer = setTimeout(() => {
      isBioDeviceAvailable().then((available) => {
        if (available) setVisible(true);
      });
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.username, user?.mustChangePassword, user?.role, profileCompleted]);

  if (!user) return null;

  const enable = async () => {
    setBusy(true);
    const result = await bioEnroll(user.username);
    setBusy(false);
    if (result.ok) {
      setVisible(false);
      alertDialog('ورود با اثر انگشت فعال شد ✓', 'از این پس هر بار که وارد برنامه می‌شوید، با اثر انگشت وارد شوید.');
    } else {
      alertDialog('فعال‌سازی انجام نشد', result.error);
    }
  };

  const later = () => {
    dismissBioPrompt();
    setVisible(false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={later}>
      <View style={styles.backdrop}>
        <Card style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="title" style={styles.title}>
            👆 ورود سریع‌تر با اثر انگشت
          </ThemedText>
          <ThemedText style={[styles.body, { color: theme.textSecondary }]}>
            {'می‌خواهید ورود با اثر انگشت را فعال کنید؟\nهر بار که از برنامه خارج می‌شوید، فقط با اثر انگشت وارد می‌شوید — بدون نیاز به نام کاربری و رمز.'}
          </ThemedText>
          <AppButton label="فعال‌سازی ورود با اثر انگشت" onPress={enable} disabled={busy} style={styles.btn} />
          <AppButton label="بعداً" variant="ghost" onPress={later} style={styles.btn} />
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.three,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    padding: Spacing.four,
    alignItems: 'center',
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
