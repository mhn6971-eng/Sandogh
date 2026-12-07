/**
 * مسئولان بررسی واریزهای «در انتظار بررسی».
 * قاعده: هشدارِ بررسی واریز فقط برای «یک مدیر + یک حسابدار» می‌رود، نه همه.
 * انتخاب: اگر در «تنظیمات» مسئول تعیین شده باشد همان؛ وگرنه «نفر اول» هر نقش
 * بر اساس ترتیب الفبایی نام کاربری (قاعدهٔ ثابت و قابل پیش‌بینی).
 * با تأیید هر واریز توسط هر یک از مدیر/حسابدارها، آن واریز از فهرست همه خارج می‌شود
 * (وضعیتِ بررسی مشترک است)، پس کار تکراری هم پیش نمی‌آید.
 */

import type { AppAccount, AppData, UserRole } from './types';

export interface ReviewTargets {
  manager: string;
  accountant: string;
}

/** نخستین حسابِ یک نقش بر اساس نام کاربری (الفبا) */
export function firstAccountOfRole(accounts: AppAccount[], role: UserRole): string {
  const sorted = accounts
    .filter((a) => a.role === role)
    .map((a) => a.username)
    .sort((a, b) => a.localeCompare(b));
  return sorted[0] ?? '';
}

/** مسئولان نهایی بررسی واریزها: انتخابِ تنظیمات، وگرنه نفر اول هر نقش */
export function resolveReviewTargets(data: AppData): ReviewTargets {
  const configured = data.settings.paymentReviewers ?? { manager: '', accountant: '' };
  return {
    manager: configured.manager || firstAccountOfRole(data.accounts, 'manager'),
    accountant: configured.accountant || firstAccountOfRole(data.accounts, 'accountant'),
  };
}

/** آیا این کاربر مسئول بررسی واریزهاست؟ (فقط این افراد هشدار را می‌بینند) */
export function isPaymentReviewer(username: string, data: AppData): boolean {
  const t = resolveReviewTargets(data);
  return username === t.manager || username === t.accountant;
}
