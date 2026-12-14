/**
 * «فراموشی رمز عبور» — بازیابی واقعی با ایمیل (سه گام):
 * ۱) نام کاربری + ایمیل ثبت‌شده → کد ۶ رقمی به ایمیل فرستاده می‌شود.
 * ۲) وارد کردن کد (اعتبار ۱۵ دقیقه) + امکان «ارسال دوباره» یا ارسال با برنامهٔ ایمیل.
 * ۳) تعریف رمز جدید (فقط عدد، ۴ تا ۸ رقم).
 */

import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, TextField } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import {
  clearRecoveryCode,
  makeRecoveryCode,
  saveRecoveryCode,
  sendRecoveryEmail,
  verifyRecoveryCode,
} from '@/shared/domain/recovery';
import { useApp } from '@/shared/domain/store';
import { alertDialog } from '@/shared/utils/dialog';
import { normalizeDigits, toFaDigits } from '@/shared/utils/format';
import { hashPassword, isValidPassword, PASSWORD_RULE } from '@/shared/utils/password';
import { FEATURES } from '@/shared/config/features';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

type Step = 'identify' | 'code' | 'password';

export default function ForgotPasswordScreen() {
  const { user } = useAuth();
  const { data, setAccountPassword } = useApp();
  const theme = useTheme();

  const [step, setStep] = useState<Step>('identify');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [mailtoUrl, setMailtoUrl] = useState<string | null>(null);

  if (user) return <Redirect href={user.mustChangePassword ? '/change-password' : '/home'} />;

  const fundName = data.settings.fundName || 'صندوق قرض‌الحسنه شب‌زنده‌داران';

  const handleIdentify = async () => {
    const u = username.trim();
    const e = email.trim().toLowerCase();
    const account = data.accounts.find((a) => a.username.toLowerCase() === u.toLowerCase());
    if (!account) {
      alertDialog('یافت نشد', 'نام کاربری درست نیست.');
      return;
    }
    if (!account.email || account.email.toLowerCase() !== e) {
      alertDialog(
        'ایمیل مطابقت ندارد',
        'ایمیلی که وارد کردید با ایمیل ثبت‌شدهٔ این حساب یکی نیست. ایمیل خود را در «پروفایل» ثبت کنید یا از حسابدار بخواهید در «تنظیمات ← حساب‌های ورود» ایمیل شما را وارد کند.',
      );
      return;
    }
    setBusy(true);
    const recoveryCode = makeRecoveryCode();
    saveRecoveryCode(account.username, recoveryCode, account.email);
    const result = await sendRecoveryEmail(account.email, fundName, account.username, recoveryCode);
    setBusy(false);
    setMailtoUrl(result.ok ? null : result.mailto);
    if (!result.ok) {
      setHint('ارسال خودکار ایمیل ممکن نشد؛ از دکمهٔ «ارسال با برنامهٔ ایمیل» استفاده کنید یا دوباره تلاش کنید.');
    } else if (result.channel === 'activation') {
      setHint(
        'برای اولین بار، سرویس ایمیل یک «ایمیل فعال‌سازی» به آدرس شما فرستاد. لینک داخل آن را تأیید کنید، سپس دوباره «ارسال کد» را بزنید تا کد بازیابی بیاید.',
      );
    } else {
      setHint(`کد بازیابی به ایمیل شما فرستاده شد (تا ۱۵ دقیقه معتبر است). صندوق ورودی و هرزنامه را بررسی کنید.`);
    }
    setStep('code');
  };

  const handleResend = async () => {
    setBusy(true);
    const recoveryCode = makeRecoveryCode();
    saveRecoveryCode(username.trim(), recoveryCode, email.trim());
    const result = await sendRecoveryEmail(email.trim(), fundName, username.trim(), recoveryCode);
    setBusy(false);
    setMailtoUrl(result.ok ? null : result.mailto);
    setHint(result.ok ? 'کد جدید فرستاده شد.' : 'ارسال خودکار ممکن نشد؛ از «ارسال با برنامهٔ ایمیل» استفاده کنید.');
  };

  const handleVerifyCode = () => {
    const c = normalizeDigits(code).replace(/\D/g, '');
    if (!verifyRecoveryCode(username.trim(), c)) {
      alertDialog('کد نادرست است', 'کد واردشده درست نیست یا منقضی شده است. «ارسال دوبارهٔ کد» را بزنید.');
      return;
    }
    setHint(null);
    setStep('password');
  };

  const handleSetPassword = () => {
    if (FEATURES.SUPABASE_AUTH) {
      alertDialog('بازیابی رمز', 'بازیابی رمز فعلاً از طریق حسابدار یا مدیر انجام می‌شود.');
      router.replace('/');
      return;
    }
    const p = normalizeDigits(password).replace(/\D/g, '');
    if (!isValidPassword(p)) {
      alertDialog('رمز نامعتبر', PASSWORD_RULE);
      return;
    }
    setAccountPassword(username.trim(), hashPassword(p), false);
    clearRecoveryCode(username.trim());
    void alertDialog('انجام شد', 'رمز عبور جدید ثبت شد. اکنون می‌توانید وارد شوید.');
    router.replace('/');
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
            فراموشی رمز عبور
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            {step === 'identify'
              ? 'گام ۱ از ۳ — نام کاربری و ایمیل ثبت‌شده در پروفایل خود را وارد کنید تا کد بازیابی به ایمیلتان فرستاده شود.'
              : step === 'code'
                ? `گام ۲ از ۳ — کد ۶ رقمی فرستاده‌شده به ${email.trim()} را وارد کنید.`
                : `گام ۳ از ۳ — رمز جدید ${toFaDigits(username.trim())} را تعریف کنید.`}
          </ThemedText>

          {step === 'identify' ? (
            <>
              <TextField label="نام کاربری" value={username} onChangeText={setUsername} placeholder="N001 یا Admin یا modir1" autoCapitalize="none" autoCorrect={false} />
              <TextField label="ایمیل ثبت‌شده" value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" />
              <AppButton label={busy ? 'در حال ارسال…' : 'ارسال کد بازیابی'} onPress={() => void handleIdentify()} />
              <AppButton label="بازگشت" variant="ghost" onPress={() => router.replace('/')} />
            </>
          ) : step === 'code' ? (
            <>
              <TextField label="کد بازیابی" value={code} onChangeText={setCode} placeholder="۶ رقم" keyboardType="number-pad" />
              <AppButton label="تأیید کد" onPress={handleVerifyCode} />
              <AppButton label={busy ? 'در حال ارسال…' : 'ارسال دوبارهٔ کد'} variant="secondary" onPress={() => void handleResend()} />
              {mailtoUrl ? (
                <AppButton
                  label="ارسال با برنامهٔ ایمیل"
                  variant="secondary"
                  onPress={() => {
                    if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.href = mailtoUrl;
                    else void Linking.openURL(mailtoUrl);
                  }}
                />
              ) : null}
              <AppButton label="شروع دوباره" variant="ghost" onPress={() => { setStep('identify'); setHint(null); }} />
            </>
          ) : (
            <>
              <TextField label="رمز جدید (فقط عدد، ۴ تا ۸ رقم)" value={password} onChangeText={setPassword} keyboardType="number-pad" secureTextEntry />
              <AppButton label="ثبت رمز جدید" onPress={handleSetPassword} />
            </>
          )}

          {hint ? (
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              {hint}
            </ThemedText>
          ) : null}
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
