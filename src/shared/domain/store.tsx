/**
 * وضعیت سراسری اپ + عملیات روی داده‌ها؛ هر تغییر روی دستگاه ذخیره می‌شود.
 */

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type SetStateAction } from 'react';

import type { ISODate } from '@/shared/utils/jalali';
import { todayISO } from '@/shared/utils/jalali';

import { seedData } from './seed';
import { loadData, saveData, loadCloudMeta, saveCloudMeta, saveConflictBackup, sanitizeAppData, type CloudMeta } from './storage';
import { planSync, cloudGetV2, cloudPostV2, mergeServerAdditions, syncedIds } from '@/shared/utils/cloud';
import { checkInstallmentReceipt, fundSummaryOf, hasDepositRecord, withReceiptPaidCounts, withStoredPaidCounts } from '@/shared/domain/calc';
import { preserveEditedPasswords } from '@/shared/domain/sync-accounts';
import { parseBackup } from '@/shared/utils/backup';
import { hashPassword } from '@/shared/utils/password';
import { primaryAlive } from '@/shared/utils/standby';
import { alertDialog } from '@/shared/utils/dialog';
import type { AppData, Expense, InstallmentReceipt, Loan, LoanCheck, LoanInstallmentPayType, Member, Payment, PaymentMethod, PaymentReview } from './types';

export interface MemberInput {
  username: string;
  fullName: string;
  fatherName: string;
  shares: number;
  phone: string;
  nationalId: string;
  joinedAt: ISODate | null;
  baseUntilAban: number;
  accountNumber?: string;
  cardNumber?: string;
  sheba?: string;
}

export interface PaymentInput {
  memberId: string;
  year: number;
  month: number;
  amount: number;
  depositDate: ISODate | null;
  method: PaymentMethod | null;
  trackingNumber: string | null;
  receiptImage: string | null;
  /** توضیحات عضو هنگام ارسال فیش */
  notes: string;
  /** وضعیت تأیید؛ پیش‌فرض «در حال بررسی» تا حسابدار تأیید کند */
  review?: PaymentReview;
}

/** جابه‌جایی ماندهٔ دستی فقط در روش قدیمی؛ با تاریخ مبنا دست‌نخورده می‌ماند تا وصول دوباره شمرده نشود */
function shiftManualBalance(settings: AppData['settings'], delta: number): AppData['settings'] {
  return settings.bankBaseDate ? settings : { ...settings, announcedAccountBalance: settings.announcedAccountBalance + delta };
}

export type AddPaymentResult = { ok: true } | { ok: false; error: string };

export interface LoanInput {
  id: string;
  borrowerName: string;
  memberUsername: string | null;
  borrowerType: 'member' | 'other';
  principal: number;
  profit: number;
  installments: number;
  disbursedAt: ISODate | null;
  paidInstallments: number;
  /** نوع واریز اقساط (چک کاغذی/الکترونیکی/دفترچه) — اختیاری */
  installmentPayType?: LoanInstallmentPayType;
  notes: string;
  /** وضعیت پرداخت واقعی اصل وام — planned = فقط یادآوری */
  disbursement?: Loan['disbursement'];
}

export interface LoanCheckInput {
  loanId: string;
  sadadNumber: string;
  issueDate: ISODate | null;
  payee: string;
  amount: number;
  image: string | null;
  notes: string;
}

export interface ExpenseInput {
  date: ISODate | null;
  title: string;
  amount: number;
  category: string;
  trackingNumber: string | null;
  notes: string;
  receiptImage: string | null;
}

export interface InstallmentReceiptInput {
  loanId: string;
  /** شمارهٔ واقعی قسط */
  installmentNo: number | null;
  date: ISODate | null;
  amount: number;
  trackingNumber: string | null;
  notes: string;
  receiptImage?: string | null;
}

export interface AppApi {
  data: AppData;
  hydrated: boolean;
  addMember: (input: MemberInput) => Member;
  updateMember: (id: string, patch: Partial<MemberInput>) => void;
  /** تکمیل پروفایل عضو (شماره تماس/کد ملی/نام پدر) + ثبت تاریخ تکمیل */
  completeMemberProfile: (id: string, input: { phone: string; nationalId: string; fatherName: string }) => void;
  /** اتمام عضویت و تسویه (closed) یا فعال‌سازی دوباره (active) */
  setMemberStatus: (id: string, status: Member['status']) => void;
  deleteMember: (id: string) => void;
  addPayment: (input: PaymentInput) => AddPaymentResult;
  /** ویرایش واریز (مبلغ/تاریخ/روش/پیگیری/فیش/توضیحات) — ماه و عضو تغییر نمی‌کنند */
  updatePayment: (
    id: string,
    patch: Partial<Pick<Payment, 'amount' | 'depositDate' | 'method' | 'trackingNumber' | 'receiptImage' | 'notes' | 'bankMatched'>>,
  ) => void;
  deletePayment: (id: string) => void;
  /** تغییر وضعیت تأیید واریز توسط حسابدار/مدیر */
  setPaymentReview: (id: string, review: PaymentReview) => void;
  addLoan: (input: LoanInput) => { ok: true } | { ok: false; error: string };
  updateLoan: (id: string, patch: Partial<LoanInput>) => void;
  deleteLoan: (id: string) => void;
  closeLoan: (id: string, status: 'settled' | 'cancelled') => void;
  addExpense: (input: ExpenseInput) => Expense;
  updateExpense: (id: string, patch: Partial<ExpenseInput>) => void;
  deleteExpense: (id: string) => void;
  addInstallmentReceipt: (input: InstallmentReceiptInput) => { ok: true } | { ok: false; error: string };
  updateInstallmentReceipt: (id: string, input: InstallmentReceiptInput) => { ok: true } | { ok: false; error: string };
  deleteInstallmentReceipt: (id: string) => void;
  /** ثبت چک اقساط وام (شماره صیادی / تاریخ چک / بنام / مبلغ / عکس سند) */
  addLoanCheck: (input: LoanCheckInput) => { ok: true } | { ok: false; error: string };
  deleteLoanCheck: (id: string) => void;
  /** ویرایش ماندهٔ اعلامی حساب‌ها (شیت ۰۵) */
  /** ماندهٔ بانک همراه تاریخ مبنا و وضعیت تطبیق */
  setAnnouncedBalance: (amount: number, baseDate?: ISODate | null, reconciled?: boolean) => void;
  /** ثبت دادهٔ درون‌ریزی‌شدهٔ اکسل (بعد از پیش‌نمایش و پشتیبان) */
  applyImport: (next: AppData) => AddPaymentResult;
  /** ویرایش هزینهٔ برنامه‌ایِ ثبت‌نشده (خانهٔ زرد شیت ۰۵) */
  setPlannedExpense: (amount: number) => void;
  /** ثبت تأییدیهٔ بازبینی ماندهٔ صندوق */
  addBalanceReview: (input: {
    year: number;
    month: number;
    netBalance: number;
    grossBalance: number;
    by: string;
    note: string;
  }) => void;
  /** ویرایش مقادیر مالی تنظیمات (نرخ ماهانه، پایه، سود قراردادی، درصد سود وام و…) */
  updateSettings: (patch: Partial<AppData['settings']>) => void;
  /** بازیابی داده‌ها از فایل پشتیبان (JSON) */
  restoreBackup: (text: string) => { ok: true } | { ok: false; error: string };
  /** ذخیرهٔ تنظیمات بله (توکن + کانال) — فقط حسابدار */
  setBaleSettings: (input: { token: string; channelId: string; backupChannel?: string; overdueChannel?: string }) => void;
  /** تغییر رمز یک حساب (هش ذخیره می‌شود) */
  setAccountPassword: (username: string, passwordHash: string, mustChange: boolean) => void;
  /** ثبت/ویرایش ایمیل بازیابی یک حساب */
  setAccountEmail: (username: string, email: string) => void;
  /** بازنشانی رمز حساب به ۱۲۳۴ با تغییر رمز اجباری (فقط حسابدار) */
  resetAccountPassword: (username: string) => void;
  /** خواندن همهٔ پیام‌ها (حذف نشان «پیغام جدید») */
  markNotificationsRead: () => void;
  /** پیام انتقاد/پیشنهاد کاربر به مدیر یا حسابدار */
  addUserMessage: (input: {
    fromUsername: string;
    fromRole: 'accountant' | 'manager' | 'member';
    fromMemberId: string | null;
    fromName: string;
    to: 'manager' | 'accountant' | 'member';
    /** فقط وقتی to='member' — null = پیام همگانی به همهٔ اعضا */
    toMemberId?: string | null;
    kind: 'complaint' | 'suggestion' | 'other';
    body: string;
    /** برچسب یادآور خودکار (اختیاری) */
    tag?: string | null;
  }) => void;
  /** خواندن یک پیام توسط گیرنده (به‌ازای هر کاربر جدا ثبت می‌شود) */
  markMessageRead: (id: string, username: string) => void;
  /** پاسخ مدیر/حسابدار به پیام */
  replyUserMessage: (id: string, reply: string) => void;
  /** حذف پیام کاربران */
  deleteUserMessage: (id: string) => void;
  /** ثبت درخواست وام توسط عضو */
  addLoanRequest: (input: { memberId: string; memberName: string; amount: number; installments: number; purpose: string }) => void;
  /** تأیید/رد درخواست وام — دلیل رد برای عضو نمایش داده می‌شود */
  decideLoanRequest: (id: string, status: 'approved' | 'rejected', reason: string | null) => void;
  /** بروزرسانی و همگام‌سازی — پیام نتیجه برمی‌گرداند (override: تنظیمات تازه که هنوز ذخیره نشده) */
  syncData: () => Promise<string>;
  /** قبل از همگام‌سازی یک کاربر: اگر داده‌های این دستگاه مال کاربر دیگری است، پشتیبان و شروع تمیز */
  prepareForUser: (username: string) => Promise<void>;
  /** نشاندن دادهٔ سرور یدک روی دستگاه (بعد از prepareForUser)؛ false = داده نامعتبر */
  applyStandbySnapshot: (raw: unknown, revision: number) => Promise<boolean>;
  /** تنظیمات همگام‌سازی ابری (آدرس + توکن) */
  setCloudSettings: (input: { url: string }) => void;
}

const AppContext = createContext<AppApi | null>(null);

export function nextMemberCode(members: Member[]): string {
  let max = 0;
  for (const m of members) {
    const n = Number(m.code.replace(/\D/g, ''));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `N${String(max + 1).padStart(3, '0')}`;
}

/** حالت فقط‌خواندنی برای نقش «مدیر» — AuthProvider با ورود/خروج این را تنظیم می‌کند */
/** دریافت access token نشست Supabase برای همگام‌سازی (توسط AuthProvider ثبت می‌شود) */
let syncAccessProvider: (() => Promise<string | null>) | null = null;
export function setSyncAccessProvider(fn: (() => Promise<string | null>) | null): void {
  syncAccessProvider = fn;
}

let storeReadOnly = false;
/** نشست فعلی Supabase برای فراخوانی‌های مستقیم (مثل گزارش تغییرات) */
export async function getSyncAccess(): Promise<string | null> {
  return syncAccessProvider ? syncAccessProvider() : null;
}

export function setStoreReadOnly(value: boolean): void {
  storeReadOnly = value;
}

let storeStandby = false;
/** ورود با سرور یدک: هیچ تغییری روی داده انجام نمی‌شود (AuthProvider تنظیم می‌کند) */
export function setStoreStandby(value: boolean): void {
  storeStandby = value;
}
const STANDBY_MESSAGE = 'سرور اصلی موقتاً قطع است و فقط مشاهده ممکن است؛ بعد از وصل شدن سرور، دوباره وارد شوید و ثبت کنید.';
/** با سرور یدک: پیام «فقط مشاهده» و true؛ فرم‌ها پیش از ثبت صدا می‌زنند تا پیام «ثبت شد» نادرست نیاید */
export function blockStandby(): boolean {
  if (!storeStandby) return false;
  alertDialog('فقط مشاهده', STANDBY_MESSAGE);
  return true;
}
const READ_ONLY_MESSAGE = 'این بخش فقط‌خواندنی است؛ تغییر را فقط حسابدار می‌تواند انجام دهد.';
const readOnlyText = () => (storeStandby ? STANDBY_MESSAGE : READ_ONLY_MESSAGE);
/** نوشتن‌ها برای مدیر: اگر فقط‌خواندنی باشد، پیام می‌دهد و true برمی‌گرداند (تغییری انجام نمی‌شود) */
function blockReadOnly(): boolean {
  if (blockStandby()) return true;
  if (!storeReadOnly) return false;
  alertDialog('فقط‌خواندنی', READ_ONLY_MESSAGE);
  return true;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setRawData] = useState<AppData>(() => seedData());
  const [hydrated, setHydrated] = useState(false);
  /** وضعیت همگام‌سازی ابری: نسخهٔ سرور + آیا تغییر محلی ارسال‌نشده داریم */
  const cloudMetaRef = useRef<CloudMeta>({ revision: 0, dirty: true });
  /** وقتی داده از سرور آمده، افکت ذخیره نباید dirty کند */
  const applyingRemoteRef = useRef(false);
  /** با سرور یدک فقط دادهٔ دریافتی نشانده می‌شود؛ هر تغییر دیگری بی‌اثر است */
  const setData = useCallback((next: SetStateAction<AppData>) => {
    if (storeStandby && !applyingRemoteRef.current) return;
    setRawData(next);
  }, []);
  const pendingDataRef = useRef<AppData | null>(null);
  /** تازه‌ترین داده — همگام‌سازی چند ثانیه طول می‌کشد و نباید با نسخهٔ لحظهٔ شروعش کار کند */
  const dataRef = useRef(data);
  useLayoutEffect(() => {
    dataRef.current = data;
  }, [data]);
  /** ارسال سریع تغییرات به سرور (با تأخیر کوتاه) — هیچ تغییری منتظر چرخهٔ ۵ دقیقه‌ای نمی‌ماند */
  const syncKickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const apiRef = useRef<AppApi | null>(null);
  /** حساب‌هایی که رمز/پرچم «عوض رمز»‌شان در این نشست محلی تغییر کرده و هنوز ارسال نشده —
   * «دریافت اول» نباید آن‌ها را بازنویسی کند (وگرنه رمز جدید از دست می‌رود و هر نصب دوباره «رمز جدید» می‌خواهد) */
  const localAccountEditsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    loadData().then((loaded) => {
      if (cancelled) return;
      // بارگذاری اولیه «تغییر کاربر» نیست — نباید dirty کند تا دستگاهِ تازه دادهٔ تازهٔ سرور را بازنویسی نکند
      applyingRemoteRef.current = true;
      setData(loaded);
      setHydrated(true);
    });
    loadCloudMeta().then((meta) => {
      if (!cancelled) cloudMetaRef.current = meta;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    // ذخیره با تأخیر کوتاه — روان ماندن رابط هنگام تغییرهای پشت‌سرهم
    pendingDataRef.current = data;
    const timer = setTimeout(() => {
      pendingDataRef.current = null;
      saveData(data).catch(() => {
        // اگر ذخیره‌سازی شکست بخورد، داده‌های جلسهٔ جاری از بین نمی‌رود.
      });
    }, 350);
    if (applyingRemoteRef.current) {
      applyingRemoteRef.current = false;
      return () => clearTimeout(timer);
    }
    if (!cloudMetaRef.current.dirty) {
      cloudMetaRef.current = { ...cloudMetaRef.current, dirty: true };
      saveCloudMeta(cloudMetaRef.current).catch(() => {});
    }
    // ارسال به سرور با تأخیر ~۲.۵ ثانیه (جمع تغییرهای پشت‌سرهم) — تا هیچ تغییری روی دستگاه نماند
    if (syncKickTimerRef.current) clearTimeout(syncKickTimerRef.current);
    syncKickTimerRef.current = setTimeout(() => {
      void apiRef.current?.syncData().catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, [data, hydrated]);

  // ذخیرهٔ قطعی هنگام بستن/عقب‌رفتن صفحه — هیچ تغییری از دست نرود
  useEffect(() => {
    const flush = () => {
      const pending = pendingDataRef.current;
      if (pending) {
        pendingDataRef.current = null;
        void saveData(pending).catch(() => {});
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // نمای مشتق‌شده: شمار اقساط پرداخت‌شده از روی فیش‌ها (ذخیره و همگام‌سازی همان داده‌های خام می‌ماند)
  const derivedData = useMemo(() => withReceiptPaidCounts(data), [data]);

  const api = useMemo<AppApi>(
    () => ({
      data: derivedData,
      hydrated,

      addMember: (input) => {
        if (blockReadOnly()) return undefined as unknown as Member;
        const code = nextMemberCode(data.members);
        const member: Member = {
          id: code,
          code,
          username: input.username || code, // نام کاربری = کد عضو (مثل N019) اگر خالی باشد
          fullName: input.fullName,
          fatherName: input.fatherName,
          shares: input.shares,
          phone: input.phone,
          nationalId: input.nationalId,
          ...(input.accountNumber ? { accountNumber: input.accountNumber } : {}),
          ...(input.cardNumber ? { cardNumber: input.cardNumber } : {}),
          ...(input.sheba ? { sheba: input.sheba } : {}),
          joinedAt: input.joinedAt,
          baseUntilAban: input.baseUntilAban,
          status: 'active',
          closedAt: null,
          // عضوی که حسابدار هنگام ثبت، اطلاعاتش را کامل وارد کرده، «تکمیل‌شده» است
          profileCompletedAt:
            input.phone && input.nationalId && input.fatherName ? todayISO() : null,
        };
        setData((prev) => ({
          ...prev,
          members: [...prev.members, member],
          // برای عضو جدید حساب ورود ساخته می‌شود (رمز اولیه ۱۲۳۴ با تغییر اجباری)
          accounts: [
            ...prev.accounts,
            {
              username: member.code,
              role: 'member' as const,
              passwordHash: hashPassword('1234'),
              mustChangePassword: true,
              email: '',
              memberId: member.id,
            },
          ],
        }));
        return member;
      },

      updateMember: (id, patch) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          members: prev.members.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        }));
      },

      completeMemberProfile: (id, input) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          members: prev.members.map((m) =>
            m.id === id
              ? {
                  ...m,
                  phone: input.phone,
                  nationalId: input.nationalId,
                  fatherName: input.fatherName,
                  profileCompletedAt: todayISO(),
                }
              : m,
          ),
        }));
      },

      setMemberStatus: (id, status) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          members: prev.members.map((m) =>
            m.id === id ? { ...m, status, closedAt: status === 'closed' ? todayISO() : null } : m,
          ),
        }));
      },

      deleteMember: (id) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          members: prev.members.filter((m) => m.id !== id),
          payments: prev.payments.filter((p) => p.memberId !== id),
          notifications: prev.notifications.filter((n) => n.memberId !== id),
          accounts: prev.accounts.filter((a) => a.memberId !== id),
        }));
      },

      addPayment: (input) => {
        if (blockReadOnly()) return { ok: false, error: readOnlyText() };
        // هر عضو در هر ماه حداکثر یک ردیف (شیت ۰۲) — ردیف برگشت‌خورده جای ردیف تازه را نمی‌گیرد
        if (hasDepositRecord(data.payments, input.memberId, input.year, input.month)) {
          return { ok: false, error: 'برای این عضو در این ماه قبلاً یک ردیف واریز ثبت شده است؛ برای تغییر مبلغ، همان ردیف باید ویرایش شود.' };
        }
        // «یک فیش را دو بار نشمار»: شمارهٔ پیگیری تکراری برای همان عضو و ماه پذیرفته نمی‌شود.
        if (input.trackingNumber) {
          const duplicate = data.payments.some(
            (p) =>
              p.memberId === input.memberId &&
              p.year === input.year &&
              p.month === input.month &&
              p.trackingNumber === input.trackingNumber,
          );
          if (duplicate) {
            return { ok: false, error: 'شمارهٔ پیگیری تکراری است؛ این فیش قبلاً ثبت شده است.' };
          }
        }

        const review: PaymentReview = input.review ?? 'pending';
        const payment: Payment = {
          id: `pay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          ...input,
          notes: input.notes ?? '',
          trackingNumber: input.trackingNumber || null,
          review,
          reviewedAt: review === 'pending' ? null : todayISO(),
        };
        setData((prev) => ({
          ...prev,
          payments: [...prev.payments, payment],
          // «ارسال فیش» عضو → پیام جدید برای حسابدار
          notifications:
            payment.receiptImage || payment.notes.trim()
              ? [
                  {
                    id: `notif-${payment.id}`,
                    kind: 'receipt' as const,
                    paymentId: payment.id,
                    memberId: payment.memberId,
                    memberName: prev.members.find((m) => m.id === payment.memberId)?.fullName ?? payment.memberId,
                    amount: payment.amount,
                    year: payment.year,
                    month: payment.month,
                    notes: payment.notes,
                    receiptImage: payment.receiptImage,
                    createdAt: new Date().toISOString(),
                    read: false,
                  },
                  ...prev.notifications,
                ]
              : prev.notifications,
        }));
        return { ok: true };
      },

      deletePayment: (id) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          payments: prev.payments.filter((p) => p.id !== id),
          // پیام مربوط به این واریز هم حذف می‌شود تا پیام یتیم نماند
          notifications: prev.notifications.filter((n) => n.paymentId !== id),
        }));
      },

      updatePayment: (id, patch) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          payments: prev.payments.map((p) => (p.id === id ? { ...p, ...patch } : p)),
          // مبلغ/توضیحات پیام مرتبط هم به‌روز می‌شود
          notifications: prev.notifications.map((n) =>
            n.paymentId === id
              ? {
                  ...n,
                  amount: patch.amount ?? n.amount,
                  notes: patch.notes ?? n.notes,
                  receiptImage: patch.receiptImage !== undefined ? patch.receiptImage : n.receiptImage,
                }
              : n,
          ),
        }));
      },

      setPaymentReview: (id, review) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          payments: prev.payments.map((p) =>
            p.id === id ? { ...p, review, reviewedAt: review === 'pending' ? null : todayISO() } : p,
          ),
        }));
      },

      addLoan: (input) => {
        if (blockReadOnly()) return { ok: false, error: readOnlyText() };
        if (!input.id.trim()) return { ok: false, error: 'شماره وام لازم است.' };
        if (data.loans.some((l) => l.id === input.id.trim())) {
          return { ok: false, error: 'شماره وام تکراری است.' };
        }
        const loan: Loan = { ...input, id: input.id.trim() };
        setData((prev) => ({ ...prev, loans: [...prev.loans, loan] }));
        return { ok: true };
      },

      updateLoan: (id, patch) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          loans: prev.loans.map((l) => (l.id === id ? { ...l, ...patch } : l)),
        }));
      },

      deleteLoan: (id) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          loans: prev.loans.filter((l) => l.id !== id),
          installmentReceipts: prev.installmentReceipts.filter((rc) => rc.loanId !== id),
          loanChecks: prev.loanChecks.filter((c) => c.loanId !== id),
        }));
      },
      closeLoan: (id, status) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          loans: prev.loans.map((l) => (l.id === id ? { ...l, status, closedAt: todayISO() } : l)),
        }));
      },

      addExpense: (input) => {
        if (blockReadOnly()) return undefined as unknown as Expense;
        const expense: Expense = { id: `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, ...input };
        setData((prev) => ({ ...prev, expenses: [...prev.expenses, expense] }));
        return expense;
      },

      updateExpense: (id, patch) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          expenses: prev.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        }));
      },

      deleteExpense: (id) => {
        if (blockReadOnly()) return;
        setData((prev) => ({ ...prev, expenses: prev.expenses.filter((e) => e.id !== id) }));
      },

      addInstallmentReceipt: (input) => {
        if (blockReadOnly()) return { ok: false, error: readOnlyText() };
        const checked = checkInstallmentReceipt(data, input);
        if (checked.error) return { ok: false, error: checked.error };
        const receipt: InstallmentReceipt = {
          id: `rc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          ...input,
          trackingNumber: input.trackingNumber || null,
        };
        // با «تاریخ مبنای بانک» ماندهٔ اعلامی ثابت است و وصول از روی تاریخش حساب می‌شود؛ بدون آن (روش قدیمی) مانده دستی بالا می‌رود
        setData((prev) => ({
          ...prev,
          installmentReceipts: [...prev.installmentReceipts, receipt],
          settings: shiftManualBalance(prev.settings, receipt.amount),
        }));
        return { ok: true };
      },

      updateInstallmentReceipt: (id, input) => {
        if (blockReadOnly()) return { ok: false, error: readOnlyText() };
        const checked = checkInstallmentReceipt(data, input, id);
        if (checked.error) return { ok: false, error: checked.error };
        setData((prev) => {
          const old = prev.installmentReceipts.find((rc) => rc.id === id);
          const delta = old ? input.amount - old.amount : 0;
          return {
            ...prev,
            installmentReceipts: prev.installmentReceipts.map((rc) =>
              rc.id === id ? { ...rc, ...input, trackingNumber: input.trackingNumber || null } : rc,
            ),
            settings: shiftManualBalance(prev.settings, delta),
          };
        });
        return { ok: true };
      },

      deleteInstallmentReceipt: (id) => {
        if (blockReadOnly()) return;
        setData((prev) => {
          const old = prev.installmentReceipts.find((rc) => rc.id === id);
          return {
            ...prev,
            installmentReceipts: prev.installmentReceipts.filter((rc) => rc.id !== id),
            settings: shiftManualBalance(prev.settings, -(old?.amount ?? 0)),
          };
        });
      },

      addLoanCheck: (input) => {
        if (blockReadOnly()) return { ok: false, error: readOnlyText() };
        if (!input.loanId) return { ok: false, error: 'انتخاب وام لازم است.' };
        if (!(input.amount > 0)) return { ok: false, error: 'مبلغ چک را درست وارد کنید.' };
        const check: LoanCheck = {
          id: `chk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          ...input,
        };
        setData((prev) => ({ ...prev, loanChecks: [...prev.loanChecks, check] }));
        return { ok: true };
      },

      deleteLoanCheck: (id) => {
        if (blockReadOnly()) return;
        setData((prev) => ({ ...prev, loanChecks: prev.loanChecks.filter((c) => c.id !== id) }));
      },

      applyImport: (next) => {
        if (blockReadOnly()) return { ok: false, error: readOnlyText() };
        const clean = sanitizeAppData(withStoredPaidCounts(next));
        if (!clean) return { ok: false, error: 'دادهٔ درون‌ریزی معتبر نیست.' };
        setData(clean);
        return { ok: true };
      },

      setAnnouncedBalance: (amount, baseDate, reconciled) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            announcedAccountBalance: amount,
            ...(baseDate !== undefined ? { bankBaseDate: baseDate } : {}),
            ...(reconciled !== undefined ? { bankReconciled: reconciled } : {}),
          },
        }));
      },

      setPlannedExpense: (amount) => {
        if (blockReadOnly()) return;
        setData((prev) => ({ ...prev, settings: { ...prev.settings, plannedExpenseNextMonth: amount } }));
      },

      addBalanceReview: ({ year, month, netBalance, grossBalance, by, note }) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          balanceReviews: [
            {
              id: `br${Date.now().toString(36)}`,
              year,
              month,
              netBalance,
              grossBalance,
              by,
              at: new Date().toISOString(),
              note: note.trim(),
            },
            ...prev.balanceReviews,
          ],
        }));
      },

      updateSettings: (patch) => {
        if (blockReadOnly()) return;
        setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
      },

      setBaleSettings: ({ token, channelId, backupChannel, overdueChannel }) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            baleBotToken: token.trim(),
            baleChannelId: channelId.trim(),
            ...(backupChannel !== undefined ? { baleBackupChannel: backupChannel.trim() } : {}),
            ...(overdueChannel !== undefined ? { baleOverdueChannel: overdueChannel.trim() } : {}),
          },
        }));
      },

      setAccountPassword: (username, passwordHash, mustChange) => {
        localAccountEditsRef.current.add(username);
        setData((prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) => (a.username === username ? { ...a, passwordHash, mustChangePassword: mustChange } : a)),
        }));
      },

      setAccountEmail: (username, email) => {
        setData((prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) => (a.username === username ? { ...a, email: email.trim() } : a)),
        }));
      },

      resetAccountPassword: (username) => {
        localAccountEditsRef.current.add(username);
        setData((prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) =>
            a.username === username ? { ...a, passwordHash: hashPassword('1234'), mustChangePassword: true } : a,
          ),
        }));
      },

      markNotificationsRead: () => {
        setData((prev) => ({
          ...prev,
          notifications: prev.notifications.map((n) => (n.read ? n : { ...n, read: true })),
        }));
      },

      addUserMessage: (input) => {
        if (blockStandby()) return;
        setData((prev) => ({
          ...prev,
          messages: [
            {
              id: `msg-${Date.now()}`,
              fromUsername: input.fromUsername,
              fromRole: input.fromRole,
              fromMemberId: input.fromMemberId,
              fromName: input.fromName,
              to: input.to,
              toMemberId: input.toMemberId ?? null,
              kind: input.kind,
              body: input.body,
              createdAt: new Date().toISOString(),
              readBy: [],
              reply: null,
              tag: input.tag ?? null,
            },
            ...prev.messages,
          ],
        }));
      },

      markMessageRead: (id, username) => {
        setData((prev) => ({
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === id && !m.readBy.includes(username) ? { ...m, readBy: [...m.readBy, username] } : m,
          ),
        }));
      },

      replyUserMessage: (id, reply) => {
        if (blockStandby()) return;
        setData((prev) => ({
          ...prev,
          messages: prev.messages.map((m) => (m.id === id ? { ...m, reply } : m)),
        }));
      },
      deleteUserMessage: (id) => {
        if (blockStandby()) return;
        setData((prev) => ({
          ...prev,
          messages: prev.messages.filter((m) => m.id !== id),
        }));
      },

      addLoanRequest: (input) => {
        if (blockStandby()) return;
        setData((prev) => ({
          ...prev,
          loanRequests: [
            {
              id: `req-${Date.now()}`,
              memberId: input.memberId,
              memberName: input.memberName,
              amount: input.amount,
              installments: input.installments,
              purpose: input.purpose,
              createdAt: new Date().toISOString(),
              status: 'pending' as const,
              reason: null,
            },
            ...prev.loanRequests,
          ],
        }));
      },

      decideLoanRequest: (id, status, reason) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          loanRequests: prev.loanRequests.map((r) => (r.id === id ? { ...r, status, reason } : r)),
        }));
      },

      restoreBackup: (text) => {
        if (blockReadOnly()) return { ok: false, error: readOnlyText() };
        const parsed = parseBackup(text);
        if (!parsed.ok) return { ok: false as const, error: parsed.error };
        setData(parsed.data);
        return { ok: true as const };
      },

      prepareForUser: async (username) => {
        const meta = cloudMetaRef.current;
        if (meta.owner === username) return;
        // داده‌های این دستگاه مال کاربر دیگری است (یا نامشخص) → نسخهٔ پشتیبان و شروع تمیز
        await saveConflictBackup(data).catch(() => {});
        applyingRemoteRef.current = true;
        setData(seedData());
        cloudMetaRef.current = { revision: 0, dirty: false, owner: username };
        await saveCloudMeta(cloudMetaRef.current).catch(() => {});
      },

      applyStandbySnapshot: async (raw, revision) => {
        const meta = cloudMetaRef.current;
        // تغییر ارسال‌نشده یا نسخهٔ تازه‌ترِ همین دستگاه با نسخهٔ سرور یدک عوض نمی‌شود
        if (meta.revision > 0 && (meta.dirty || meta.revision >= revision)) return true;
        const clean = sanitizeAppData(raw);
        if (!clean) return false;
        applyingRemoteRef.current = true;
        setData(clean);
        // نسخهٔ ۰ = اولین ورود با سرور اصلی همه چیز را از نو دریافت می‌کند
        cloudMetaRef.current = { revision: 0, dirty: false, owner: meta.owner };
        await saveCloudMeta(cloudMetaRef.current).catch(() => {});
        return true;
      },

      syncData: async () => {
        const cloudUrl = data.settings.cloudUrl;
        if (storeStandby) {
          return (await primaryAlive(cloudUrl)) ? 'سرور اصلی وصل شد؛ یک بار خارج و دوباره وارد شوید.' : 'سرور اصلی هنوز قطع است؛ فقط مشاهده ممکن است.';
        }

        // همگام‌سازی فقط با نشست ورود Supabase (sync-v2)
        const sbAccess = cloudUrl && syncAccessProvider ? await syncAccessProvider() : null;
        const transport =
          sbAccess && cloudUrl
            ? {
                get: () => cloudGetV2(cloudUrl, sbAccess),
                post: (d: unknown, b: number) => cloudPostV2(cloudUrl, sbAccess, d, b),
              }
            : null;

        // ————— همگام‌سازی ابری (وقتی تنظیم شده باشد) —————
        if (transport) {
          const got = await transport.get();
          if (!got.ok) {
            return got.error === 'network'
              ? 'اینترنت قطع است — داده‌ها روی دستگاه ذخیره شد و بعد از اتصال همگام می‌شود.'
              : `اتصال به سرور برقرار نشد (${got.error}) — داده‌های روی دستگاه محفوظ است.`;
          }
          // اولین اتصال دستگاه به سرورِ دارای داده ← همیشه «دریافت»؛
          // دادهٔ واقعی سرور هرگز با نسخهٔ کهنهٔ یک دستگاه تازه بازنویسی نمی‌شود.
          const firstContact = cloudMetaRef.current.revision === 0 && got.snapshot.revision > 0 && got.snapshot.data;
          if (firstContact) {
            const rawClean = sanitizeAppData(got.snapshot.data);
            if (!rawClean) return 'دادهٔ سرور نامعتبر است؛ چیزی تغییر نکرد.';
            await saveConflictBackup(dataRef.current).catch(() => {}); // نسخهٔ محلی همیشه نگه داشته می‌شود
            // رمزهای عوض‌شده در این نشست که هنوز ارسال نشده‌اند، از دریافت اول جان سالم به در نبرند
            const [firstClean, keptLocalPassword] = preserveEditedPasswords(rawClean, dataRef.current, localAccountEditsRef.current);
            applyingRemoteRef.current = true;
            setData(firstClean);
            cloudMetaRef.current = { ...cloudMetaRef.current, revision: got.snapshot.revision, dirty: keptLocalPassword, seenIds: syncedIds(firstClean) };
            await saveCloudMeta(cloudMetaRef.current);
            return keptLocalPassword
              ? 'اطلاعات از سرور دریافت شد ✓ — رمز جدیدِ این دستگاه به‌زودی ارسال می‌شود.'
              : 'اطلاعات از سرور دریافت شد ✓';
          }

          // دادهٔ دست‌نخوردهٔ اولیه = هنوز کاری نشده؛ حتی اگر dirty باشد روی دادهٔ واقعی سرور نمی‌نویسیم
          const pristine = JSON.stringify(dataRef.current) === JSON.stringify(seedData());
          const dirty = cloudMetaRef.current.dirty && !pristine;
          const plan = planSync(got.snapshot, cloudMetaRef.current.revision, dirty);

          if (plan.action === 'up-to-date') {
            return 'همه‌چیز به‌روز است ✓';
          }

          if (plan.action === 'pull') {
            const clean = sanitizeAppData(plan.server.data);
            if (!clean) return 'دادهٔ سرور نامعتبر است؛ چیزی تغییر نکرد.';
            // هرچه در دادهٔ سرور است، روی سرور هست ← نشان «ارسال‌شده»
            clean.payments = clean.payments.map((pay) => ({ ...pay, syncedAt: pay.syncedAt ?? new Date().toISOString() }));
            applyingRemoteRef.current = true;
            setData(clean);
            cloudMetaRef.current = { ...cloudMetaRef.current, revision: plan.server.revision, dirty: false, seenIds: syncedIds(clean) };
            await saveCloudMeta(cloudMetaRef.current);
            return 'اطلاعات از سرور دریافت شد ✓';
          }

          // push یا force-push
          if (plan.action === 'force-push') {
            // پیش از بازنویسی، نسخهٔ سرور پشتیبان گرفته می‌شود؛
            // اگر پشتیبان ذخیره نشود، چیزی بازنویسی نمی‌شود (داده‌ای از دست نمی‌رود).
            let backupOk = true;
            await saveConflictBackup(plan.server.data).catch(() => {
              backupOk = false;
            });
            if (!backupOk) {
              return 'پشتیبانِ نسخهٔ سرور ذخیره نشد — برای اینکه چیزی از دست نرود، بازنویسی انجام نشد. فضای ذخیرهٔ دستگاه را خالی کنید و دوباره «بروزرسانی اطلاعات» را بزنید.';
            }
          }
          const isMember = got.snapshot.role === 'member';
          let sent = dataRef.current;
          if (plan.action === 'force-push' && !isMember) {
            const serverDoc = sanitizeAppData(plan.server.data);
            if (serverDoc) {
              const seenIds = cloudMetaRef.current.seenIds;
              sent = mergeServerAdditions(sent, serverDoc, seenIds);
              if (sent !== dataRef.current) setData((prev) => mergeServerAdditions(prev, serverDoc, seenIds));
            }
          }
          const posted = await transport.post({ ...sent, fundSummary: fundSummaryOf(sent) }, plan.baseRevision);
          if (!posted.ok) {
            return posted.error === 'conflict'
              ? 'برخورد نسخه — چند لحظه بعد دوباره «بروزرسانی اطلاعات» را بزنید.'
              : `ارسال به سرور نشد (${posted.error}).`;
          }
          // سرور دادهٔ عضو را با دادهٔ کل صندوق ادغام می‌کند؛ یک نسخه عقب می‌مانیم تا نوبت بعد نتیجهٔ ادغام دریافت شود
          cloudMetaRef.current = { ...cloudMetaRef.current, revision: isMember ? Math.max(0, posted.revision - 1) : posted.revision, dirty: false, seenIds: syncedIds(sent) };
          // تغییری که حین ارسال ثبت شده هنوز به سرور نرفته؛ «ارسال‌نشده» می‌ماند تا نوبت بعد
          const changedMeanwhile = dataRef.current !== sent;
          if (changedMeanwhile) cloudMetaRef.current = { ...cloudMetaRef.current, dirty: true };
          await saveCloudMeta(cloudMetaRef.current);
          // رمزهای این نشست به سرور رسید — دیگر لازم نیست در دریافت‌های بعدی حفظ شوند
          if (!changedMeanwhile) localAccountEditsRef.current.clear();
          // همه چیز با موفقیت ارسال شد ← نشان «ارسال‌شده» برای واریزها (بدون کثیف کردن داده)
          const sentPayments = new Set(sent.payments);
          if (sent.payments.some((pay) => !pay.syncedAt)) {
            if (dataRef.current === sent) applyingRemoteRef.current = true;
            setData((prev) => ({
              ...prev,
              payments: prev.payments.map((pay) => (pay.syncedAt || !sentPayments.has(pay) ? pay : { ...pay, syncedAt: new Date().toISOString() })),
            }));
          }
          return plan.action === 'force-push'
            ? 'تغییرات شما ارسال شد ✓ — نسخهٔ قبلی سرور به‌صورت پشتیبان ذخیره شد.'
            : 'تغییرات به سرور ارسال شد ✓';
        }

        // ————— بدون ابر: بازخوانی داده‌های دستگاه (رفتار قبلی) —————
        try {
          const before = dataRef.current;
          if (pendingDataRef.current) return 'داده‌ها روی دستگاه ذخیره می‌شود ✓';
          const loaded = await loadData();
          // تغییری که همین حالا ثبت شده با نسخهٔ ذخیره‌شدهٔ قبلی رونویسی نشود
          if (dataRef.current !== before || pendingDataRef.current) return 'داده‌ها روی دستگاه ذخیره می‌شود ✓';
          applyingRemoteRef.current = true;
          setData(loaded);
          return 'داده‌های دستگاه بازخوانی شد ✓';
        } catch {
          return 'بازخوانی داده‌ها ممکن نشد.';
        }
      },

      setCloudSettings: (input) => {
        if (blockReadOnly()) return;
        setData((prev) => ({
          ...prev,
          settings: { ...prev.settings, cloudUrl: input.url },
        }));
      },
    }),
    [data, derivedData, hydrated, setData],
  );

  useEffect(() => {
    apiRef.current = api;
  }, [api]);

  return <AppContext.Provider value={api}>{children}</AppContext.Provider>;
}

export function useApp(): AppApi {
  const api = useContext(AppContext);
  if (!api) throw new Error('useApp must be used inside AppProvider');
  return api;
}
