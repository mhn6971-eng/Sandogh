/**
 * نشست کاربر — خروج خودکار پس از ۲ ساعت بی‌فعالیتی (خالص و قابل آزمون).
 */

/** مهلت بی‌فعالیتی: ۲ ساعت (بر حسب میلی‌ثانیه) */
export const IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000;

/** آیا نشست منقضی شده است؟ */
export function isSessionIdle(lastActivityMs: number, nowMs: number, limitMs: number = IDLE_TIMEOUT_MS): boolean {
  return nowMs - lastActivityMs >= limitMs;
}
