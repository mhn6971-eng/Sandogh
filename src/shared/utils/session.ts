/**
 * نشست کاربر — قفل خودکار (خالص و قابل آزمون).
 * - ۲ ساعت بی‌فعالیتی داخل برنامه → قفل (ورود مجدد با اثر انگشت/رمز).
 * - ۵ دقیقه بعد از خروج از برنامه (پس‌زمینه) → قفل (ورود مجدد با اثر انگشت/رمز).
 */

/** مهلت بی‌فعالیتی: ۲ ساعت (بر حسب میلی‌ثانیه) */
export const IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000;

/** مهلت پس‌زمینه: ۵ دقیقه بعد از خروج از برنامه (بر حسب میلی‌ثانیه) */
export const BG_LOCK_MS = 5 * 60 * 1000;

/** آیا نشست به‌دلیل بی‌فعالیتی منقضی شده است؟ */
export function isSessionIdle(lastActivityMs: number, nowMs: number, limitMs: number = IDLE_TIMEOUT_MS): boolean {
  return nowMs - lastActivityMs >= limitMs;
}

/** آیا برنامه بعد از خروج (پس‌زمینه) باید قفل شود؟ */
export function isBackgroundLocked(hiddenAtMs: number, nowMs: number, limitMs: number = BG_LOCK_MS): boolean {
  return nowMs - hiddenAtMs >= limitMs;
}
