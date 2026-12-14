/**
 * «تغییر رمز» — اجباری برای اولین ورود (۴ تا ۸ رقم، فقط عدد).
 */

import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, TextField } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { alertDialog } from '@/shared/utils/dialog';
import { PASSWORD_RULE } from '@/shared/utils/password';
import { FEATURES } from '@/shared/config/features';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function ChangePasswordScreen() {
  const { user, changePassword } = useAuth();
  const theme = useTheme();

  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!user) return <Redirect href="/" />;

  const forced = user.mustChangePassword;

  const handleSave = async () => {
    if (first !== second) {
      setError('رمزهای واردشده یکسان نیستند.');
      return;
    }
    const result = await changePassword(first);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    alertDialog('رمز تغییر کرد ✓', 'از این پس با رمز جدید وارد می‌شوید.');
    if (user.role === 'member') {
      router.replace('/profile'); // تکمیل پروفایل بعد از تعویض رمز
    } else {
      router.replace('/home');
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
            {forced ? 'تعریف رمز جدید' : 'تغییر رمز عبور'}
          </ThemedText>
          {forced ? (
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              برای امنیت، قبل از ورود به برنامه باید رمز جدید تعریف کنید.
            </ThemedText>
          ) : null}

          <TextField label={`رمز جدید (${PASSWORD_RULE})`} value={first} onChangeText={(t) => { setFirst(t); setError(null); }} keyboardType="number-pad" secureTextEntry placeholder={FEATURES.SUPABASE_AUTH ? '۶ تا ۸ رقم' : '۴ تا ۸ رقم'} />
          <TextField label="تکرار رمز جدید" value={second} onChangeText={(t) => { setSecond(t); setError(null); }} keyboardType="number-pad" secureTextEntry />

          {error ? (
            <ThemedText type="small" style={{ color: theme.danger, textAlign: 'center' }}>
              {error}
            </ThemedText>
          ) : null}

          <AppButton label="ذخیرهٔ رمز جدید" onPress={handleSave} />
          {!forced ? <AppButton label="انصراف" variant="ghost" onPress={() => router.back()} /> : null}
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
