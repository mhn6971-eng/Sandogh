/**
 * ابزارهای تاریخ شمسی (جلالی) — تبدیل، محاسبه، قالب‌بندی و تقویم.
 */

import { isValidJalaaliDate, jalaaliMonthLength, toGregorian, toJalaali } from 'jalaali-js';

import { toFaDigits } from './format';

export type ISODate = string; // 'YYYY-MM-DD'

export interface JalaliDate {
  jy: number;
  jm: number;
  jd: number;
}

export const JALALI_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const;

/** نام روزهای هفته شروع از شنبه (نمایش تقویم) */
export const WEEKDAYS_SAT_START = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'] as const;

/** نام روز هفته مطابق Date.getDay() (۰ = یکشنبه) */
export const WEEKDAYS = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** امروز به وقت محلی دستگاه */
export function todayISO(): ISODate {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function isoToJalali(iso: ISODate): JalaliDate {
  const [y, m, d] = iso.split('-').map(Number);
  return toJalaali(y, m, d);
}

export function jalaliToISO({ jy, jm, jd }: JalaliDate): ISODate {
  const g = toGregorian(jy, jm, jd);
  return `${g.gy}-${pad2(g.gm)}-${pad2(g.gd)}`;
}

/** طول ماه شمسی */
export function jalaliMonthDays(jy: number, jm: number): number {
  return jalaaliMonthLength(jy, jm);
}

/** افزودن n ماه شمسی با رعایت طول ماه */
export function addJalaliMonths({ jy, jm, jd }: JalaliDate, n: number): JalaliDate {
  const total = jy * 12 + (jm - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const nd = Math.min(jd, jalaaliMonthLength(ny, nm));
  return { jy: ny, jm: nm, jd: nd };
}

/** نمایش کوتاه: ۱۴۰۵/۰۹/۱۵ */
export function formatJalaliShort(iso: ISODate): string {
  const { jy, jm, jd } = isoToJalali(iso);
  return `${toFaDigits(jy)}/${toFaDigits(pad2(jm))}/${toFaDigits(pad2(jd))}`;
}

/** نمایش بلند: ۱۵ آذر ۱۴۰۵ */
export function formatJalaliLong(iso: ISODate): string {
  const { jy, jm, jd } = isoToJalali(iso);
  return `${toFaDigits(jd)} ${JALALI_MONTHS[jm - 1]} ${toFaDigits(jy)}`;
}

/** نام روز هفته */
export function weekdayName(iso: ISODate): string {
  const [y, m, d] = iso.split('-').map(Number);
  return WEEKDAYS[new Date(y, m - 1, d).getDay()];
}

/**
 * خواندن تاریخ شمسی واردشده (مثلاً ۱۴۰۵/۰۹/۱۵ یا 1405-09-15)؛
 * در صورت نامعتبر بودن null برمی‌گرداند.
 */
export function parseJalaliInput(text: string): ISODate | null {
  const cleaned = text
    .trim()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٫،]/g, '/');
  const match = cleaned.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/);
  if (!match) return null;
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);
  if (!isValidJalaaliDate(jy, jm, jd)) return null;
  return jalaliToISO({ jy, jm, jd });
}

/** جایگاه روز هفته در تقویم فارسی (۰ = شنبه … ۶ = جمعه) */
export function persianWeekdayIndex(iso: ISODate): number {
  const [y, m, d] = iso.split('-').map(Number);
  return (new Date(y, m - 1, d).getDay() + 1) % 7;
}
