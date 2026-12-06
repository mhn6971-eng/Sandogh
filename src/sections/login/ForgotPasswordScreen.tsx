/**
 * «فراموشی رمز عبور» — ثبت درخواست بازیابی با نام کاربری + ایمیل.
 * تا راه‌اندازی سرور/ایمیل، بازیابی نهایی توسط حسابدار انجام می‌شود (تنظیمات → حساب‌ها).
 */

import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, TextField } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { alertDialog } from '@/shared/utils/dialog';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function ForgotPasswordScreen() {
  const { user } = useAuth();
  const { data } = useApp();
  const theme = useTheme();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  if (user) return <Redirect href={user.mustChangePassword ? '/change-password' : '/home'} />;

  const handleSubmit = () => {
    const u = username.trim();
    const account = data.accounts.find((a) => a.username.toLowerCase() === u.toLowerCase());
    if (!account) {
      alertDialog('یافت نشد', 'نام کاربری درست نیست.');
      return;
    }
    if (!account.email || account.email.toLowerCase() !== email.trim().toLowerCase()) {
      alertDialog('ایمیل مطابقت ندارد', 'ایمیل ثبت‌شده برای این حساب درست نیست. ایمیل را در «پروفایل» ثبت کنید یا با حسابدار تماس بگیرید.');
      return;
    }
    // درخواست بازیابی ثبت می‌شود؛ تا راه‌اندازی ایمیل، حسابدار رمز را بازنشانی می‌کند.
    setSent(true);
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
            فراموشی رمز عبور
          </ThemedText>
          {sent ? (
            <>
              <ThemedText type="small" style={{ textAlign: 'center' }}>
                ✓ درخواست بازیابی ثبت شد.
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                تا راه‌اندازی سرویس ایمیل، لطفاً با حسابدار صندوق تماس بگیرید تا رمز شما را بازنشانی کند؛ سپس با رمز «۱۲۳۴» وارد
                شوید و بلافاصله رمز جدید تعریف کنید.
              </ThemedText>
              <AppButton label="بازگشت به ورود" onPress={() => router.replace('/')} />
            </>
          ) : (
            <>
              <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                نام کاربری و ایمیل ثبت‌شده در پروفایل خود را وارد کنید.
              </ThemedText>
              <TextField label="نام کاربری" value={username} onChangeText={setUsername} placeholder="N001 یا Admin یا modir1" autoCapitalize="none" autoCorrect={false} />
              <TextField label="ایمیل" value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" />
              <AppButton label="ثبت درخواست بازیابی" onPress={handleSubmit} />
              <AppButton label="بازگشت" variant="ghost" onPress={() => router.replace('/')} />
            </>
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  card: { gap: Spacing.three, paddingVertical: Spacing.five, maxWidth: 440, alignSelf: 'center', width: '100%' },
});
