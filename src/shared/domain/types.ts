/**
 * مدل‌های دادهٔ «صندوق شب زنده‌داران».
 *
 * نکتهٔ مهم: مفاهیم مالی جدا نگه داشته می‌شوند:
 * - واریزی عضو (Payment) ⇐ پرداخت‌های ماهانه
 * - ماندهٔ پایه تا پایان آبان ⇐ جدا از واریزی‌های ماهانه
 * - سود قراردادی سهم ⇐ جدا از واریزی، فقط در گزارش عضو
 * - پول نقد صندوق و طلب از وام‌گیرندگان ⇐ در این مرحله اصلاً محاسبه نمی‌شوند
 */

import type { ISODate } from '@/shared/utils/jalali';

export type { ISODate };

export interface Member {
  id: string; // شناسهٔ داخلی (کد قبلی، مثال N001)
  code: string;
  username: string; // نام کاربری (برای ورود آیندهٔ عضو)
  fullName: string; // نام و نام خانوادگی
  fatherName: string; // نام پدر
  shares: number; // تعداد سهم
  phone: string; // شماره تماس
  nationalId: string; // کد ملی
  joinedAt: ISODate | null; // تاریخ عضویت (شمسی)
  /** ماندهٔ پایه تا پایان آبان ۱۴۰۵ (ریال) — جدا از واریزی‌های ماهانه؛ برای تطبیق دقیق با اکسل */
  baseUntilAban: number;
}

export type PaymentMethod = 'card' | 'sheba' | 'hesab';

/**
 * وضعیت تأیید واریز توسط حسابدار/مدیر.
 * فقط «confirmed» روی موجودی صندوق می‌نشیند؛ «pending» یعنی «در حال بررسی».
 */
export type PaymentReview = 'pending' | 'confirmed' | 'rejected';

export const PAYMENT_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: 'card', label: 'کارت' },
  { key: 'sheba', label: 'شبا' },
  { key: 'hesab', label: 'حساب' },
];

export interface Payment {
  id: string;
  memberId: string;
  year: number; // سال مربوط (شمسی)
  month: number; // ماه مربوط (شمسی، ۱ تا ۱۲)
  amount: number; // مبلغ ریالی
  depositDate: ISODate | null; // تاریخ واقعی واریز — فقط با سند
  method: PaymentMethod | null; // روش واریز — فقط با سند
  trackingNumber: string | null; // شمارهٔ پیگیری — فقط با سند
  receiptImage: string | null; // عکس فیش — در صورت وجود
  /** وضعیت تأیید حسابدار — فقط «confirmed» در موجودی صندوق لحاظ می‌شود */
  review: PaymentReview;
  /** تاریخ تأیید/برگشت — وقتی هنوز بررسی نشده باشد null */
  reviewedAt: ISODate | null;
}

export interface FundSettings {
  fundName: string;
  monthlyRatePerShare: number; // نرخ ماهانهٔ هر سهم از آذر ۱۴۰۵
  basePerShareUntilAban1405: number; // پایهٔ هر سهم تا پایان آبان ۱۴۰۵ (پیش‌فرض محاسبهٔ ماندهٔ پایه)
  totalContractualProfit: number; // سود کل قراردادهای وام (سرانهٔ سهم‌ها)
}

export interface AppData {
  version: 1;
  settings: FundSettings;
  members: Member[];
  payments: Payment[];
}

/** آیا این رکورد «اعلامی» است (بدون فیش/سند)؟ */
export function isAnnounced(payment: Payment): boolean {
  return !payment.receiptImage && !payment.trackingNumber && !payment.depositDate;
}
