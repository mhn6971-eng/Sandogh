/**
 * «راهنمای اولین ورود» — اجباری و صفحه‌به‌صفحه:
 * تور دقیقاً به همان صفحهٔ واقعی برنامه می‌رود و می‌گوید هر گزینه چیست.
 * بدون «رد شدن» و بدون بستن؛ فقط «بعدی» تا پایان. برای هر حساب یک بار اجرا می‌شود
 * و از «تنظیمات» ← «راهنمای برنامه» دوباره قابل نمایش است.
 */

import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { toFaDigits } from '@/shared/utils/format';
import { MaxContentWidth, Spacing } from '@/theme/theme';

export const ONBOARDING_EVENT = 'sandogh:show-onboarding';

function seenKey(username: string): string {
  return `sandogh:onboarded:v2:${username}`;
}

/** باز کردن دوبارهٔ راهنما (از تنظیمات) */
export function showOnboarding(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ONBOARDING_EVENT));
}

interface TourStep {
  route: string;
  title: string;
  lines: string[];
}

const STAFF_STEPS: TourStep[] = [
  {
    route: '/payments',
    title: 'واریزها',
    lines: [
      'واریزهایی که اعضا ثبت کرده‌اند بالای صفحه می‌آیند؛ روی هر کدام بزنید و تأیید یا برگشت کنید.',
      'روی نام هر عضو بزنید تا واریزهایش را ببینید یا خودتان واریز ثبت کنید.',
    ],
  },
  {
    route: '/loans',
    title: 'وام‌ها',
    lines: ['«پرداخت قسط» وصول را ثبت می‌کند؛ «بیشتر» جزئیات، ویرایش و تسویه را نشان می‌دهد.', 'معوق‌ها بالای صفحه جدا آمده‌اند؛ جدا چاپ و به کانال معوقات فرستاده می‌شوند.'],
  },
  {
    route: '/fund-transactions',
    title: 'تراکنش‌ها',
    lines: ['واریز، سود اقساط، هزینه و قسط بانک صندوق، ماه به ماه.'],
  },
  {
    route: '/member-report',
    title: 'گزارش عضو',
    lines: ['عضو را انتخاب کنید؛ واریزی، سهم سود، وام و اقساطش در یک صفحه است و چاپ می‌شود.'],
  },
  {
    route: '/balance',
    title: 'موجودی',
    lines: ['نقد، طلب اقساط و دارایی صندوق، مطابق اکسل. روش محاسبه در «جزئیات محاسبه» است.'],
  },
  {
    route: '/settings',
    title: 'تنظیمات',
    lines: [
      'فایل اکسل را از همین‌جا وارد کنید؛ اول اختلاف‌ها را می‌بینید و بعد از تأیید شما اعمال می‌شود.',
      'اعضا، هزینه‌ها، پیام‌ها، درخواست‌های وام، پشتیبان و تغییر رمز هم این‌جاست.',
    ],
  },
];

const MEMBER_STEPS: TourStep[] = [
  {
    route: '/member-report',
    title: 'حساب من',
    lines: ['جمع واریزی، سهم سود، وام و اقساط شما در یک صفحه.'],
  },
  {
    route: '/payments',
    title: 'واریزها',
    lines: ['واریز خود را با «＋ ثبت واریز» ثبت کنید؛ بعد از تأیید حسابدار قطعی می‌شود.'],
  },
  {
    route: '/loans',
    title: 'وام و اقساط',
    lines: ['مانده، مبلغ هر قسط و جدول سررسید وام‌های شما.'],
  },
  {
    route: '/loan-requests',
    title: 'درخواست وام',
    lines: ['درخواست بدهید و نتیجه را همین‌جا ببینید.'],
  },
  {
    route: '/settings',
    title: 'تنظیمات',
    lines: ['پیام به حسابدار، پروفایل، تغییر رمز، اساسنامه و خروج.'],
  },
];

export function OnboardingTour() {
  const { user } = useAuth();
  const { data } = useApp();
  const [step, setStep] = useState<number | null>(null);
  const isMember = user?.role === 'member';
  const steps = isMember ? MEMBER_STEPS : STAFF_STEPS;
  const member = user?.memberId ? data.members.find((m) => m.id === user.memberId) ?? null : null;
  const profileDone = !isMember || Boolean(member?.profileCompletedAt);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const open = () => setStep(0);
    window.addEventListener(ONBOARDING_EVENT, open);
    return () => window.removeEventListener(ONBOARDING_EVENT, open);
  }, []);

  // اولین ورود هر حساب: راهنما اجباری و خودکار (بعد از تکمیل پروفایل عضو)
  useEffect(() => {
    if (!user || user.mustChangePassword || !profileDone || typeof window === 'undefined') return;
    if (window.localStorage.getItem(seenKey(user.username)) === '1') return;
    const t = setTimeout(() => setStep(0), 300);
    return () => clearTimeout(t);
  }, [user, profileDone]);

  // با هر قدم، به همان صفحهٔ واقعی برو
  useEffect(() => {
    if (step === null) return;
    const s = steps[Math.min(step, steps.length - 1)];
    if (!s) return;
    const t = setTimeout(() => {
      try {
        router.push(s.route as never);
      } catch {
        // نادیده گرفتن خطای ناوبری (مسیر همان صفحه)
      }
    }, 120);
    return () => clearTimeout(t);
  }, [step, steps]);

  const finish = () => {
    if (user && typeof window !== 'undefined') window.localStorage.setItem(seenKey(user.username), '1');
    setStep(null);
  };

  if (step === null) return null;
  const s = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Card style={{ gap: Spacing.two }}>
        <ThemedText type="subtitle">{s.title}</ThemedText>
        {s.lines.map((line, i) => (
          <ThemedText key={i} type="small">
            {`• ${line}`}
          </ThemedText>
        ))}
        <ThemedText type="small" themeColor="textSecondary">
          {`قدم ${toFaDigits(step + 1)} از ${toFaDigits(steps.length)}`}
        </ThemedText>
        <AppButton
          label={last ? 'شروع کنیم 🚀' : 'بعدی'}
          onPress={() => (last ? finish() : setStep(step + 1))}
        />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: Spacing.three,
    zIndex: 100,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
});
