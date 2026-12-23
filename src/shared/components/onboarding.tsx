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
    route: '/home',
    title: '👥 صفحهٔ «اعضا»',
    lines: [
      'فهرست همهٔ اعضا با تعداد سهم و وضعیت هر کدام.',
      'با «افزودن عضو»، عضو جدید ثبت می‌شود؛ با انتخاب هر عضو، اطلاعاتش (شماره تماس، کد ملی، نام پدر) دیده و ویرایش می‌شود.',
      '«گزارش عضو» همان‌جا پیش‌روی هر عضو است.',
    ],
  },
  {
    route: '/payments',
    title: '💰 صفحهٔ «واریز ماهانه»',
    lines: [
      'واریز هر ماهِ اعضا این‌جا ثبت می‌شود؛ برای هر ماه فقط یک ردیف دیده می‌شود.',
      'وضعیت‌ها: «در انتظار/در حال بررسی» یعنی فیش رسیده و منتظر تأیید شماست؛ «تأیید شد» یعنی قطعی شد.',
      'کسری فقط برای ماهی است که ردیف واریز دارد و مبلغش کمتر از مقرر است؛ ماهِ بدون ردیف «ثبت نشده» است و بدهی نمی‌سازد.',
      '«اعلامی» یعنی هنوز با صورت‌حساب بانک تطبیق نشده؛ بعد از دیدن آن در بانک، «تطبیق با بانک» را بزنید.',
    ],
  },
  {
    route: '/loans',
    title: '🏦 صفحهٔ «وام‌ها»',
    lines: [
      'ثبت قرارداد وام با درصد سود و تعداد اقساط؛ جدول سررسید هر وام خودکار ساخته می‌شود.',
      'برای پرداخت قسط، شمارهٔ واقعی قسط را خودتان انتخاب می‌کنید؛ پرداخت جزئی هم ثبت می‌شود و مانده‌اش باقی می‌ماند.',
      'معوق، ماندهٔ هر قسطی است که سررسیدش گذشته؛ هر قسط جدا با تاریخ و مبلغ نشان داده می‌شود.',
      'وام آینده فقط یادآوری است و تا وضعیتش «پرداخت شده» نشود، در موجودی و طلب نمی‌آید.',
      '«ماشین‌حساب وام» برای محاسبهٔ سود و قسط بدون ثبت وام است.',
    ],
  },
  {
    route: '/messages',
    title: '✉️ صفحهٔ «پیام‌ها»',
    lines: [
      'اعضا برای مدیر/حسابدار پیام (انتقاد/پیشنهاد/درخواست) می‌فرستند و بالعکس.',
      'پیام خوانده‌نشده نشان «●» دارد؛ با «دیدم» خوانده می‌شود.',
    ],
  },
  {
    route: '/profile',
    title: '👤 صفحهٔ «پروفایل»',
    lines: ['اطلاعات حساب شما این‌جاست؛ تغییر رمز و خروج از حساب هم از همین صفحه است.'],
  },
  {
    route: '/settings',
    title: '⚙️ صفحهٔ «تنظیمات»',
    lines: [
      '«همگام‌سازی» داده‌ها را بین گوشی و لپ‌تاپ یکی می‌کند؛ «پشتیبان» فایل نسخهٔ پشتیبان می‌سازد.',
      '«درون‌ریزی اکسل» اول اختلاف‌های فایل را نشان می‌دهد، پشتیبان می‌گیرد و فقط بعد از تأیید شما چیزی را عوض می‌کند.',
      '«تقویم نرخ ماهانه» نرخ تازه را از ماه انتخابی به بعد اعمال می‌کند؛ ماه‌های قبل عوض نمی‌شوند.',
      '«راهنمای برنامه» همین تور را هر وقت خواستید دوباره نشان می‌دهد.',
    ],
  },
  {
    route: '/balance',
    title: '🧮 فرض‌های محاسبات',
    lines: [
      'نقد = ماندهٔ بانک در تاریخ مبنا + واریزی‌ها و وصول‌های تأییدشدهٔ بعد از آن − هزینه‌ها و وام‌های پرداخت‌شدهٔ بعد از آن. گردش خود روز مبنا داخل ماندهٔ بانک فرض می‌شود.',
      'دارایی = نقد + طلب اقساط. سود هر سهم = (دارایی − کل واریزی اعضا) ÷ تعداد سهم‌ها؛ سود عضو = همان × سهم او.',
      'مبلغ‌ها ریال و بدون اعشارند. باقیماندهٔ تقسیم اقساط روی قسط آخر می‌آید.',
      'سررسید قسط، همان روزِ ماه بعد است؛ اگر آن ماه آن روز را نداشته باشد، روز آخر ماه. قسط از فردای سررسید معوق است.',
      'وصول بدون شمارهٔ پیگیری از طلب کم می‌شود، ولی تا ثبت شماره به نقد اضافه نمی‌شود.',
    ],
  },
];

const MEMBER_STEPS: TourStep[] = [
  {
    route: '/payments',
    title: '💰 صفحهٔ «واریز ماهانه»',
    lines: [
      'سوابق واریز ماهانهٔ شما این‌جاست؛ برای هر ماه فقط یک ردیف با وضعیت آن دیده می‌شود.',
      '«در حال بررسی» یعنی واریز شما ثبت شده و منتظر تأیید حسابدار است؛ «تأیید شد» یعنی قطعی شد.',
    ],
  },
  {
    route: '/loans',
    title: '🏦 صفحهٔ «وام‌ها»',
    lines: ['وام‌ها و اقساط شما این‌جاست؛ جدول سررسید هر وام را می‌توانید ببینید.'],
  },
  {
    route: '/member-report',
    title: '👤 صفحهٔ «گزارش عضو»',
    lines: [
      'گزارش کامل شما: کل واریزی‌های ثبت‌شده، سود محاسباتی سهم‌ها، جمع این دو و وضعیت هر ماه.',
      'سود محاسباتی = سود هر سهم صندوق × تعداد سهم شما؛ با تغییر دارایی صندوق عوض می‌شود.',
    ],
  },
  {
    route: '/loan-requests',
    title: '📝 صفحهٔ «درخواست وام»',
    lines: ['درخواست وام بدهید و وضعیت بررسی آن را دنبال کنید.'],
  },
  {
    route: '/messages',
    title: '✉️ صفحهٔ «پیام‌ها»',
    lines: ['برای مدیر/حسابدار پیام (انتقاد/پیشنهاد/درخواست) بفرستید و جواب‌ها را ببینید.'],
  },
  {
    route: '/profile',
    title: '👤 صفحهٔ «پروفایل»',
    lines: ['اطلاعات حساب شما این‌جاست؛ تغییر رمز و خروج از حساب از همین صفحه است.'],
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
