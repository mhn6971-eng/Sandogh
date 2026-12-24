/**
 * ذخیره‌سازی محلی داده‌ها روی دستگاه (IndexedDB در وب، AsyncStorage در بقیه).
 * برای نسخهٔ آینده فقط همین لایه با Supabase جایگزین می‌شود.
 */

import { defaultMemberBase } from './calc';
import { kvGet, kvSet } from './kv-store';

import { jalaliToISO, isoToJalali } from '@/shared/utils/jalali';
import { seedAccounts, seedData, seedLoans, SETTINGS } from './seed';
import type { AppAccount, AppData, AppNotification, BalanceReview, Expense, InstallmentReceipt, Loan, LoanCheck, LoanRequest, Member, Payment, StatuteArticle, MonthlyRateChange, SourceRef, UserMessage } from './types';

const STORAGE_KEY = 'sandogh-shab:data:v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function dateOrNull(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/** فقط وقتی فیلد واقعاً هست برگردانده می‌شود تا داده‌های قدیمی بی‌دلیل تغییر نکنند */
function sourceOf(value: unknown): { source?: SourceRef } {
  if (!isRecord(value) || typeof value.sheet !== 'string' || !(Number(value.row) > 0)) return {};
  return { source: { sheet: value.sheet, row: Number(value.row) } };
}

function optionalText(key: string, value: unknown): Record<string, string> {
  return typeof value === 'string' && value ? { [key]: value } : {};
}

/** تقویم نرخ: ماه معتبر، نرخ غیرمنفی، یک تغییر برای هر ماه، به ترتیب زمان */
export function sanitizeRateChanges(value: unknown): MonthlyRateChange[] {
  if (!Array.isArray(value)) return [];
  const byKey = new Map<number, MonthlyRateChange>();
  for (const v of value) {
    if (!isRecord(v)) continue;
    const c = { year: Number(v.year), month: Number(v.month), rate: Math.round(Number(v.rate)) };
    if (!Number.isInteger(c.year) || !Number.isInteger(c.month) || c.month < 1 || c.month > 12 || !(c.rate >= 0)) continue;
    byKey.set(c.year * 12 + c.month, c);
  }
  return [...byKey.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c);
}

function validISO(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return jalaliToISO(isoToJalali(value)) === value ? value : null;
}

/** اعتبارسنجی و بازسازی داده‌ها — برای بارگذاری و بازیابی فایل پشتیبان */
export function sanitizeAppData(parsed: unknown): AppData | null {
  if (!isRecord(parsed)) return null;
  if (!Array.isArray(parsed.members) || !Array.isArray(parsed.payments)) return null;

  const members: Member[] = [];
  for (const m of parsed.members) {
    if (!isRecord(m)) return null;
    if (typeof m.id !== 'string' || typeof m.fullName !== 'string') return null;
    const shares = Number(m.shares) > 0 ? Number(m.shares) : 1;
    const base = m.baseUntilAban === null || m.baseUntilAban === undefined || m.baseUntilAban === '' ? NaN : Number(m.baseUntilAban);
    members.push({
      id: m.id,
      code: str(m.code) || m.id,
      username: str(m.username) || str(m.code) || m.id, // نام کاربری = کد عضو (مثل N001)
      fullName: m.fullName,
      fatherName: str(m.fatherName),
      shares,
      phone: str(m.phone),
      nationalId: str(m.nationalId),
      ...optionalText('accountNumber', m.accountNumber),
      ...optionalText('cardNumber', m.cardNumber),
      ...optionalText('sheba', m.sheba),
      joinedAt: typeof m.joinedAt === 'string' && m.joinedAt ? m.joinedAt : null,
      baseUntilAban: base >= 0 ? base : defaultMemberBase(str(m.code) || m.id, shares, SETTINGS.basePerShareUntilAban1405),
      status: m.status === 'closed' ? 'closed' : 'active',
      closedAt: typeof m.closedAt === 'string' && m.closedAt ? m.closedAt : null,
      profileCompletedAt: typeof m.profileCompletedAt === 'string' && m.profileCompletedAt ? m.profileCompletedAt : null,
    });
  }

  const payments: Payment[] = [];
  for (const p of parsed.payments) {
    if (!isRecord(p)) return null;
    if (typeof p.id !== 'string' || typeof p.memberId !== 'string') return null;
    const amount = Number(p.amount);
    const year = Number(p.year);
    const month = Number(p.month);
    if (!(amount > 0) || !Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
    payments.push({
      id: p.id,
      memberId: p.memberId,
      year,
      month,
      amount,
      depositDate: typeof p.depositDate === 'string' ? p.depositDate : null,
      method: p.method === 'card' || p.method === 'sheba' || p.method === 'hesab' ? p.method : null,
      trackingNumber: typeof p.trackingNumber === 'string' && p.trackingNumber ? p.trackingNumber : null,
      receiptImage: typeof p.receiptImage === 'string' && p.receiptImage ? p.receiptImage : null,
      notes: str(p.notes),
      // داده‌های قدیمی بدون وضعیت تأیید → «تأییدشده» (قبلاً در حساب‌ها لحاظ می‌شدند)
      review: p.review === 'pending' || p.review === 'confirmed' || p.review === 'rejected' ? p.review : 'confirmed',
      reviewedAt: typeof p.reviewedAt === 'string' && p.reviewedAt ? p.reviewedAt : null,
      syncedAt: typeof p.syncedAt === 'string' && p.syncedAt ? p.syncedAt : null,
      ...(p.bankMatched === true ? { bankMatched: true } : {}),
      ...sourceOf(p.source),
    });
  }

  // وام‌ها: دادهٔ قدیمی بدون فیلد loans → دانهٔ اکسل؛ آرایه (حتی خالی) → همان‌طور که کاربر خواسته
  const loans: Loan[] = [];
  if (Array.isArray(parsed.loans)) {
    for (const l of parsed.loans) {
      if (!isRecord(l)) continue;
      if (typeof l.id !== 'string' || typeof l.borrowerName !== 'string') continue;
      const principal = Number(l.principal);
      const profit = Number(l.profit);
      const installments = Number(l.installments);
      if (!(principal > 0) || !(installments > 0)) continue;
      const paidInstallments = Number(l.paidInstallments);
      loans.push({
        id: l.id,
        borrowerName: l.borrowerName,
        memberUsername: typeof l.memberUsername === 'string' && l.memberUsername ? l.memberUsername : null,
        borrowerType: l.borrowerType === 'other' ? 'other' : 'member',
        principal,
        profit: profit > 0 ? profit : 0,
        installments,
        disbursedAt: typeof l.disbursedAt === 'string' && l.disbursedAt ? l.disbursedAt : null,
        paidInstallments: paidInstallments > 0 ? Math.min(paidInstallments, installments) : 0,
        notes: str(l.notes),
        ...(l.installmentPayType === 'paper-check' || l.installmentPayType === 'e-check' || l.installmentPayType === 'booklet'
          ? { installmentPayType: l.installmentPayType }
          : {}),
        ...(l.status === 'active' || l.status === 'settled' || l.status === 'cancelled' ? { status: l.status } : {}),
        ...(dateOrNull(l.closedAt) ? { closedAt: dateOrNull(l.closedAt) } : {}),
        ...(l.disbursement === 'planned' || l.disbursement === 'paid' ? { disbursement: l.disbursement } : {}),
        ...sourceOf(l.source),
      });
    }
  } else {
    loans.push(...seedLoans());
  }

  const expenses: Expense[] = [];
  if (Array.isArray(parsed.expenses)) {
    for (const e of parsed.expenses) {
      if (!isRecord(e)) continue;
      if (typeof e.id !== 'string') continue;
      const amount = Number(e.amount);
      if (!(amount > 0)) continue;
      expenses.push({
        id: e.id,
        date: typeof e.date === 'string' && e.date ? e.date : null,
        title: str(e.title) || 'هزینه',
        amount,
        category: str(e.category),
        trackingNumber: typeof e.trackingNumber === 'string' && e.trackingNumber ? e.trackingNumber : null,
        notes: str(e.notes),
        receiptImage: typeof e.receiptImage === 'string' && e.receiptImage ? e.receiptImage : null,
        ...sourceOf(e.source),
      });
    }
  }

  const installmentReceipts: InstallmentReceipt[] = [];
  if (Array.isArray(parsed.installmentReceipts)) {
    for (const rc of parsed.installmentReceipts) {
      if (!isRecord(rc)) continue;
      if (typeof rc.id !== 'string' || typeof rc.loanId !== 'string') continue;
      const amount = Number(rc.amount);
      if (!(amount > 0)) continue;
      installmentReceipts.push({
        id: rc.id,
        loanId: rc.loanId,
        date: typeof rc.date === 'string' && rc.date ? rc.date : null,
        amount,
        trackingNumber: typeof rc.trackingNumber === 'string' && rc.trackingNumber ? rc.trackingNumber : null,
        notes: str(rc.notes),
        ...(Number.isInteger(rc.installmentNo) && Number(rc.installmentNo) > 0 ? { installmentNo: Number(rc.installmentNo) } : {}),
        ...(dateOrNull(rc.receiptImage) ? { receiptImage: dateOrNull(rc.receiptImage) } : {}),
        ...sourceOf(rc.source),
      });
    }
  }

  const loanChecks: LoanCheck[] = [];
  if (Array.isArray(parsed.loanChecks)) {
    for (const ck of parsed.loanChecks) {
      if (!isRecord(ck)) continue;
      if (typeof ck.id !== 'string' || typeof ck.loanId !== 'string') continue;
      const amount = Number(ck.amount);
      if (!(amount > 0)) continue;
      loanChecks.push({
        id: ck.id,
        loanId: ck.loanId,
        sadadNumber: str(ck.sadadNumber),
        issueDate: typeof ck.issueDate === 'string' && ck.issueDate ? ck.issueDate : null,
        payee: str(ck.payee),
        amount,
        image: typeof ck.image === 'string' && ck.image ? ck.image : null,
        notes: str(ck.notes),
      });
    }
  }

  // حساب‌های کاربری — دادهٔ قدیمی بدون این فیلد → حساب‌های پیش‌فرض
  const accounts: AppAccount[] = [];
  if (Array.isArray(parsed.accounts)) {
    for (const a of parsed.accounts) {
      if (!isRecord(a)) continue;
      if (typeof a.username !== 'string' || !a.username) continue;
      accounts.push({
        username: a.username,
        role: a.role === 'accountant' || a.role === 'manager' ? a.role : 'member',
        passwordHash: str(a.passwordHash),
        mustChangePassword: a.mustChangePassword === true,
        email: str(a.email),
        memberId: typeof a.memberId === 'string' && a.memberId ? a.memberId : null,
      });
    }
  }
  if (accounts.length === 0) accounts.push(...seedAccounts(members));

  // پیام‌های «فیش جدید» — دادهٔ قدیمی بدون این فیلد → خالی
  const notifications: AppNotification[] = [];
  if (Array.isArray(parsed.notifications)) {
    for (const n of parsed.notifications) {
      if (!isRecord(n)) continue;
      if (typeof n.id !== 'string' || typeof n.paymentId !== 'string') continue;
      const amount = Number(n.amount);
      if (!(amount >= 0)) continue;
      notifications.push({
        id: n.id,
        kind: 'receipt',
        paymentId: n.paymentId,
        memberId: str(n.memberId),
        memberName: str(n.memberName) || '—',
        amount,
        year: Number(n.year) || 0,
        month: Number(n.month) || 0,
        notes: str(n.notes),
        receiptImage: typeof n.receiptImage === 'string' && n.receiptImage ? n.receiptImage : null,
        createdAt: typeof n.createdAt === 'string' ? n.createdAt : new Date().toISOString(),
        read: n.read === true,
      });
    }
  }

  const messages: UserMessage[] = [];
  if (Array.isArray(parsed.messages)) {
    for (const m of parsed.messages) {
      if (!isRecord(m) || typeof m.id !== 'string' || typeof m.body !== 'string') continue;
      messages.push({
        id: m.id,
        fromUsername: str(m.fromUsername),
        fromRole: m.fromRole === 'accountant' || m.fromRole === 'manager' ? m.fromRole : 'member',
        fromMemberId: typeof m.fromMemberId === 'string' && m.fromMemberId ? m.fromMemberId : null,
        fromName: str(m.fromName),
        to: m.to === 'accountant' || m.to === 'member' ? m.to : 'manager',
        toMemberId: typeof m.toMemberId === 'string' && m.toMemberId ? m.toMemberId : null,
        kind: m.kind === 'complaint' || m.kind === 'suggestion' ? m.kind : 'other',
        body: m.body,
        createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
        readBy: Array.isArray(m.readBy)
          ? m.readBy.filter((x): x is string => typeof x === 'string')
          : m.read === true
            ? ['*']
            : [],
        reply: typeof m.reply === 'string' && m.reply ? m.reply : null,
      });
    }
  }

  const loanRequests: LoanRequest[] = [];
  if (Array.isArray(parsed.loanRequests)) {
    for (const r of parsed.loanRequests) {
      if (!isRecord(r) || typeof r.id !== 'string') continue;
      loanRequests.push({
        id: r.id,
        memberId: str(r.memberId),
        memberName: str(r.memberName),
        amount: Number(r.amount) || 0,
        installments: Number(r.installments) || 0,
        purpose: str(r.purpose),
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
        status: r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending',
        reason: typeof r.reason === 'string' && r.reason ? r.reason : null,
      });
    }
  }

  const balanceReviews: BalanceReview[] = [];
  if (Array.isArray(parsed.balanceReviews)) {
    for (const r of parsed.balanceReviews) {
      if (!isRecord(r) || typeof r.id !== 'string') continue;
      balanceReviews.push({
        id: r.id,
        year: Number(r.year) || 1405,
        month: Number(r.month) || 1,
        netBalance: Number(r.netBalance) || 0,
        grossBalance: Number(r.grossBalance) || 0,
        by: str(r.by),
        at: typeof r.at === 'string' ? r.at : new Date().toISOString(),
        note: str(r.note),
      });
    }
  }

  // تنظیمات ذخیره‌شده روی پیش‌فرض‌ها (مثل ماندهٔ اعلامیِ قابل ویرایش) اولویت دارند
  const saved = isRecord(parsed.settings) ? parsed.settings : {};
  const num = (v: unknown, fallback: number): number => (Number(v) >= 0 ? Number(v) : fallback);

  // متن اساسنامهٔ ویرایش‌شدهٔ حسابدار — فقط آرایهٔ معتبر (عنوان/بند متنی) پذیرفته می‌شود
  const statuteArticles: StatuteArticle[] | undefined = Array.isArray(saved.statuteArticles)
    ? saved.statuteArticles
        .filter(isRecord)
        .map((a, i) => ({
          n: i + 1,
          title: str(a.title),
          body: Array.isArray(a.body) ? a.body.filter((p): p is string => typeof p === 'string') : [],
        }))
        .filter((a) => a.title.length > 0 || a.body.length > 0)
    : undefined;

  const fs = isRecord(parsed.fundSummary) ? parsed.fundSummary : null;
  const fundSummary = fs
    ? {
        totalShares: num(fs.totalShares, 0),
        activeMembers: num(fs.activeMembers, 0),
        value: num(fs.value, 0),
        // سود محاسباتی می‌تواند منفی باشد؛ نبودن آن = خلاصهٔ قدیمی (عضو «در انتظار بروزرسانی» می‌بیند)
        ...(typeof fs.surplus === 'number' && Number.isFinite(fs.surplus) ? { surplus: fs.surplus } : {}),
        ...(typeof fs.contractualProfit === 'number' && Number.isFinite(fs.contractualProfit) ? { contractualProfit: fs.contractualProfit } : {}),
        asOf: str(fs.asOf),
      }
    : null;

  return {
    version: 1,
    fundSummary,
    settings: {
      ...SETTINGS,
      textSize: saved.textSize === 'large' ? ('large' as const) : ('normal' as const),
      monthlyRatePerShare: num(saved.monthlyRatePerShare, SETTINGS.monthlyRatePerShare),
      monthlyRateChanges: sanitizeRateChanges(saved.monthlyRateChanges),
      bankBaseDate: validISO(saved.bankBaseDate),
      bankReconciled: saved.bankReconciled === true,
      basePerShareUntilAban1405: num(saved.basePerShareUntilAban1405, SETTINGS.basePerShareUntilAban1405),
      totalContractualProfit: num(saved.totalContractualProfit, SETTINGS.totalContractualProfit),
      // حساب می‌تواند منفی باشد
      announcedAccountBalance: Number.isFinite(Number(saved.announcedAccountBalance ?? NaN)) ? Number(saved.announcedAccountBalance) : SETTINGS.announcedAccountBalance,
      plannedExpenseNextMonth: num(saved.plannedExpenseNextMonth, SETTINGS.plannedExpenseNextMonth),
      // طبق قرار (دستهٔ ۵۳): پیش‌فرض درصد سود همهٔ وام‌ها ۲۰٪ — مقدار قدیمیِ ۳۰ به ۲۰ مهاجرت می‌کند
      defaultLoanProfitRate:
        num(saved.defaultLoanProfitRate, SETTINGS.defaultLoanProfitRate) === 30
          ? 20
          : num(saved.defaultLoanProfitRate, SETTINGS.defaultLoanProfitRate),
      defaultLoanProfitRateOther:
        num(saved.defaultLoanProfitRateOther, SETTINGS.defaultLoanProfitRateOther) === 30
          ? 20
          : num(saved.defaultLoanProfitRateOther, SETTINGS.defaultLoanProfitRateOther),
      profitMonths: num(saved.profitMonths, SETTINGS.profitMonths),
      latePenaltyRialPerMonth: num(saved.latePenaltyRialPerMonth, SETTINGS.latePenaltyRialPerMonth),
      fundLoanMonthlyInstallment: num(saved.fundLoanMonthlyInstallment, SETTINGS.fundLoanMonthlyInstallment),
      fundLoanMonths: num(saved.fundLoanMonths, SETTINGS.fundLoanMonths),
      fundLoanStartYear: num(saved.fundLoanStartYear, SETTINGS.fundLoanStartYear),
      fundLoanStartMonth: num(saved.fundLoanStartMonth, SETTINGS.fundLoanStartMonth),
      fundLoanPaidMonths: num(saved.fundLoanPaidMonths, SETTINGS.fundLoanPaidMonths),
      onLoanPrincipal: num(saved.onLoanPrincipal, SETTINGS.onLoanPrincipal),
      onLoanMonths: num(saved.onLoanMonths, SETTINGS.onLoanMonths),
      onLoanRatePercent: num(saved.onLoanRatePercent, SETTINGS.onLoanRatePercent),
      fundLoanInstallments: Array.isArray(saved.fundLoanInstallments)
        ? (saved.fundLoanInstallments as { amount?: unknown; paid?: unknown }[])
            .filter((x) => Number.isFinite(Number(x?.amount)))
            .map((x) => ({ amount: Math.max(0, Math.round(Number(x.amount))), paid: x.paid === true }))
        : [],
      onLoanInstallments: Array.isArray(saved.onLoanInstallments)
        ? (saved.onLoanInstallments as { amount?: unknown; paid?: unknown }[])
            .filter((x) => Number.isFinite(Number(x?.amount)))
            .map((x) => ({ amount: Math.max(0, Math.round(Number(x.amount))), paid: x.paid === true }))
        : [],
      baleBotToken: str(saved.baleBotToken),
      baleChannelId: str(saved.baleChannelId),
      baleBackupChannel: str(saved.baleBackupChannel ?? ''),
      baleOverdueChannel: str(saved.baleOverdueChannel ?? ''),
      overdueReportSentDay: str(saved.overdueReportSentDay ?? ''),
      // ترمیم خودکار: اگر توکن/آدرس خراب شده باشد (مثلاً با فیلد مبلغ ذخیره شده)، پیش‌فرض صندوق جایگزین می‌شود
      cloudUrl: /^https?:\/\//.test(str(saved.cloudUrl)) ? str(saved.cloudUrl) : SETTINGS.cloudUrl,
      // توکن ثابت دیگر استفاده نمی‌شود (حذف شد)
      cloudSyncToken: '',
      paymentReviewers: isRecord(saved.paymentReviewers)
        ? {
            manager: str((saved.paymentReviewers as Record<string, unknown>).manager),
            accountant: str((saved.paymentReviewers as Record<string, unknown>).accountant),
          }
        : { ...SETTINGS.paymentReviewers },
      driveClientId: str(saved.driveClientId),
      driveFolderId: str(saved.driveFolderId),
      autoDriveBackup: saved.autoDriveBackup === true,
      lockedMonths: Array.isArray(saved.lockedMonths)
        ? saved.lockedMonths.filter((x): x is string => typeof x === 'string')
        : [],
      statuteArticles,
    },
    members,
    payments,
    loans,
    expenses,
    installmentReceipts,
    loanChecks,
    notifications,
    accounts,
    messages,
    loanRequests,
    balanceReviews,
  };
}

export async function loadData(): Promise<AppData> {
  try {
    const raw = await kvGet(STORAGE_KEY);
    if (!raw) return seedData();
    return sanitizeAppData(JSON.parse(raw)) ?? seedData();
  } catch {
    return seedData();
  }
}

export async function saveData(data: AppData): Promise<void> {
  await kvSet(STORAGE_KEY, JSON.stringify(data));
}

/* ------------------------------- وضعیت همگام‌سازی ابری (revision + تغییرات محلی) */

const CLOUD_META_KEY = 'sandogh-shab:cloud:meta';
const CLOUD_CONFLICT_KEY = 'sandogh-shab:cloud:conflict-backup';

export interface CloudMeta {
  /** آخرین نسخهٔ سرور که با آن همگام بوده‌ایم */
  revision: number;
  /** آیا از آخرین همگام‌سازی، تغییر محلی ثبت شده است؟ */
  dirty: boolean;
  /** نام کاربری که این داده‌ها برای او روی دستگاه همگام شده‌اند (جلوگیری از دیدن داده‌ی کاربر دیگر) */
  owner?: string;
  /** شناسهٔ واریزها، درخواست‌ها و پیام‌هایی که در آخرین همگام‌سازی روی سرور بودند */
  seenIds?: string[];
}

export async function loadCloudMeta(): Promise<CloudMeta> {
  try {
    const raw = await kvGet(CLOUD_META_KEY);
    if (!raw) return { revision: 0, dirty: true };
    const parsed = JSON.parse(raw) as Partial<CloudMeta>;
    return {
      revision: Number(parsed.revision) >= 0 ? Number(parsed.revision) : 0,
      dirty: parsed.dirty !== false,
      // بدون این، با هر بار باز شدن برنامه دادهٔ همین کاربر «ناشناس» حساب و پاک می‌شد
      ...(typeof parsed.owner === 'string' && parsed.owner ? { owner: parsed.owner } : {}),
      ...(Array.isArray(parsed.seenIds) ? { seenIds: parsed.seenIds.map(String) } : {}),
    };
  } catch {
    return { revision: 0, dirty: true };
  }
}

export async function saveCloudMeta(meta: CloudMeta): Promise<void> {
  await kvSet(CLOUD_META_KEY, JSON.stringify(meta));
}

/** پشتیبان خودکار از نسخهٔ سرور، پیش از بازنویسی با تغییرات محلی (برخورد نسخه) */
export async function saveConflictBackup(data: unknown): Promise<void> {
  try {
    await kvSet(CLOUD_CONFLICT_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data }));
  } catch {
    // اگر پشتیبان ذخیره نشود، همگام‌سازی متوقف می‌شود (در store بررسی می‌شود)
    throw new Error('conflict-backup-failed');
  }
}
