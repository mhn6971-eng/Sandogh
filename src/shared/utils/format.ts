/**
 * قالب‌بندی اعداد ریالی — ارقام فارسی با جداکنندهٔ کاما.
 */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** تبدیل ارقام لاتین به فارسی */
export function toFaDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

/** تبدیل ارقام فارسی/عربی به لاتین */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

/** عدد با جداکنندهٔ کاما و ارقام فارسی؛ مثال: ۹۱۵,۰۰۰,۰۰۰ */
export function formatNumber(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '−' : '';
  const abs = Math.abs(rounded).toString();
  const grouped = abs.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sign + toFaDigits(grouped);
}

/** مبلغ ریالی همراه با واحد */
export function formatRial(value: number): string {
  return `${formatNumber(value)} ریال`;
}

/** خواندن مبلغ واردشده توسط کاربر؛ در صورت نامعتبر بودن null */
export function parseAmount(value: string): number | null {
  const cleaned = normalizeDigits(value).replace(/[,,\s]/g, '');
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** خواندن عدد صحیح مثبت (تعداد سهم) */
export function parsePositiveInt(value: string): number | null {
  const cleaned = normalizeDigits(value).replace(/[,,\s]/g, '');
  if (!cleaned || !/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isInteger(n) && n > 0 ? n : null;
}
