/**
 * «راهنمای اولین ورود» — توضیح قدم‌به‌قدم برنامه با دکمهٔ «بعدی».
 * برای هر حساب یک بار نمایش داده می‌شود؛ از «تنظیمات» ← «راهنمای برنامه» دوباره قابل اجراست.
 */

import { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { toFaDigits } from '@/shared/utils/format';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export const ONBOARDING_EVENT = 'sandogh:show-onboarding';

function seenKey(username: string): string {
  return `sandogh:onboarded:v1:${username}`;
}

/** باز کردن دوبارهٔ راهنما (از تنظیمات) */
export function showOnboarding(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ONBOARDING_EVENT));
}

const STEPS: { title: string; text: string }[] = [
  {
    title: 'به برنامهٔ صندوق خوش آمدید 👋',
    text: 'این برنامه، صندوق قرض‌الحسنهٔ شب‌زنده‌داران را مدیریت می‌کند: اعضا، واریز ماهانه، وام‌ها، هزینه‌ها و موجودی صندوق.',
  },
  {
    title: '💰 واریز ماهانه',
    text: 'واریز هر ماهِ اعضا این‌جا ثبت می‌شود. فیش‌ها «در انتظار» می‌مانند تا حسابدار/مدیر تأیید کند؛ ماه‌های بدون واریز و کسری مشخص‌اند.',
  },
  {
    title: '🏦 وام‌ها',
    text: 'ثبت قرارداد وام، جدول اقساط و معوقه‌ها. «ماشین‌حساب وام» هم برای محاسبهٔ سود و قسط ماهانه در همان صفحه است.',
  },
  {
    title: '📚 آرشیو رسیدها',
    text: 'رسیدهای واریز و قسط بر اساس عضو و ماه (گذشته و حال) مرور، چاپ و ارسال می‌شوند.',
  },
  {
    title: '✉️ پیام‌ها',
    text: 'اعضا می‌توانند برای مدیر/حسابدار پیام (انتقاد/پیشنهاد/درخواست) بفرستند و بالعکس؛ پیام جدید بالای صفحه نشان داده می‌شود.',
  },
  {
    title: '☁ همگام‌سازی و پشتیبان',
    text: 'از «تنظیمات» داده‌ها را بین دستگاه‌ها (گوشی/لپ‌تاپ) همگام کنید و فایل پشتیبان بگیرید. هر وقت خواستید، این راهنما را دوباره از «تنظیمات» باز کنید.',
  },
];

export function OnboardingTour() {
  const { user } = useAuth();
  const theme = useTheme();
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const open = () => setStep(0);
    window.addEventListener(ONBOARDING_EVENT, open);
    return () => window.removeEventListener(ONBOARDING_EVENT, open);
  }, []);

  // اولین ورود هر حساب: راهنما خودکار نمایش داده می‌شود
  useEffect(() => {
    if (!user || user.mustChangePassword || typeof window === 'undefined') return;
    if (window.localStorage.getItem(seenKey(user.username)) === '1') return;
    const t = setTimeout(() => setStep(0), 300);
    return () => clearTimeout(t);
  }, [user]);

  const finish = () => {
    if (user && typeof window !== 'undefined') window.localStorage.setItem(seenKey(user.username), '1');
    setStep(null);
  };

  if (step === null) return null;
  const s = STEPS[Math.min(step, STEPS.length - 1)];
  const last = step >= STEPS.length - 1;

  return (
    <Modal visible animationType="slide" onRequestClose={finish}>
      <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Card style={{ gap: Spacing.three }}>
            <ThemedText type="subtitle">{s.title}</ThemedText>
            <ThemedText>{s.text}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {`قدم ${toFaDigits(step + 1)} از ${toFaDigits(STEPS.length)}`}
            </ThemedText>
            <View style={styles.row}>
              <AppButton
                label={last ? 'شروع کنیم 🚀' : 'بعدی'}
                onPress={() => (last ? finish() : setStep(step + 1))}
                style={{ flex: 1 }}
              />
              {!last ? <AppButton label="رد شدن" variant="ghost" onPress={finish} /> : null}
            </View>
          </Card>
        </ScrollView>
      </SafeAreaView>
    </Modal>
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
  row: { flexDirection: 'row-reverse', gap: Spacing.two },
});
