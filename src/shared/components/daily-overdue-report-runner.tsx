/**
 * گزارش روزانهٔ «اقساط معوق و واریزها» به کانال بله — خودکار، یک بار در روز، ساعت ۸ صبح به بعد.
 * فقط حسابدار (صاحب توکن بله) و فقط وقتی برنامه باز است. ارسال دستی در تنظیمات هم هست.
 */

import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/shared/domain/auth';
import { buildDailyReportChunks } from '@/shared/domain/daily-report';
import { useApp } from '@/shared/domain/store';
import { baleConfigured, sendBaleText } from '@/shared/utils/bale';
import { isoToJalali, todayISO } from '@/shared/utils/jalali';

const LAST_KEY = 'sandogh-shab:overdue-daily:last-sent:v1';
const SEND_HOUR = 8;
const CHECK_MS = 10 * 60 * 1000;

export function DailyOverdueReportRunner() {
  const { user } = useAuth();
  const { data } = useApp();
  const latestRef = useRef(data);
  useEffect(() => {
    latestRef.current = data;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || user?.role !== 'accountant') return;
    const tick = async () => {
      const now = new Date();
      if (now.getHours() < SEND_HOUR) return;
      const today = todayISO();
      const j = isoToJalali(today);
      const dayKey = `${j.jy}-${j.jm}-${j.jd}`;
      try {
        if (localStorage.getItem(LAST_KEY) === dayKey) return;
      } catch {
        return;
      }
      const s = latestRef.current.settings;
      const target = { token: s.baleBotToken, channelId: s.baleOverdueChannel ?? '' };
      if (!baleConfigured(target)) return;
      let finished = true;
      for (const chunk of buildDailyReportChunks(latestRef.current, today)) {
        const result = await sendBaleText(target, chunk);
        // «نامشخص» یعنی احتمالاً رسیده؛ دوباره نمی‌فرستیم تا تکراری نشود
        if (!(result.ok || result.uncertain)) {
          finished = false;
          break;
        }
      }
      if (finished) {
        try {
          localStorage.setItem(LAST_KEY, dayKey);
        } catch {
          // نادیده
        }
      }
    };
    const first = setTimeout(() => void tick(), 20_000);
    const timer = setInterval(() => void tick(), CHECK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [user?.role]);

  return null;
}
