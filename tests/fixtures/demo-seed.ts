/**
 * داده‌های نمونهٔ آزمون — فقط برای تست‌ها (در باندل برنامه نیست).
 * نام‌ها ساختگی‌اند؛ نام واقعی اعضا هرگز در مخزن عمومی نوشته نشود.
 */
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

import type { AppAccount, AppData, Loan, Member, Payment } from '../../src/shared/domain/types';

export const FUND_NAME = 'صندوق شب زنده‌داران';

export const SETTINGS: AppData['settings'] = {
  fundName: FUND_NAME,
  monthlyRatePerShare: 40_000_000, // از آذر ۱۴۰۵
  basePerShareUntilAban1405: 915_000_000, // تا پایان آبان ۱۴۰۵، بدون سود
  totalContractualProfit: 9_438_000_000, // سود کل قراردادهای وام (شیت ۰۵)
  announcedAccountBalance: 6_770_439_000, // ماندهٔ اعلامی حساب‌ها (شیت ۰۵ — مبنای ثابت)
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
  onLoanPrincipal: 5_000_000_000, // ۵۰۰ میلیون تومان — پاس‌ترو (جز موجودی صندوق نیست)
  onLoanMonths: 10,
  onLoanRatePercent: 20,
  onLoanInstallments: [], // اقساط باقی‌ماندهٔ وامِ داده‌شده — خالی = مبلغ ثابت ماهانه // پیش‌فرض ۲۰ درصد
  baleBotToken: '', // توکن ربات بله — در «تنظیمات» توسط حسابدار وارد می‌شود
  baleChannelId: '', // کانال گزارشات بله (فیش‌ها و PDFها)
  baleBackupChannel: '', // کانال مخصوص بک‌آپ برنامه در بله
  baleOverdueChannel: '',
  overdueReportSentDay: '',
  textSize: 'normal' as const, // اندازهٔ متن — در «تنظیمات» قابل تغییر (نرمال/درشت)
  cloudUrl: 'https://eetqijxiskgyagqtsmcp.supabase.co', // پروژهٔ Supabase صندوق
  cloudSyncToken: '', // بدون توکن ثابت — همگام‌سازی با ورود کاربر
  paymentReviewers: { manager: '', accountant: '' }, // خالی = خودکار: اولین مدیر/حسابدار (بر اساس نام کاربری)
  lockedMonths: [], // ماه‌های قفل‌شده مثل '1405-09'
  driveClientId: '', // شناسهٔ کلاینت گوگل برای پشتیبان خودکار درایو
  driveFolderId: '', // پوشهٔ گوگل‌درایو فایل‌های پشتیبان
  autoDriveBackup: false, // پشتیبان خودکار درایو (هر ۵ دقیقه)
};

const MEMBER_DEFS: [code: string, fullName: string, shares: number][] = [
  ['N001', 'عضو نمونه ۰۱', 1],
  ['N002', 'عضو نمونه ۰۲', 1],
  ['N003', 'عضو نمونه ۰۳', 1],
  ['N004', 'عضو نمونه ۰۴', 1],
  ['N005', 'عضو نمونه ۰۵', 1],
  ['N006', 'عضو نمونه ۰۶', 2],
  ['N007', 'عضو نمونه ۰۷', 1],
  ['N008', 'عضو نمونه ۰۸', 1],
  ['N009', 'عضو نمونه ۰۹', 2],
  ['N010', 'عضو نمونه ۱۰', 1],
  ['N011', 'عضو نمونه ۱۱', 1],
  ['N012', 'عضو نمونه ۱۲', 1],
  ['N013', 'عضو نمونه ۱۳', 2],
  ['N014', 'عضو نمونه ۱۴', 2],
  ['N015', 'عضو نمونه ۱۵', 1],
  ['N016', 'عضو نمونه ۱۶', 1],
  ['N017', 'عضو نمونه ۱۷', 1],
  ['N018', 'عضو نمونه ۱۸', 1],
];

export function seedMembers(): Member[] {
  return MEMBER_DEFS.map(([code, fullName, shares]) => ({
    id: code,
    code,
    username: code, // نام کاربری = کد عضو (مثل N001) — طبق توافق
    fullName,
    fatherName: '',
    shares,
    phone: '',
    nationalId: '',
    joinedAt: null,
    baseUntilAban: shares * SETTINGS.basePerShareUntilAban1405,
    status: 'active',
    closedAt: null,
    profileCompletedAt: null,
  }));
}

/**
 * واریزی‌های اعلامی آذر ۱۴۰۵: همهٔ اعضا به‌جز عضو نمونه ۰۸ (N008).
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
      notes: '',
      // واریزی‌های اولیه قبلاً در حساب‌ها لحاظ شده‌اند → تأییدشده
      review: 'confirmed',
      reviewedAt: null,
    });
  }
  return payments;
}

/**
 * قراردادهای وام — دقیقاً طبق شیت «۰۳-ثبت وام» اکسل (۱۸ قرارداد).
 * تاریخ واریز وام از شمسی به ISO داخلی تبدیل شده؛ مقادیر بدون تغییر.
 * اقساط پرداخت‌شده = «اقساط پرداخت‌شدهٔ اعلامی» همان شیت.
 */
const LOAN_DEFS: [
  id: string,
  borrowerName: string,
  memberUsername: string | null,
  borrowerType: 'member' | 'other',
  principal: number,
  profit: number,
  installments: number,
  disbursedAt: string,
  paidInstallments: number,
][] = [
  ['وام-01', 'عضو نمونه ۱۴', 'N014', 'member', 3_000_000_000, 600_000_000, 10, '2026-02-14', 9],
  ['وام-02', 'عضو نمونه ۱۴', 'N014', 'member', 1_200_000_000, 240_000_000, 10, '2026-02-14', 9],
  ['وام-03', 'عضو نمونه ۰۴', 'N004', 'member', 500_000_000, 100_000_000, 10, '2026-02-24', 8],
  ['وام-04', 'وام‌گیرنده نمونه ۰۱', null, 'other', 3_000_000_000, 750_000_000, 10, '2026-05-10', 6],
  ['وام-05', 'عضو نمونه ۰۶', 'N006', 'member', 3_000_000_000, 600_000_000, 10, '2026-05-15', 6],
  ['وام-06', 'وام‌گیرنده نمونه ۰۲', null, 'other', 1_200_000_000, 240_000_000, 8, '2026-06-08', 5],
  ['وام-07', 'عضو نمونه ۱۰', 'N010', 'member', 2_000_000_000, 400_000_000, 10, '2026-06-10', 5],
  ['وام-08', 'عضو نمونه ۰۷', 'N007', 'member', 2_500_000_000, 500_000_000, 10, '2026-07-06', 4],
  ['وام-09', 'عضو نمونه ۱۴', 'N014', 'member', 3_000_000_000, 600_000_000, 10, '2026-08-23', 3],
  ['وام-10', 'عضو نمونه ۱۴', 'N014', 'member', 4_000_000_000, 1_000_000_000, 10, '2026-08-23', 3],
  ['وام-11', 'وام‌گیرنده نمونه ۰۳', null, 'other', 2_000_000_000, 400_000_000, 10, '2026-09-01', 3],
  ['وام-12', 'عضو نمونه ۰۳', 'N003', 'member', 2_000_000_000, 400_000_000, 10, '2026-09-01', 3],
  ['وام-13', 'وام‌گیرنده نمونه ۰۴', null, 'other', 500_000_000, 100_000_000, 10, '2026-09-16', 2],
  ['وام-14', 'عضو نمونه ۰۵', 'N005', 'member', 1_770_000_000, 354_000_000, 10, '2026-10-22', 2],
  ['وام-15', 'عضو نمونه ۰۲', 'N002', 'member', 1_770_000_000, 354_000_000, 10, '2026-10-22', 2],
  ['وام-16', 'عضو نمونه ۰۹', 'N009', 'member', 5_000_000_000, 1_000_000_000, 10, '2026-10-22', 1],
  ['وام-17', 'عضو نمونه ۱۸', 'N018', 'member', 4_000_000_000, 800_000_000, 10, '2026-10-22', 1],
  ['وام-18', 'عضو نمونه ۰۸', 'N008', 'member', 5_000_000_000, 1_000_000_000, 10, '2026-11-16', 0],
];

export function seedLoans(): Loan[] {
  return LOAN_DEFS.map(([id, borrowerName, memberUsername, borrowerType, principal, profit, installments, disbursedAt, paidInstallments]) => ({
    id,
    borrowerName,
    memberUsername,
    borrowerType,
    principal,
    profit,
    installments,
    disbursedAt,
    paidInstallments,
    notes: '',
  }));
}

/**
 * حساب‌های کاربری:
 * - حسابدار: (رمز در متن نیست)
 * - مدیرها: (رمز در متن نیست)
 * - اعضا: (رمز در متن نیست)
 */
/** هش‌های آمادهٔ رمزهای اولیه — عمدی است که متن رمز در باندل برنامه نباشد (امنیت) */
const HASH_ADMIN_5597 = 'c2e948ff6f47000b';
const HASH_INITIAL_1234 = '183c47dda831d3a9';

export function seedAccounts(members: Member[]): AppAccount[] {
  const accounts: AppAccount[] = [
    {
      username: 'Admin',
      role: 'accountant',
      passwordHash: HASH_ADMIN_5597,
      mustChangePassword: false,
      email: '',
      memberId: null,
    },
  ];
  for (const name of ['modir1', 'modir2']) {
    accounts.push({
      username: name,
      role: 'manager',
      passwordHash: HASH_INITIAL_1234,
      mustChangePassword: true,
      email: '',
      memberId: null,
    });
  }
  for (const m of members) {
    accounts.push({
      username: m.code,
      role: 'member',
      passwordHash: HASH_INITIAL_1234,
      mustChangePassword: true,
      email: '',
      memberId: m.id,
    });
  }
  return accounts;
}

export function seedData(): AppData {
  const members = seedMembers();
  return {
    version: 1,
    settings: { ...SETTINGS },
    members,
    payments: seedPayments(),
    loans: seedLoans(),
    expenses: [], // شیت «۰۸-ثبت هزینه‌ها» فعلاً خالی است
    installmentReceipts: [], // وصول فیش‌دار اقساط فعلاً ثبت نشده (شیت ۰۴: «ثبت نشده»)
    loanChecks: [], // چک‌های اقساط وام (شماره صیادی/تاریخ/بنام/مبلغ/عکس سند)
    notifications: [], // پیام‌های «فیش جدید» — با ارسال فیش توسط اعضا ساخته می‌شود
    accounts: seedAccounts(members),
    messages: [], // پیام‌های انتقاد/پیشنهاد کاربران به مدیر/حسابدار
    loanRequests: [], // درخواست‌های وام اعضا
    balanceReviews: [], // تأییدیه‌های بازبینی مانده
  };
}
