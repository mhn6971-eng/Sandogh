/**
 * لینک پرداخت «کارت به کارت» — آزمایشی.
 *
 * قرار است عضو با باز کردن لینک ببیند: نام و کد عضو · ماه · مبلغ دقیق ·
 * شماره کارت/شماره حساب (با دکمهٔ کپی)؛ بعد خودش پرداخت کند و مثل الان
 * رسید را در برنامه آپلود کند.
 *
 * محدودیت آزمایشی (دستور حسابدار): فعلاً فقط برای یک عضو فعال است —
 * با رسیدن بازخورد، برای همهٔ اعضا باز می‌شود.
 */

/** نام کاربری عضوی که لینک آزمایشی برای او فعال است (محسن نقی‌پور) */
export const PAY_LINK_TEST_USERNAME = 'N017';

/** آیا لینک پرداخت برای این عضو فعال است؟ */
export function isPayLinkEnabled(username: string): boolean {
  return username === PAY_LINK_TEST_USERNAME;
}

/** پارامترهای صفحهٔ /pay از روی عضو و ماه انتخابی */
export function payLinkParams(username: string, year: number, month: number): Record<string, string> {
  return { u: username, y: String(year), m: String(month) };
}
