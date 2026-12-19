/**
 * اجرای خودکار یادآورها (فقط وب):
 * - روزهای ۱ و ۵ هر ماه: یادآور واریز ماهانه برای اعضای بدون واریزِ تأییدشده.
 * - یک روز قبل از سررسید هر قسط: یادآور پرداخت قسط.
 * هر یادآور = یک پیام داخل برنامه + اعلان گوشی (بالای صفحه).
 * در اولین ورود هر کاربر، اجازهٔ اعلان‌ها پرسیده می‌شود تا پیام‌ها حتی وقتی برنامه
 * در پس‌زمینه است برسند.
 */

import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/shared/domain/auth';
import {
  filterNewSeeds,
  loanInstallmentReminders,
  monthlyDepositReminders,
  overdueInstallmentAlerts,
  overdueMemberBody,
  overdueStaffBody,
  type ReminderSeed,
} from '@/shared/domain/reminders';
import { isMonthLocked } from '@/shared/domain/lock';
import { useApp } from '@/shared/domain/store';
import { confirmDialog } from '@/shared/utils/dialog';
import { isoToJalali, todayISO } from '@/shared/utils/jalali';

function askedKey(username: string): string {
  return `sandogh:notif-asked:v1:${username}`;
}

async function showPush(seed: ReminderSeed): Promise<void> {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.getRegistration();
    const title = 'یادآور صندوق شب‌زنده‌داران';
    const options: NotificationOptions = { body: seed.body, tag: seed.tag, dir: 'rtl', lang: 'fa' };
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    // بدون اعلان هم پیام داخل برنامه رسیده است
  }
}

export function ReminderRunner() {
  const { user } = useAuth();
  const { data, addUserMessage } = useApp();
  const lastRunRef = useRef(0);

  // درخواست اجازهٔ اعلان — فقط یک بار برای هر حساب
  useEffect(() => {
    if (!user || typeof window === 'undefined' || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'default') return;
    if (window.localStorage.getItem(askedKey(user.username)) === '1') return;
    const t = setTimeout(() => {
      window.localStorage.setItem(askedKey(user.username), '1');
      confirmDialog(
        'اجازهٔ اعلان‌ها',
        'برای این‌که یادآور واریز ماهانه و سررسید اقساط حتی وقتی برنامه بسته است به گوشی شما برسد، به برنامه اجازهٔ اعلان بدهید.',
        () => {
          void Notification.requestPermission();
        },
        { confirmLabel: 'اجازه بده' },
      );
    }, 2500);
    return () => clearTimeout(t);
  }, [user]);

  // اجرای یادآورها: هنگام باز شدن برنامه + هر یک ساعت
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const run = () => {
      const now = Date.now();
      if (now - lastRunRef.current < 5 * 60 * 1000) return; // حداکثر هر ۵ دقیقه یک بررسی
      lastRunRef.current = now;

      const t = todayISO();
      const j = isoToJalali(t);
      const locked = data.settings.lockedMonths ?? [];
      const seeds = [
        ...monthlyDepositReminders(data.members, data.payments, j.jy, j.jm, j.jd),
        ...loanInstallmentReminders(data.loans, data.installmentReceipts, t),
      ].filter((seed) => {
        // ماه‌های قفل‌شده یادآور واریز نمی‌گیرند (فرمت برچسب: rem:dep:{id}:{سال}-{ماه}-{روز})
        const m = /^rem:dep:[^:]+:(\d+)-(\d+)-/.exec(seed.tag);
        if (!m) return true;
        return !isMonthLocked(locked, Number(m[1]), Number(m[2]));
      });
      const fresh = filterNewSeeds(seeds, data.messages.map((m) => m.tag));

      // اقساط معوق: یک بار برای بدهکار (پیام + اعلان گوشی) و یک بار برای مدیر و حسابدار
      const seenTags = new Set(data.messages.map((m) => m.tag).filter(Boolean) as string[]);
      for (const a of overdueInstallmentAlerts(data.loans, data.installmentReceipts, t)) {
        const specs: { tag: string; to: 'member' | 'manager' | 'accountant'; body: string }[] = [
          { tag: `alert:overdue:member:${a.loanId}:${a.n}`, to: 'member', body: overdueMemberBody(a) },
          { tag: `alert:overdue:manager:${a.loanId}:${a.n}`, to: 'manager', body: overdueStaffBody(a) },
          { tag: `alert:overdue:accountant:${a.loanId}:${a.n}`, to: 'accountant', body: overdueStaffBody(a) },
        ];
        for (const sp of specs) {
          if (seenTags.has(sp.tag)) continue;
          seenTags.add(sp.tag);
          addUserMessage({
            fromUsername: 'system',
            fromRole: 'manager',
            fromMemberId: null,
            fromName: 'صندوق شب‌زنده‌داران',
            to: sp.to,
            toMemberId: sp.to === 'member' ? a.memberUsername : null,
            kind: 'other',
            body: sp.body,
            tag: sp.tag,
          });
          const mine =
            sp.to === 'member' ? user?.role === 'member' && user.memberId === a.memberUsername : user?.role === sp.to;
          if (mine) void showPush({ tag: sp.tag, toMemberId: '', body: sp.body });
        }
      }
      for (const seed of fresh) {
        addUserMessage({
          fromUsername: 'system',
          fromRole: 'manager',
          fromMemberId: null,
          fromName: 'صندوق شب‌زنده‌داران',
          to: 'member',
          toMemberId: seed.toMemberId,
          kind: 'other',
          body: seed.body,
          tag: seed.tag,
        });
        // اعلان گوشی فقط برای «صاحب همان حسابِ فعال» — نه دیگران
        if (user?.role === 'member' && user.memberId === seed.toMemberId) {
          void showPush(seed);
        }
      }
    };

    const timer = setInterval(run, 60 * 60 * 1000);
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') run();
    };
    document.addEventListener('visibilitychange', onVisible);
    const t = setTimeout(run, 4000);
    return () => {
      clearInterval(timer);
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [data, addUserMessage, user]);

  return null;
}
