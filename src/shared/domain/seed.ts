/**
 * داده‌های اولیهٔ صندوق شب زنده‌داران (طبق مشخصات اعلامی).
 *
 * مهم:
 * - مبلغ پایهٔ ۹۱۵,۰۰۰,۰۰۰ ریالی هر سهم «ماندهٔ پایه تا پایان آبان» است و
 *   واریز ماهانهٔ خیالی برای ماه‌های قبل از آذر ساخته نمی‌شود.
 * - واریزهای آذر ۱۴۰۵ «اعلامی» هستند؛ تاریخ، شماره پیگیری و عکس فیش ندارند.
 * - فیلدهای اطلاعاتی (نام کاربری، نام پدر، شماره تماس، کد ملی، تاریخ عضویت)
 *   بدون مدرک پر نمی‌شوند و خالی می‌مانند تا از اکسل وارد شوند.
 */

import type { AppData, Member, Payment } from './types';

export const FUND_NAME = 'صندوق شب زنده‌داران';

export const SETTINGS: AppData['settings'] = {
  fundName: FUND_NAME,
  monthlyRatePerShare: 40_000_000, // از آذر ۱۴۰۵
  basePerShareUntilAban1405: 915_000_000, // تا پایان آبان ۱۴۰۵، بدون سود
  totalContractualProfit: 9_438_000_000, // سود کل قراردادهای وام
};

const MEMBER_DEFS: [code: string, fullName: string, shares: number][] = [
  ['N001', 'رضا اکبری', 1],
  ['N002', 'ابراهیم براتی', 1],
  ['N003', 'اسماعیل براتی', 1],
  ['N004', 'عباس براتی', 1],
  ['N005', 'محسن براتی', 1],
  ['N006', 'مرتضی براتی', 2],
  ['N007', 'بهزاد بیگی', 1],
  ['N008', 'بهنام بیگی', 1],
  ['N009', 'جواد بیگی', 2],
  ['N010', 'داود بیگی', 1],
  ['N011', 'مسعود بیگی', 1],
  ['N012', 'سید کریم حسینیان', 1],
  ['N013', 'حمیدرضا سلیمانی', 2],
  ['N014', 'محمد صافی', 2],
  ['N015', 'مهدی صافی', 1],
  ['N016', 'مهدی محمد زاده', 1],
  ['N017', 'محسن نقی پور', 1],
  ['N018', 'اسماعیل نوروزی', 1],
];

export function seedMembers(): Member[] {
  return MEMBER_DEFS.map(([code, fullName, shares]) => ({
    id: code,
    code,
    username: '',
    fullName,
    fatherName: '',
    shares,
    phone: '',
    nationalId: '',
    joinedAt: null,
    baseUntilAban: shares * SETTINGS.basePerShareUntilAban1405,
  }));
}

/**
 * واریزی‌های اعلامی آذر ۱۴۰۵: همهٔ اعضا به‌جز بهنام بیگی (N008).
 * مبلغ هر واریز = تعداد سهم × ۴۰,۰۰۰,۰۰۰ ریال؛ جمع = ۸۴۰,۰۰۰,۰۰۰ ریال.
 */
export function seedPayments(): Payment[] {
  const payments: Payment[] = [];
  for (const [code, , shares] of MEMBER_DEFS) {
    if (code === 'N008') continue;
    payments.push({
      id: `pay-${code}-1405-09`,
      memberId: code,
      year: 1405,
      month: 9,
      amount: shares * SETTINGS.monthlyRatePerShare,
      depositDate: null,
      method: null,
      trackingNumber: null,
      receiptImage: null,
      // واریزی‌های اولیه قبلاً در حساب‌ها لحاظ شده‌اند → تأییدشده
      review: 'confirmed',
      reviewedAt: null,
    });
  }
  return payments;
}

export function seedData(): AppData {
  return {
    version: 1,
    settings: { ...SETTINGS },
    members: seedMembers(),
    payments: seedPayments(),
  };
}
