/**
 * صفحهٔ ورود — نام کاربری + رمز.
 * حسابدار: Admin · مدیر: modir1 / modir2 · عضو: کد عضو (مثل N001)
 * رمز اولیهٔ مدیر/عضو: ۱۲۳۴ → با اولین ورود، تغییر رمز اجباری.
 */

import { Redirect, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DesignerCredit } from '@/shared/components/designer-credit';
import { SelectField } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, TextField } from '@/shared/components/ui';
import { useAuth, ROLE_LABELS } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const LOGO = require('@/assets/images/shabzendeh-logo.webp');

export default function LoginScreen() {
  const { user, login } = useAuth();
  const { data } = useApp();
  const theme = useTheme();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  // فهرست حساب‌ها برای انتخاب با «تیک»: حسابدار، مدیرها، سپس اعضا (با نام)
  const accountOptions = useMemo(() => {
    const rank = (role: string) => (role === 'accountant' ? 0 : role === 'manager' ? 1 : 2);
    return [...data.accounts]
      .sort((a, b) => rank(a.role) - rank(b.role) || a.username.localeCompare(b.username))
      .map((a) => {
        const memberName = a.memberId ? data.members.find((m) => m.id === a.memberId)?.fullName : null;
        const label = memberName ? `${memberName} (${a.username})` : `${a.username} — ${ROLE_LABELS[a.role]}`;
        return { key: a.username, label };
      });
  }, [data.accounts, data.members]);

  if (user) {
    return <Redirect href={user.mustChangePassword ? '/change-password' : '/home'} />;
  }

  const handleLogin = () => {
    const result = login(username, password);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    router.replace('/home'); // صفحه‌ها خودشان کاربرِ باید-رمز-عوض-کند را به «تغییر رمز» می‌فرستند
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="لوگوی صندوق شب زنده داران" />
          <ThemedText type="subtitle" style={styles.welcome}>
            ورود به صندوق قرض‌الحسنه شب زنده داران
          </ThemedText>

          <SelectField
            label="انتخاب حساب (با تیک)"
            value={username || null}
            onSelect={(key) => {
              setUsername(key);
              if (error) setError(null);
            }}
            options={accountOptions}
            placeholder="حساب خود را از لیست انتخاب کنید…"
          />
          <TextField
            label="نام کاربری"
            value={username}
            onChangeText={(t) => {
              setUsername(t);
              if (error) setError(null);
            }}
            placeholder="N001 یا Admin یا modir1"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TextField
            label="رمز عبور"
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              if (error) setError(null);
            }}
            placeholder="••••"
            secureTextEntry
          />

          {error ? (
            <ThemedText type="small" style={{ color: theme.danger, textAlign: 'center' }}>
              {error}
            </ThemedText>
          ) : null}

          <AppButton label="ورود" onPress={handleLogin} style={{ marginTop: Spacing.one }} />

          <AppButton label="فراموشی رمز عبور؟" variant="ghost" onPress={() => router.push('/forgot-password')} />

          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            رمز اولیهٔ اعضا و مدیرها: ۱۲۳۴ — با اولین ورود، رمز جدید (۴ تا ۸ رقم) تعریف کنید.
          </ThemedText>
        </Card>
        <DesignerCredit />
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
  card: {
    gap: Spacing.three,
    paddingVertical: Spacing.five,
    maxWidth: 440,
    alignSelf: 'center',
    width: '100%',
  },
  logo: {
    width: 150,
    height: 150,
    alignSelf: 'center',
  },
  welcome: {
    textAlign: 'center',
  },
});
