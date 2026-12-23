/**
 * تنظیمات پیش‌فرض صندوق (قواعد عمومی) و داده‌های خالی برای نصب تازه.
 *
 * مهم: هیچ داده‌ای از اعضا (نام، سهم، واریزی، وام) یا مانده‌های واقعی صندوق
 * در کد برنامه نیست؛ همهٔ این‌ها از سرور (Supabase) دریافت می‌شود.
 * نمونهٔ آزمون در tests/fixtures/demo-seed.ts است.
 */

import type { AppAccount, AppData, Loan, Member, Payment } from './types';

export const FUND_NAME = 'صندوق شب زنده‌داران';

export const SETTINGS: AppData['settings'] = {
  fundName: FUND_NAME,
  monthlyRatePerShare: 40_000_000, // از آذر ۱۴۰۵
  monthlyRateChanges: [], // تقویم نرخ — فقط ماه‌هایی که نرخ عوض می‌شود
  bankBaseDate: null, // تاریخ مبنای ماندهٔ بانک؛ تا وارد نشود، مانده دستی است
  bankReconciled: false,
  basePerShareUntilAban1405: 915_000_000, // تا پایان آبان ۱۴۰۵، بدون سود
  totalContractualProfit: 0, // سود کل قراردادهای وام (شیت ۰۵)
  announcedAccountBalance: 0, // ماندهٔ اعلامی حساب‌ها (شیت ۰۵ — مبنای ثابت)
  plannedExpenseNextMonth: 0, // هزینهٔ برنامه‌ایِ ثبت‌نشده (خانهٔ زرد شیت ۰۵)
  defaultLoanProfitRate: 20, // درصد پیش‌فرض سود وام (کمکی — قابل تنظیم در «تنظیمات»)
  defaultLoanProfitRateOther: 20, // پیش‌فرض درصد سود وام «افراد خارج از صندوق» — هر وام جدا قابل انتخاب است
  profitMonths: 12, // سود ماهانهٔ هر سهم = سود قراردادی هر سهم ÷ ۱۲
  latePenaltyRialPerMonth: 0, // جریمهٔ دیرکرد اقساط: ریال به‌ازای هر ماه تأخیر هر قسط (پیش‌فرض صفر)
  // وامی که خود صندوق گرفته (بدهی صندوق): ماهانه ۱۵ میلیون تومان = ۱۵۰٬۰۰۰٬۰۰۰ ریال تا ۳۶ ماه — شروع اقساط: دی ۱۴۰۵
  fundLoanMonthlyInstallment: 150000000,
  fundLoanMonths: 36,
  fundLoanStartYear: 1405,
  fundLoanStartMonth: 10,
  fundLoanPaidMonths: 0,
  fundLoanInstallments: [],
  onLoanPrincipal: 0, // ۵۰۰ میلیون تومان — پاس‌ترو (جز موجودی صندوق نیست)
  onLoanMonths: 10,
  onLoanRatePercent: 20,
  onLoanInstallments: [],
  baleBotToken: '', // توکن ربات بله — در «تنظیمات» توسط حسابدار وارد می‌شود
  baleChannelId: '', // کانال گزارشات بله (فیش‌ها و PDFها)
  baleBackupChannel: '', // کانال مخصوص بک‌آپ برنامه در بله
  baleOverdueChannel: '', // کانال اقساط معوق و واریزها
  overdueReportSentDay: '', // آخرین روزی که گزارش اقساط معوق ارسال شده
  textSize: 'normal' as const, // اندازهٔ متن — در «تنظیمات» قابل تغییر (نرمال/درشت)
  cloudUrl: 'https://eetqijxiskgyagqtsmcp.supabase.co', // پروژهٔ Supabase صندوق
  cloudSyncToken: '', // بدون توکن ثابت — همگام‌سازی با ورود کاربر
  paymentReviewers: { manager: '', accountant: '' }, // خالی = خودکار: اولین مدیر/حسابدار (بر اساس نام کاربری)
  lockedMonths: [], // ماه‌های قفل‌شده مثل '1405-09'
  driveClientId: '', // شناسهٔ کلاینت گوگل برای پشتیبان خودکار درایو
  driveFolderId: '', // پوشهٔ گوگل‌درایو فایل‌های پشتیبان
  autoDriveBackup: false, // پشتیبان خودکار درایو (هر ۵ دقیقه)
};

/** بدون داده‌های نمونه: اعضا و واریزی‌ها فقط از سرور می‌آیند */
export function seedMembers(): Member[] {
  return [];
}

export function seedPayments(): Payment[] {
  return [];
}

export function seedLoans(): Loan[] {
  return [];
}

/** حساب‌های محلی با رمز پیش‌فرض وجود ندارد؛ ورود فقط با حساب Supabase است */
export function seedAccounts(_members: Member[]): AppAccount[] {
  return [];
}

export function seedData(): AppData {
  return {
    version: 1,
    settings: { ...SETTINGS },
    members: [],
    payments: [],
    loans: [],
    expenses: [],
    installmentReceipts: [],
    loanChecks: [],
    notifications: [],
    accounts: [],
    messages: [],
    loanRequests: [],
    balanceReviews: [],
  };
}
