/**
 * هش رمز عبور + قواعد رمز (۴ تا ۸ رقم، فقط عدد).
 * هش محلی سبک است (برای ذخیرهٔ روی دستگاه کاربر) — رمز خام هرگز ذخیره نمی‌شود.
 */

import { FEATURES } from '@/shared/config/features';

const SALT = 'sandogh-shab-1405';

export function hashPassword(password: string): string {
  const s = SALT + password + SALT;
  let h1 = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h1 ^= s.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }
  let h2 = 0x2545f491;
  for (let i = s.length - 1; i >= 0; i -= 1) {
    h2 ^= s.charCodeAt(i);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** رمز جدید: فقط رقم. با ورود Supabase ۶ تا ۸ رقم، در حالت قدیمی ۴ تا ۸ رقم */
export function isValidPassword(password: string): boolean {
  return FEATURES.SUPABASE_AUTH ? /^\d{6,8}$/.test(password) : /^\d{4,8}$/.test(password);
}

export const PASSWORD_RULE = FEATURES.SUPABASE_AUTH
  ? 'رمز باید فقط عدد و ۶ تا ۸ رقم باشد.'
  : 'رمز باید فقط عدد و ۴ تا ۸ رقم باشد.';
