/**
 * قالب‌بندی اعداد، مبالغ و ارقام فارسی.
 */

import type { Currency } from '@/domain/types';

export const CURRENCY_LABELS: Record<Currency, string> = {
  EUR: '€',
  TOMAN: 'تومان',
  AFN: 'افغانی',
};

export const CURRENCY_NAMES: Record<Currency, string> = {
  EUR: 'یورو',
  TOMAN: 'تومان',
  AFN: 'افغانی',
};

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

/** عدد صحیح با جداکنندهٔ هزارگان و ارقام فارسی؛ مثال: ۱٬۲۵۰ */
export function formatNumber(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '−' : '';
  const abs = Math.abs(rounded).toString();
  const grouped = abs.replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return sign + toFaDigits(grouped);
}

/** مبلغ همراه با نماد واحد پول */
export function formatMoney(value: number, currency: Currency): string {
  return `${formatNumber(value)} ${CURRENCY_LABELS[currency]}`;
}

/** خواندن مبلغ واردشده توسط کاربر؛ در صورت نامعتبر بودن null برمی‌گرداند. */
export function parseAmount(value: string): number | null {
  const cleaned = normalizeDigits(value).replace(/[٬,\s]/g, '');
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** خواندن عدد صحیح مثبت (تعداد اقساط و …) */
export function parseCount(value: string): number | null {
  const cleaned = normalizeDigits(value).replace(/[٬,\s]/g, '');
  if (!cleaned || !/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isInteger(n) && n > 0 ? n : null;
}
