/**
 * گزارش روزانهٔ «اقساط معوق و واریزها» به کانال بله — خودکار، فقط یک بار در روز، ساعت ۸ صبح به بعد.
 * فقط حسابدار (صاحب توکن بله) و فقط وقتی برنامه باز است. ارسال دستی در تنظیمات هم هست.
 *
 * یک‌بار در روز با «تاریخ آخرین ارسال» در تنظیمات (همگام‌شده بین دستگاه‌ها) کنترل می‌شود،
 * و قبل از شروع ارسال ثبت می‌شود تا تایمر بعدی یا دستگاه دیگر دوباره نفرستند.
 */

import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/shared/domain/auth';
import { buildDailyReportChunks, OVERDUE_SEND_DAYS, overdueSendWindow } from '@/shared/domain/daily-report';
import { useApp } from '@/shared/domain/store';
import { baleConfigured, sendBaleText } from '@/shared/utils/bale';
import { isoToJalali, todayISO } from '@/shared/utils/jalali';

/** کلید قدیمی (فقط برای جلوگیری از ارسال دوباره در روز ارتقای نسخه) */
const LEGACY_LAST_KEY = 'sandogh-shab:overdue-daily:last-sent:v1';
const SEND_HOUR = 8;
const CHECK_MS = 10 * 60 * 1000;

function legacySentToday(): boolean {
  try {
    const j = isoToJalali(todayISO());
    return localStorage.getItem(LEGACY_LAST_KEY) === `${j.jy}-${j.jm}-${j.jd}`;
  } catch {
    return false;
  }
}

export function DailyOverdueReportRunner() {
  const { user } = useAuth();
  const { data, updateSettings } = useApp();
  const latestRef = useRef(data);
  const updateRef = useRef(updateSettings);
  useEffect(() => {
    latestRef.current = data;
    updateRef.current = updateSettings;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || user?.role !== 'accountant' || user.standbyAt) return;
    // در همین نشست: اگر ارسالی در حال انجام یا ثبت‌شده برای امروز است، دوباره نمی‌فرستیم
    let claimedDay = '';
    let sending = false;
    const tick = async () => {
      if (sending) return;
      const now = new Date();
      if (now.getHours() < SEND_HOUR) return;
      const today = todayISO();
      // فقط در روزهای ۱ و ۱۱ و ۲۱ ماه شمسی، و یک بار در هر دورهٔ ده‌روزه
      if (!OVERDUE_SEND_DAYS.includes(isoToJalali(today).jd)) return;
      const windowKey = overdueSendWindow(today);
      if (claimedDay === windowKey) return;
      if (latestRef.current.settings.overdueReportSentDay === windowKey) return;
      if (legacySentToday()) return;
      const s = latestRef.current.settings;
      const target = { token: s.baleBotToken, channelId: s.baleOverdueChannel ?? '' };
      if (!baleConfigured(target)) return;

      // اول ثبت می‌کنیم، بعد می‌فرستیم: حتی اگر ارسال نصفه بماند، تکرار نمی‌شود (دکمهٔ دستی هست)
      sending = true;
      claimedDay = windowKey;
      updateRef.current({ overdueReportSentDay: windowKey });
      try {
        for (const chunk of buildDailyReportChunks(latestRef.current, today)) {
          const result = await sendBaleText(target, chunk);
          if (!result.ok && !result.uncertain) {
            console.warn('ارسال گزارش روزانه به بله ناموفق بود:', result.error);
          }
        }
      } finally {
        sending = false;
      }
    };
    const first = setTimeout(() => void tick(), 20_000);
    const timer = setInterval(() => void tick(), CHECK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [user?.role, user?.standbyAt]);

  return null;
}
