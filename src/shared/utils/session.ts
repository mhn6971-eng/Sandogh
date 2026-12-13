/**
 * نشست کاربر — قواعد خالص و قابل آزمون.
 * - نشست «مرا به خاطر بسپار» خاموش: ۲ ساعت از لحظهٔ ورود → خروج کامل از حساب (صفحهٔ ورود).
 * - نشست «مرا به خاطر بسپار» روشن: هیچ خروج خودکاری ندارد؛ فقط با دکمهٔ «خروج از حساب».
 * - نشست خاموش: ۵ دقیقه بعد از خروج از برنامه (پس‌زمینه) → قفل با رمز عبور.
 */

/** مهلت نشست بدون «مرا به خاطر بسپار»: ۲ ساعت از ورود (بر حسب میلی‌ثانیه) */
export const SESSION_MAX_MS = 2 * 60 * 60 * 1000;

/** مهلت پس‌زمینه: ۵ دقیقه بعد از خروج از برنامه (بر حسب میلی‌ثانیه) */
export const BG_LOCK_MS = 5 * 60 * 1000;

/** آیا نشست (بدون «مرا به خاطر بسپار») از زمان ورود منقضی شده است؟ */
export function isSessionExpired(loggedInAtMs: number, nowMs: number, limitMs: number = SESSION_MAX_MS): boolean {
  return nowMs - loggedInAtMs >= limitMs;
}

/** آیا برنامه بعد از خروج (پس‌زمینه) باید قفل شود؟ */
export function isBackgroundLocked(hiddenAtMs: number, nowMs: number, limitMs: number = BG_LOCK_MS): boolean {
  return nowMs - hiddenAtMs >= limitMs;
}
