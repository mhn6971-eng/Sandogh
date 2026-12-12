/**
 * صفحهٔ ورود — نام کاربری + رمز.
 * حسابدار: Admin · مدیر: modir1 / modir2 · عضو: کد عضو (مثل N001)
 * رمز اولیهٔ مدیر/عضو: ۱۲۳۴ → با اولین ورود، تغییر رمز اجباری.
 */

import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DesignerCredit } from '@/shared/components/designer-credit';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, TextField } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { bioEnroll, readBio, readLegacyBio, type BioRecord } from '@/shared/utils/bio';
import { useApp } from '@/shared/domain/store';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const LOGO = require('@/assets/images/logo-truck-road.png');

export default function LoginScreen() {
  const { user, login, bioUnlock } = useAuth();
  const { data, syncData, hydrated } = useApp();
  const theme = useTheme();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  // دریافت اطلاعات از سرور پیش از ورود — تا رمزِ واقعیِ حساب (و پرچم «عوض رمز») از سرور خوانده شود؛
  // وگرنه دستگاهِ تازه با دادهٔ پیش‌فرض (۱۲۳۴) ورود می‌کند و هر بار «رمز جدید» می‌خواهد.
  const [syncChecked, setSyncChecked] = useState(false);
  const syncRef = useRef(syncData);
  useEffect(() => {
    syncRef.current = syncData;
  });
  useEffect(() => {
    if (user || !hydrated) return;
    let cancelled = false;
    const done = () => {
      if (!cancelled) setSyncChecked(true);
    };
    // حداکثر ۶ ثانیه صبر — اگر اینترنت قطع بود، با دادهٔ محلی ادامه می‌دهیم
    const timeout = setTimeout(done, 6000);
    void (async () => {
      try {
        await syncRef.current();
      } catch {
        // آفلاین — با دادهٔ محلی ورود می‌کنیم
      }
      clearTimeout(timeout);
      done();
    })();
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [user, hydrated]);
  // دو گزینهٔ ورود: «مدیر / حسابدار» یا «اعضا» — حساب فقط با گزینهٔ خودش باز می‌شود
  const [mode, setMode] = useState<'manager' | 'member' | null>(null);
  // ورود با اثر انگشت: اگر روی همین دستگاه فعال شده باشد، ورود فقط با اثر انگشت (رمز، راه جایگزین)
  const [bioRecord] = useState<BioRecord | null>(() => {
    try {
      return readBio();
    } catch {
      return null;
    }
  });
  const [usePassword, setUsePassword] = useState(false);
  // اگر ورود با اثر انگشت شکست بخورد (مثلاً روی بعضی گوشی‌های شیائومی) → دکمهٔ فعال‌سازی مجدد نمایش داده شود
  const [bioFailed, setBioFailed] = useState(false);
  // رکورد قدیمی (نسخهٔ ۱) که در اندروید جدید کار نمی‌کند — یک لمس برای فعال‌سازی مجدد
  const [legacy] = useState<BioRecord | null>(() => {
    try {
      return readLegacyBio();
    } catch {
      return null;
    }
  });

  const handleBio = async () => {
    if (!syncChecked) {
      setError('چند لحظه صبر کنید — اطلاعات از سرور دریافت می‌شود.');
      return;
    }
    const result = await bioUnlock();
    if (!result.ok) {
      setError(result.error);
      setBioFailed(true);
    }
  };

  /** فعال‌سازی مجدد برای رکورد فعلی — بعد از شکست ورود با اثر انگشت */
  const handleReEnrollRecord = async () => {
    if (!bioRecord) return;
    setError(null);
    const enrolled = await bioEnroll(bioRecord.username);
    if (!enrolled.ok) {
      setError(enrolled.error);
      return;
    }
    window.location.reload();
  };

  const handleReEnroll = async () => {
    if (!legacy) return;
    setError(null);
    const enrolled = await bioEnroll(legacy.username);
    if (!enrolled.ok) {
      setError(enrolled.error);
      return;
    }
    await handleBio();
    // بعد از فعال‌سازی مجدد، دکمهٔ اثر انگشت با رکورد جدید ظاهر می‌شود
    window.location.reload();
  };



  if (user) {
    return <Redirect href={user.mustChangePassword ? '/change-password' : '/home'} />;
  }

  const handleLogin = () => {
    if (!syncChecked) {
      setError('چند لحظه صبر کنید — اطلاعات از سرور دریافت می‌شود تا رمز درست بررسی شود.');
      return;
    }
    if (!mode) {
      setError('ابتدا یکی از دو گزینهٔ «مدیر / حسابدار» یا «اعضا» را انتخاب کنید.');
      return;
    }
    const account = data.accounts.find((a) => a.username === username.trim());
    if (account) {
      const isMemberAccount = account.role === 'member';
      if (mode === 'member' && !isMemberAccount) {
        setError('این حساب، حساب «عضو» نیست. برای ورود، گزینهٔ «مدیر / حسابدار» را انتخاب کنید.');
        return;
      }
      if (mode === 'manager' && isMemberAccount) {
        setError('حساب اعضا با گزینهٔ «مدیر / حسابدار» باز نمی‌شود؛ گزینهٔ «اعضا» را انتخاب کنید.');
        return;
      }
    }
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

          {bioRecord && !usePassword ? (
            <>
              <ThemedText type="subtitle" style={styles.welcome}>
                👋 {bioRecord.username} — خوش آمدید
              </ThemedText>
              <AppButton label="👆 ورود با اثر انگشت" onPress={handleBio} />
              {error ? (
                <ThemedText type="small" style={{ color: theme.danger, textAlign: 'center' }}>
                  {error}
                </ThemedText>
              ) : null}
              {bioFailed ? (
                <AppButton label="👆 فعال‌سازی مجدد اثر انگشت" variant="secondary" onPress={handleReEnrollRecord} />
              ) : null}
              <AppButton label="ورود با رمز عبور" variant="ghost" onPress={() => setUsePassword(true)} />
            </>
          ) : legacy && !usePassword ? (
            <>
              <ThemedText type="subtitle" style={styles.welcome}>
                👋 {legacy.username} — خوش آمدید
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                برای ورود با اثر انگشت، یک‌بار فعال‌سازی مجدد لازم است (سیستم اندروید نسخهٔ قبلی را نمی‌شناسد).
              </ThemedText>
              <AppButton label="👆 فعال‌سازی مجدد اثر انگشت" onPress={handleReEnroll} />
              {error ? (
                <ThemedText type="small" style={{ color: theme.danger, textAlign: 'center' }}>
                  {error}
                </ThemedText>
              ) : null}
              <AppButton label="ورود با رمز عبور" variant="ghost" onPress={() => setUsePassword(true)} />
            </>
          ) : (
          <>
          <View style={styles.modeRow}>
            <AppButton
              label="👤 اعضا"
              variant={mode === 'member' ? 'primary' : 'secondary'}
              onPress={() => {
                setMode('member');
                setUsername('');
                if (error) setError(null);
              }}
              style={{ flex: 1 }}
            />
            <AppButton
              label="🛡 مدیر / حسابدار"
              variant={mode === 'manager' ? 'primary' : 'secondary'}
              onPress={() => {
                setMode('manager');
                setUsername('');
                if (error) setError(null);
              }}
              style={{ flex: 1 }}
            />
          </View>

          {!mode ? (
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              اول مشخص کنید با کدام گزینه می‌خواهید وارد شوید.
            </ThemedText>
          ) : null}
          <TextField
            label="نام کاربری"
            value={username}
            onChangeText={(t) => {
              setUsername(t);
              if (error) setError(null);
            }}
            placeholder=""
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

          {!syncChecked ? (
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              ⏳ دریافت اطلاعات از سرور…
            </ThemedText>
          ) : null}

          <AppButton
            label="ورود"
            onPress={handleLogin}
            disabled={!syncChecked}
            style={{ marginTop: Spacing.one }}
          />

          <AppButton label="فراموشی رمز عبور؟" variant="ghost" onPress={() => router.push('/forgot-password')} />
          {bioRecord ? <AppButton label="👆 بازگشت به ورود با اثر انگشت" variant="ghost" onPress={() => setUsePassword(false)} /> : null}

          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            رمز اولیهٔ اعضا و مدیرها: ۱۲۳۴ — با اولین ورود، رمز جدید (۴ تا ۸ رقم) تعریف کنید.
          </ThemedText>
          </>
          )}
        </Card>
        <DesignerCredit />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  modeRow: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
  },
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
