/**
 * صفحهٔ ورود — لوگوی صندوق، خوش‌آمد، تیک «عضو/مدیر»، نام کاربری و رمز.
 */

import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, TextField } from '@/shared/components/ui';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { ROLE_LABELS, useAuth, type UserRole } from '@/shared/domain/auth';
import { useTheme } from '@/theme/use-theme';

const LOGO = require('@/assets/images/shabzendeh-logo.webp');

const ROLES: { key: UserRole; icon: string; hint: string }[] = [
  { key: 'member', icon: '👥', hint: 'ورود اعضا' },
  { key: 'manager', icon: '🛡️', hint: 'ورود مدیران' },
];

export default function LoginScreen() {
  const { user, login } = useAuth();
  const theme = useTheme();

  const [role, setRole] = useState<UserRole | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  // اگر قبلاً وارد شده، مستقیم به برنامه برو.
  if (user) {
    return <Redirect href="/home" />;
  }

  const handleLogin = () => {
    if (!role) {
      setError('ابتدا یکی از گزینه‌های «عضو» یا «مدیر» را انتخاب کنید.');
      return;
    }
    const result = login(username, password, role);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    router.replace('/home');
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          {/* لوگوی صندوق */}
          <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="لوگوی صندوق شب زنده داران" />

          <ThemedText type="subtitle" style={styles.welcome}>
            به صندوق قرض‌الحسنه شب زنده داران خوش آمدید
          </ThemedText>

          {/* تیک نقش ورود */}
          <View style={styles.roleRow}>
            {ROLES.map((r) => {
              const active = role === r.key;
              return (
                <Pressable
                  key={r.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setRole(r.key);
                    if (error) setError(null);
                  }}
                  style={({ pressed }) => [
                    styles.roleCard,
                    {
                      backgroundColor: active ? theme.backgroundSelected : theme.background,
                      borderColor: active ? theme.primary : theme.border,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}>
                  <ThemedText style={{ fontSize: 26, textAlign: 'center' }}>{r.icon}</ThemedText>
                  <ThemedText type="smallBold" style={{ color: active ? theme.primary : theme.text, textAlign: 'center' }}>
                    {active ? '✓ ' : ''}
                    {ROLE_LABELS[r.key]}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                    {r.hint}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          {/* نام کاربری و رمز */}
          <TextField
            label="نام کاربری"
            value={username}
            onChangeText={(t) => {
              setUsername(t);
              if (error) setError(null);
            }}
            placeholder="mhn"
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

          <AppButton label="ورود به صندوق" onPress={handleLogin} style={{ marginTop: Spacing.one }} />

          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            ورود موقت تا راه‌اندازی حساب‌های اعضا
          </ThemedText>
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
  card: {
    gap: Spacing.three,
    paddingVertical: Spacing.five,
    maxWidth: 440,
    alignSelf: 'center',
    width: '100%',
  },
  logo: {
    width: 170,
    height: 170,
    alignSelf: 'center',
  },
  welcome: {
    textAlign: 'center',
  },
  roleRow: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
  },
  roleCard: {
    flex: 1,
    gap: Spacing.one,
    borderWidth: 2,
    borderRadius: 16,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.two,
  },
});
