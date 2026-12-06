/**
 * مدل‌های دادهٔ «صندوق شب زنده‌داران».
 *
 * نکتهٔ مهم: مفاهیم مالی جدا نگه داشته می‌شوند:
 * - واریزی عضو (Payment) ⇐ پرداخت‌های ماهانه
 * - سود قراردادی سهم ⇐ جدا از واریزی، فقط در گزارش عضو
 * - پول نقد صندوق و طلب از وام‌گیرندگان ⇐ در این مرحله اصلاً محاسبه نمی‌شوند
 */

import type { ISODate } from '@/shared/utils/jalali';

export type { ISODate };

export interface Member {
  id: string; // کد عضو، مثال N001
  code: string;
  fullName: string;
  shares: number; // تعداد سهم (۱ یا ۲ یا …)
  note: string;
}

export type PaymentMethod = 'card' | 'sheba' | 'hesab';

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
  trackingNumber: string | null; // شماره پیگیری — فقط با سند
  receiptImage: string | null; // عکس فیش — در صورت وجود
}

export interface FundSettings {
  fundName: string;
  monthlyRatePerShare: number; // نرخ ماهانهٔ هر سهم از آذر ۱۴۰۵
  basePerShareUntilAban1405: number; // ماندهٔ پایهٔ هر سهم تا پایان آبان ۱۴۰۵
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
