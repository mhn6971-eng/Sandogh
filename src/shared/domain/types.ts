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
  /** اطلاعات بانکی عضو (شیت ۰۱، ستون‌های G تا I) — محرمانه؛ در گزارش‌ها و چاپ نمایش داده نمی‌شود */
  accountNumber?: string;
  cardNumber?: string;
  sheba?: string;
  joinedAt: ISODate | null; // تاریخ عضویت (شمسی)
  /** ماندهٔ پایه تا پایان آبان ۱۴۰۵ (ریال) — جدا از واریزی‌های ماهانه؛ برای تطبیق دقیق با اکسل */
  baseUntilAban: number;
  /** وضعیت عضویت: فعال | اتمام عضویت و تسویه */
  status: 'active' | 'closed';
  /** تاریخ اتمام عضویت/تسویه (شمسی) — بعد از ماه تسویه، مقرر ماهانه‌ای برای عضو نیست */
  closedAt: ISODate | null;
  /** تاریخ تکمیل پروفایل توسط عضو (شماره تماس/کد ملی/نام پدر) — null = هنوز تکمیل نشده */
  profileCompletedAt: ISODate | null;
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
  /** توضیحات عضو هنگام ارسال فیش/واریز (برای حسابدار) */
  notes: string;
  /** وضعیت تأیید حسابدار — فقط «confirmed» در موجودی صندوق لحاظ می‌شود */
  review: PaymentReview;
  /** تاریخ تأیید/برگشت — وقتی هنوز بررسی نشده باشد null */
  reviewedAt: ISODate | null;
  /** با صورت‌حساب بانک تطبیق شده؟ جدا از تأیید حسابدار و داشتن فیش؛ نبودن/false = «اعلامی» */
  bankMatched?: boolean;
  /** آخرین زمان ارسال موفق به سرور (همگام‌سازی) — null یعنی «در صف ارسال» (هنوز روی سرور نرفته) */
  syncedAt?: string | null;
  source?: SourceRef;
}

/** ردیف مبدأ در فایل اکسل — برای حسابرسی درون‌ریزی (نام شیت + شمارهٔ ردیف) */
export interface SourceRef {
  sheet: string;
  row: number;
}

/**
 * قرارداد وام (شیت «۰۳-ثبت وام» اکسل).
 * اصل و سود جدا؛ قسط = (اصل + سود) ÷ تعداد اقساط.
 * سررسید قسط اول = یک ماه شمسی پس از تاریخ واریز وام.
 */
/** نوع واریز اقساط وام — هنگام تعریف وام جدید انتخاب می‌شود */
export type LoanInstallmentPayType = 'paper-check' | 'e-check' | 'booklet';

export const LOAN_INSTALLMENT_PAY_LABELS: Record<LoanInstallmentPayType, string> = {
  'paper-check': 'چک کاغذی',
  'e-check': 'چک الکترونیکی',
  booklet: 'دفترچه اقساط',
};

export interface Loan {
  id: string; // شماره وام، مثل «وام-01»
  borrowerName: string; // نام وام‌گیرنده
  /** نام کاربری عضو (مثل N014) وقتی وام‌گیرنده «عضو صندوق» است؛ برای غیرعضوها null */
  memberUsername: string | null;
  borrowerType: 'member' | 'other'; // عضو صندوق | خارج از اعضا
  principal: number; // اصل وام (ریال)
  profit: number; // سود قرارداد (ریال)
  installments: number; // تعداد اقساط
  disbursedAt: string | null; // تاریخ واریز وام (شمسی YYYY/MM/DD — فقط با سند)
  /** اقساط پرداخت‌شدهٔ اعلامی (طبق شمار) — وصول واقعی فقط با فیش تاریخ‌دار جدا ثبت می‌شود */
  paidInstallments: number;
  /** نوع واریز اقساط (چک کاغذی / چک الکترونیکی / دفترچه اقساط) — هنگام تعریف وام انتخاب می‌شود */
  installmentPayType?: LoanInstallmentPayType;
  notes: string;
  /** وضعیت وام — «تسویه‌شده/فسخ‌شده» از لیست فعال حذف نمی‌شوند؛ در «سابقهٔ وام‌ها» می‌مانند */
  status?: 'active' | 'settled' | 'cancelled';
  /** تاریخ تسویه/فسخ (شمسی) */
  closedAt?: ISODate | null;
  /**
   * وضعیت پرداخت واقعی اصل وام: «planned» = فقط یادآوری (پولی خارج نشده) · «paid» = واقعاً پرداخت شده.
   * از روی تاریخ حدس زده نمی‌شود؛ رکوردهای قدیمیِ بدون این فیلد را isLoanPlanned تعیین می‌کند.
   */
  disbursement?: 'planned' | 'paid';
  source?: SourceRef;
}

/** هزینهٔ جدیدِ خارج از ماندهٔ اعلامی حساب (شیت «۰۸-ثبت هزینه‌ها») */
export interface Expense {
  id: string;
  date: ISODate | null;
  title: string;
  amount: number;
  category: string;
  trackingNumber: string | null;
  notes: string;
  /** عکس فیش هزینه — در صورت وجود (شیت ۰۸، ستون «فیش») */
  receiptImage: string | null;
  source?: SourceRef;
}

/**
 * رسید وصول قسط با فیش تاریخ‌دار (شیت ۰۴، ردیف‌های ثبت رسید).
 * «وصول واقعی» فقط با فیش تاریخ‌دار؛ بدون فیش مبلغی حدس زده نمی‌شود.
 * این مبلغ با «اقساط پرداخت‌شدهٔ اعلامی» قاطی نمی‌شود.
 */
export interface InstallmentReceipt {
  id: string;
  loanId: string;
  /** شمارهٔ واقعی قسط؛ null = رکورد قدیمیِ بدون شماره (به ترتیب روی اولین قسط‌های مانده می‌نشیند) */
  installmentNo?: number | null;
  source?: SourceRef;
  date: ISODate | null;
  amount: number;
  trackingNumber: string | null;
  notes: string;
  /** عکس فیش واریز (data URI) — اختیاری، مانند فیش واریز ماهانه */
  receiptImage?: string | null;
}

/** چک ثبت‌شده برای اقساط وام — با شماره صیادی، تاریخ، بنام و عکس سند (در ارشیو اقساط) */
export interface LoanCheck {
  id: string;
  loanId: string;
  /** شماره صیادی چک */
  sadadNumber: string;
  /** تاریخ چک (شمسی) */
  issueDate: ISODate | null;
  /** چک بنام چه کسی ثبت شده */
  payee: string;
  /** مبلغ چک (ریال) */
  amount: number;
  /** عکس/اسکن سند چک */
  image: string | null;
  notes: string;
}

/** روش محاسبهٔ مبلغ تسویهٔ زودهنگام وام */

/** یک ماده از متن اساسنامه — توسط حسابدار ویرایش و در settings ذخیره/همگام می‌شود */
export interface StatuteArticle {
  n: number;
  title: string;
  body: string[];
  /** ماده‌های مهم (مثلاً خروج عضو) با رنگ قرمز نمایش داده می‌شوند */
  highlight?: boolean;
}

/** تغییر نرخ مقرر هر سهم — از همین ماه به بعد اعمال می‌شود و گذشته را عوض نمی‌کند */
export interface MonthlyRateChange {
  year: number;
  month: number;
  rate: number;
}

export interface FundSettings {
  fundName: string;
  /** اندازهٔ متن برنامه: نرمال | درشت (برای چشم‌های ضعیف) */
  textSize: 'normal' | 'large';
  /** روش تسویهٔ زودهنگام وام‌ها — در «تنظیمات» قابل تغییر */
  monthlyRatePerShare: number; // نرخ آغازین هر سهم از آذر ۱۴۰۵ (تغییرهای بعدی در monthlyRateChanges)
  /** تقویم نرخ (شیت «۱۰-تنظیمات»): هر تغییر از ماه خودش تا تغییر بعدی معتبر است */
  monthlyRateChanges?: MonthlyRateChange[];
  /**
   * تاریخ مبنای ماندهٔ بانک (شیت ۰۹، خانهٔ E3). با وجود این تاریخ، announcedAccountBalance ثابت می‌ماند
   * و فقط ورودی/خروجی‌های بعد از آن محاسبه می‌شود. null = روش قدیمی (مانده دستی به‌روز می‌شود).
   */
  bankBaseDate?: ISODate | null;
  /** ماندهٔ مبنا با صورت‌حساب بانک تطبیق شده است؟ */
  bankReconciled?: boolean;
  basePerShareUntilAban1405: number; // پایهٔ هر سهم تا پایان آبان ۱۴۰۵ (پیش‌فرض محاسبهٔ ماندهٔ پایه)
  totalContractualProfit: number; // سود کل قراردادهای وام (سرانهٔ سهم‌ها)
  /** ماندهٔ اعلامی حساب‌ها (شیت ۰۵) — مبنای ثابت؛ واریزی/اقساط/وام ماه دوباره به آن اضافه نمی‌شود */
  announcedAccountBalance: number;
  /** هزینهٔ برنامه‌ایِ ثبت‌نشده (خانهٔ زرد شیت ۰۵) — از «پول احتمالیِ آخر ماه بعد» کم می‌شود */
  plannedExpenseNextMonth: number;
  /** درصد پیش‌فرض سود وام (کمکی برای محاسبهٔ سود هنگام ثبت وام جدید) */
  defaultLoanProfitRate: number;
  /** درصد پیش‌فرض سود وام برای «افراد خارج از صندوق» (پیش‌فرض ثبت وام؛ هر وام جدا قابل انتخاب است) */
  defaultLoanProfitRateOther: number;
  /** تعداد ماه‌های تقسیم سود قراردادی (پیش‌فرض ۱۲) — سود ماهانهٔ هر سهم = سود قراردادی ÷ این عدد */
  profitMonths: number;
  /** جریمهٔ دیرکرد اقساط: درصد از قسط معوق به‌ازای هر ماه تأخیر (پیش‌فرض ۰ = بدون جریمه) */
  /** جریمهٔ دیرکرد اقساط: ریال به‌ازای هر ماه تأخیر هر قسطِ معوق (پیش‌فرض ۰ = بدون جریمه) */
  latePenaltyRialPerMonth: number;
  /** قسط ماهانهٔ وامی که خود صندوق گرفته (ریال) — 0 = ندارد */
  fundLoanMonthlyInstallment: number;
  /** تعداد اقساط وام صندوق (مثلاً ۳۶ ماه) */
  fundLoanMonths: number;
  /** ماه شروع اقساط وام صندوق (شمسی) */
  fundLoanStartYear: number;
  fundLoanStartMonth: number;
  /** اقساط پرداخت‌شدهٔ وام صندوق تا امروز */
  fundLoanPaidMonths: number;
  /** فهرست اقساط واقعی بانک (ماه‌به‌ماه از ماه شروع — مبالغ کمی کم‌وزیاد)؛ خالی = مدل مبلغ ثابت */
  fundLoanInstallments: { amount: number; paid: boolean }[];
  /** مبلغ وامِ داده‌شده از محل وام صندوق به یک نفر (ریال) — پاس‌ترو: جز موجودی صندوق نیست */
  onLoanPrincipal: number;
  /** تعداد ماه‌های وامِ داده‌شده */
  onLoanMonths: number;
  /** درصد سود وامِ داده‌شده (مثلاً ۲۰) */
  onLoanRatePercent: number;
  /** فهرست اقساط واقعی «وامِ داده‌شده» (اقساط باقی‌مانده) — ماه‌به‌ماه از ماه شروع؛ مقدم بر مبلغ ثابت */
  onLoanInstallments: { amount: number; paid: boolean }[];
  /** توکن ربات بله (فقط حسابدار) — برای ارسال خروجی‌ها به کانال صندوق */
  baleBotToken: string;
  /** شناسهٔ کانال بله (مثلاً @channel یا عدد) */
  /** کانال گزارشات بله — فیش‌ها و خروجی‌های PDF */
  baleChannelId: string;
  /** کانال مخصوص بک‌آپ برنامه در بله */
  baleBackupChannel: string;
  /** کانال «اقساط معوق و واریزها» — گزارش روزانهٔ خودکار (ساعت ۸ صبح) و ارسال دستی */
  baleOverdueChannel: string;
  /** تاریخ (ISO) آخرین ارسال گزارش روزانهٔ اقساط به کانال — برای جلوگیری از ارسال تکراری روی همهٔ دستگاه‌ها */
  overdueReportSentDay: string;
  /** آدرس پروژهٔ Supabase برای همگام‌سازی ابری */
  cloudUrl: string;
  /** توکن همگام‌سازی ابری (سری — از تابع sync صادر می‌شود) */
  cloudSyncToken: string;
  /** مسئولان بررسی واریزهای در انتظار — فقط همین دو نفر هشدار «بررسی» را می‌بینند (خالی = خودکار: اولین مدیر/حسابدار) */
  paymentReviewers: { manager: string; accountant: string };
  /** شناسهٔ کلاینت گوگل (OAuth) برای پشتیبان خودکار گوگل‌درایو */
  driveClientId: string;
  /** شناسهٔ پوشهٔ گوگل‌درایو برای فایل‌های پشتیبان */
  driveFolderId: string;
  /** پشتیبان خودکار گوگل‌درایو (هر ۵ دقیقه) */
  autoDriveBackup: boolean;
  /** ماه‌های قفل‌شده (مثل '1405-09') — ثبت/ویرایش واریز و یادآور آن ماه بسته است */
  lockedMonths: string[];
  /** متن اساسنامه (ویرایش‌شده توسط حسابدار) — نبودن/خالی بودن = متن پیش‌فرض برنامه */
  statuteArticles?: StatuteArticle[];
}

/** پیام داخلی (مثلاً «فیش جدید» از طرف عضو) — نشان «پیغام جدید» برای حسابدار */
export interface AppNotification {
  id: string;
  kind: 'receipt';
  paymentId: string;
  memberId: string;
  memberName: string;
  amount: number;
  year: number;
  month: number;
  notes: string;
  receiptImage: string | null;
  createdAt: string;
  read: boolean;
}

/** نقش کاربر: حسابدار (همه‌چیز) · مدیر (گزارش‌ها + تأیید واریز) · عضو (فقط اطلاعات خودش) */
export type UserRole = 'accountant' | 'manager' | 'member';

/** پیام کاربران به مدیر/حسابدار — انتقاد، پیشنهاد یا پیام عمومی */
export interface UserMessage {
  id: string;
  fromUsername: string;
  fromRole: UserRole;
  fromMemberId: string | null;
  fromName: string;
  to: 'manager' | 'accountant' | 'member';
  /** وقتی to='member': کد عضو گیرنده؛ null = پیام همگانی برای همهٔ اعضا */
  toMemberId: string | null;
  kind: 'complaint' | 'suggestion' | 'other';
  body: string;
  createdAt: string;
  /** چه کسانی پیام را دیده‌اند (نام کاربری) — برای پیام همگانی، هر کاربر جدا «دیدم» می‌زند */
  readBy: string[];
  /** برچسب یکتای یادآور خودکار (برای جلوگیری از ارسال تکراری) */
  tag?: string | null;
  /** پاسخ مدیر/حسابدار */
  reply: string | null;
}

export type LoanRequestStatus = 'pending' | 'approved' | 'rejected';

/** درخواست وام توسط عضو — تأیید/رد با دلیل توسط مدیر یا حسابدار */
export interface LoanRequest {
  id: string;
  memberId: string;
  memberName: string;
  amount: number;
  installments: number;
  purpose: string;
  createdAt: string;
  status: LoanRequestStatus;
  /** دلیل رد (برای عضو) */
  reason: string | null;
}

/** حساب کاربری ورود — رمز به‌صورت هش ذخیره می‌شود */
export interface AppAccount {
  username: string;
  role: UserRole;
  passwordHash: string;
  /** اولین ورود: تا تغییر رمز، ورود به بقیهٔ برنامه ممکن نیست */
  mustChangePassword: boolean;
  /** ایمیل برای بازیابی رمز */
  email: string;
  /** برای عضو: کد عضو (مثل N001) */
  memberId: string | null;
}

/** تأییدیهٔ بازبینی ماندهٔ صندوق (چه کسی، چه زمانی، کدام ماه) */
export interface BalanceReview {
  id: string;
  year: number;
  month: number;
  /** ماندهٔ خالص ثبت‌شده هنگام بازبینی */
  netBalance: number;
  /** ماندهٔ ناخالص ثبت‌شده هنگام بازبینی */
  grossBalance: number;
  by: string;
  at: string;
  note: string;
}

export interface AppData {
  version: 1;
  settings: FundSettings;
  members: Member[];
  payments: Payment[];
  loans: Loan[];
  expenses: Expense[];
  installmentReceipts: InstallmentReceipt[];
  /** چک‌های ثبت‌شدهٔ اقساط وام (شماره صیادی/تاریخ/بنام/مبلغ/عکس سند) */
  loanChecks: LoanCheck[];
  notifications: AppNotification[];
  accounts: AppAccount[];
  messages: UserMessage[];
  loanRequests: LoanRequest[];
  /** تأییدیه‌های بازبینی مانده */
  balanceReviews: BalanceReview[];
  /** خلاصهٔ کل صندوق (بدون اطلاعات اعضا) — حسابدار/مدیر هنگام همگام‌سازی ثبت می‌کند؛ اعضا از آن «هر سهم» را می‌بینند */
  fundSummary?: FundSummary | null;
}

export interface FundSummary {
  totalShares: number;
  activeMembers: number;
  /** دارایی هر سهم (ریال) در تاریخ asOf */
  value: number;
  /** (دارایی صندوق − کل واریزی واقعی اعضا) — سود محاسباتی هر سهم = این ÷ totalShares. نبودن = خلاصهٔ قدیمی */
  surplus?: number;
  /** کل سود قراردادی وام‌ها — سهم هر عضو در پرونده‌اش = این × سهم عضو ÷ totalShares (شیت ۰۷) */
  contractualProfit?: number;
  asOf: string;
}

/** آیا این رکورد «اعلامی» است (بدون فیش/سند)؟ */
export function isAnnounced(payment: Payment): boolean {
  return !payment.receiptImage && !payment.trackingNumber && !payment.depositDate;
}
