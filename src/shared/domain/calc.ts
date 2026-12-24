/**
 * محاسبات مالی صندوق — خالص و دقیق.
 *
 * قواعد (طبق مشخصات):
 * - مبلغ مقرر هر ماه = تعداد سهم عضو × نرخ ماهانهٔ هر سهم
 * - کسری = بیشینهٔ صفر و «مقرر − مجموع واریزی تأییدشدهٔ همان ماه»
 * - واریزی فقط بعد از تأیید حسابدار روی موجودی صندوق می‌نشیند («در حال بررسی» شمرده نمی‌شود)
 * - کل واریزی عضو = ماندهٔ پایه تا پایان آبان ۱۴۰۵ + واریزی‌های تأییدشدهٔ ماهانه از آذر تا ماه انتخابی
 * - سود قراردادی جدا از واریزی است و مبنای آن «سهم از مجموع سهم‌های صندوق» است
 */

import type { AppData, FundSettings, FundSummary, InstallmentReceipt, Loan, Member, Payment } from './types';
import { addJalaliMonths, isoToJalali, jalaliMonthDays, jalaliToISO, todayISO, type ISODate } from '@/shared/utils/jalali';

/** شروع دورهٔ واریز ماهانه: آذر ۱۴۰۵ */
export const ERA_START = { year: 1405, month: 9 } as const;

/** پایان دورهٔ پایه: آبان ۱۴۰۵ */
export const BASE_CUTOFF = { year: 1405, month: 8 } as const;

export type DueStatus = 'none' | 'future' | 'paid' | 'partial' | 'awaiting' | 'review' | 'overdue';

export const DUE_STATUS_LABELS: Record<DueStatus, string> = {
  none: 'ثبت نشده',
  future: 'آینده',
  paid: 'تکمیل',
  partial: 'ناقص',
  awaiting: 'واریز نکرده',
  review: 'در حال بررسی',
  overdue: 'معوق',
};

export function isMonthlyEra(year: number, month: number): boolean {
  return year > ERA_START.year || (year === ERA_START.year && month >= ERA_START.month);
}

/** مقایسهٔ سال/ماه: منفی یعنی a قبل از b */
export function compareYearMonth(aYear: number, aMonth: number, bYear: number, bMonth: number): number {
  return aYear * 12 + aMonth - (bYear * 12 + bMonth);
}

/** نرخ مقرر هر سهم در یک ماه: آخرین تغییرِ ثبت‌شده تا همان ماه؛ پیش از هر تغییر = نرخ آغازین */
export function rateOf(settings: FundSettings, year: number, month: number): number {
  let rate = settings.monthlyRatePerShare;
  let bestKey = -Infinity;
  for (const c of settings.monthlyRateChanges ?? []) {
    const key = c.year * 12 + c.month;
    if (key <= year * 12 + month && key > bestKey) {
      bestKey = key;
      rate = c.rate;
    }
  }
  return rate;
}

/** مبلغ مقرر تجمعی هر سهم تا ماه انتخابی = پایه + جمع نرخ ماه‌ها از آذر ۱۴۰۵ (واریزی واقعی نیست) */
export function scheduledPerShareThrough(settings: FundSettings, year: number, month: number): number {
  let total = settings.basePerShareUntilAban1405;
  const end = year * 12 + month - 1;
  for (let k = ERA_START.year * 12 + ERA_START.month - 1; k <= end; k += 1) total += rateOf(settings, Math.floor(k / 12), (k % 12) + 1);
  return total;
}

/** آیا برای این عضو/ماه ردیف واریز ثبت شده؟ (برگشت‌خورده ردیف حساب نمی‌شود) */
export function hasDepositRecord(payments: Payment[], memberId: string, year: number, month: number): boolean {
  return payments.some((p) => p.memberId === memberId && p.year === year && p.month === month && p.review !== 'rejected');
}

/**
 * کسری یک عضو/ماه = بیشینهٔ صفر و (مقرر − مبلغ ثبت‌شدهٔ همان ردیف).
 * قاعدهٔ اکسل: نبودِ ردیف به‌تنهایی کسری نمی‌سازد.
 */
export function recordedShortage(settings: FundSettings, payments: Payment[], member: Member, year: number, month: number): number {
  if (!hasDepositRecord(payments, member.id, year, month)) return 0;
  const recorded = paidOfMember(payments, member.id, year, month) + pendingOfMember(payments, member.id, year, month);
  return shortageOf(dueOfMember(settings, member, year, month), recorded);
}

/** مبلغ مقرر عضو در یک ماه */
export function dueOfMember(settings: AppData['settings'], member: Member, year: number, month: number): number {
  if (!isMonthlyEra(year, month)) return 0;
  return member.shares * rateOf(settings, year, month);
}

/**
 * آیا عضو در این ماه هنوز مقرر ماهانه دارد؟
 * بعد از ماه «اتمام عضویت و تسویه» (closedAt) دیگر مقرری برای او نیست؛ ماه تسویه هنوز حساب می‌شود.
 */
export function memberActiveInMonth(member: Member, year: number, month: number): boolean {
  if (member.status !== 'closed' || !member.closedAt) return true;
  const c = isoToJalali(member.closedAt);
  return compareYearMonth(year, month, c.jy, c.jm) <= 0;
}

/** مجموع واریزی‌های «تأییدشده»ٔ عضو در یک ماه — فقط تأییدشده‌ها روی موجودی صندوق می‌نشینند */
export function paidOfMember(payments: Payment[], memberId: string, year: number, month: number): number {
  let sum = 0;
  for (const p of payments) {
    if (p.memberId === memberId && p.year === year && p.month === month && p.review === 'confirmed') {
      sum += p.amount;
    }
  }
  return sum;
}

/** مجموع واریزی‌های «در حال بررسی»ٔ عضو در یک ماه — تا تأیید حسابدار شمرده نمی‌شوند */
export function pendingOfMember(payments: Payment[], memberId: string, year: number, month: number): number {
  let sum = 0;
  for (const p of payments) {
    if (p.memberId === memberId && p.year === year && p.month === month && p.review === 'pending') {
      sum += p.amount;
    }
  }
  return sum;
}

/**
 * SUMIFS اکسل (شیت ۰۶، خانهٔ B4): مجموع واریزی‌های عضو با ماهِ ≤ ماهِ هدف — از هر ماهی.
 * `review` نوع شمردن را مشخص می‌کند: تأییدشده یا در حال بررسی.
 */
export function sumPaymentsUpTo(payments: Payment[], memberId: string, year: number, month: number, review: Payment['review']): number {
  const target = year * 12 + month;
  let sum = 0;
  for (const p of payments) {
    if (p.memberId === memberId && p.review === review && p.year * 12 + p.month <= target) {
      sum += p.amount;
    }
  }
  return sum;
}

export function shortageOf(due: number, paid: number): number {
  return Math.max(0, due - paid);
}

/** آیا امروز بعد از پایان ماهِ (سال/ماه) داده‌شده است؟ (برای تشخیص «معوق») */
export function isMonthOverdue(today: ISODate, year: number, month: number): boolean {
  const t = isoToJalali(today);
  return compareYearMonth(t.jy, t.jm, year, month) > 0;
}

/**
 * وضعیت رنگی مقرر ماهانه (هماهنگ با اکسل + رنگ‌های توافقی):
 * 🟢 «تکمیل» · 🟡 «ناقص»/«واریز نکرده»/«در حال بررسی» · 🔴 «معوق» (بعد از پایان ماهِ بدون پرداخت) · ⚪ «آینده»
 */
export function dueStatusFor(args: {
  due: number;
  confirmedPaid: number;
  pendingPaid: number;
  year: number;
  month: number;
  today: ISODate;
  /** ردیف واریز این ماه ثبت شده؟ (false = «ثبت نشده»، بدون بدهی) */
  recorded?: boolean;
}): DueStatus {
  const { due, confirmedPaid, pendingPaid, year, month, today, recorded = true } = args;
  const t = isoToJalali(today);
  if (compareYearMonth(year, month, t.jy, t.jm) > 0) return 'future';
  if (due <= 0) return 'future';
  if (!recorded) return 'none';
  if (confirmedPaid >= due) return 'paid';
  if (pendingPaid > 0) return 'review';
  if (isMonthOverdue(today, year, month)) return 'overdue';
  return confirmedPaid > 0 ? 'partial' : 'awaiting';
}

/* --------------------------------------------- گزارش واریز ماهانه */

export interface MonthlyReportRow {
  member: Member;
  due: number;
  /** واریزی تأییدشده (روی موجودی صندوق) */
  paid: number;
  /** واریزی در حال بررسی (هنوز تأیید نشده) */
  pending: number;
  shortage: number;
  status: DueStatus;
}

export interface MonthlyReport {
  year: number;
  month: number;
  ratePerShare: number;
  memberCount: number;
  shareCount: number;
  totalDue: number;
  totalPaid: number;
  totalPending: number;
  totalShortage: number;
  rows: MonthlyReportRow[];
}

export function monthlyReport(data: AppData, year: number, month: number, today: ISODate = todayISO()): MonthlyReport {
  const rows: MonthlyReportRow[] = [];
  let shareCount = 0;
  let totalDue = 0;
  let totalPaid = 0;
  let totalPending = 0;
  let totalShortage = 0;

  for (const member of [...data.members].sort((a, b) => a.code.localeCompare(b.code))) {
    if (!memberActiveInMonth(member, year, month)) continue; // عضو تسویه‌شده در ماه‌های بعد مقرر ندارد
    const due = dueOfMember(data.settings, member, year, month);
    const paid = paidOfMember(data.payments, member.id, year, month);
    const pending = pendingOfMember(data.payments, member.id, year, month);
    const recorded = hasDepositRecord(data.payments, member.id, year, month);
    const shortage = recordedShortage(data.settings, data.payments, member, year, month);
    shareCount += member.shares;
    totalDue += due;
    totalPaid += paid;
    totalPending += pending;
    totalShortage += shortage;
    rows.push({
      member,
      due,
      paid,
      pending,
      shortage,
      status: dueStatusFor({ due, confirmedPaid: paid, pendingPaid: pending, year, month, today, recorded }),
    });
  }

  return {
    year,
    month,
    ratePerShare: rateOf(data.settings, year, month),
    memberCount: rows.length,
    shareCount,
    totalDue,
    totalPaid,
    totalPending,
    totalShortage,
    rows,
  };
}

/* ------------------------------------------------- گزارش هر عضو */

export interface MemberMonthRow {
  year: number;
  month: number;
  due: number;
  paid: number;
  pending: number;
  /** کسری ماهِ سررسیدشده؛ برای ماه‌های آینده null (هنوز موعد نرسیده) */
  shortage: number | null;
  /** جمع واریزی از پایه تا همین ماه (همان «جمع واریزی از پایه» اکسل) */
  cumulative: number;
  status: DueStatus;
  /** سود صفرِ این ماه: ماه گذشته ولی مبلغ مقرر تا پایان ماه (با جمع همهٔ نوبت‌ها) واریز نشده */
  profitForfeited: boolean;
}

export interface MemberReport {
  member: Member;
  shareCount: number;
  ratePerShare: number;
  selectedYear: number;
  selectedMonth: number;
  selectedDue: number;
  selectedPaid: number;
  selectedPending: number;
  selectedShortage: number;
  selectedStatus: DueStatus;
  /** ریز ماه‌ها از آذر ۱۴۰۵ تا ماه انتخابی */
  rows: MemberMonthRow[];
  /** جمع واریزی‌های تأییدشدهٔ ماهانه از آذر تا ماه انتخابی */
  monthlyPaidTotal: number;
  /** جمع واریزی‌های در حال بررسی — تا تأیید حسابدار در موجودی صندوق لحاظ نمی‌شود */
  pendingTotal: number;
  /** ماندهٔ پایه تا پایان آبان ۱۴۰۵ — مقدار ثبت‌شدهٔ عضو (برای تطبیق دقیق) */
  baseUntilAban: number;
  /** کل واریزی = ماندهٔ پایه + جمع واریزی‌های تأییدشده */
  totalContributions: number;
  /** مجموع سهم‌های صندوق */
  totalShares: number;
  /** سود قراردادی هر سهم (ناخالص: کل سود قراردادها — شامل اقساط وصول‌نشده که بعداً حساب می‌شود) */
  profitPerShare: number;
  /** سود هر سهم — خالص: فقط سودِ وصول‌شده تا ماه انتخابی ÷ کل سهم‌ها */
  profitPerShareNet: number;
  /** سود ماهانهٔ هر سهم = سود قراردادی ÷ profitMonths */
  monthlyProfitPerShare: number;
  /** سود تقسیمی ماهانهٔ هر سهم (خالصِ قسط‌های چرخه ÷ کل سهم‌ها) — موتور سود */
  monthlyDistributedPerShare: number;
  /** «سود تقسیم‌شده تا ماه انتخابی» — سهم عضو از استخر ماه‌های سپری‌شده (خالص — منهای صفرشده‌ها) */
  distributedProfit: number;
  /** «سود این ماه» (ماه انتخابی) — دقیقاً هم‌ارز مدل توزیع؛ صفر برای ماه‌های بعد از تسویهٔ عضو */
  monthProfit: number;
  /** «سود کلی» = سود قراردادی (ناخالص) + سهم عضو از سودِ کاملِ وامِ داده‌شده (حتی اقساط بعدی) */
  totalProfitAll: number;
  /** «موجودی کلی» = کل واریزی‌ها + سود کلی */
  combinedWithOnLoan: number;
  /** تعداد ماه‌هایی که سودشان صفر شده (عدم واریز تا پایان ماه) */
  forfeitedMonths: number;
  /** جمع سود صفرشدهٔ این عضو */
  forfeitedProfit: number;
  /** سود قراردادی سهم‌های این عضو (خالص — منهای ماه‌های صفرشده) */
  memberProfit: number;
  /** جمع محاسباتی: کل واریزی + سود قراردادی (نه موجودی نقدی) */
  combinedCalc: number;
}

export function memberReport(
  data: AppData,
  memberId: string,
  year: number,
  month: number,
  today: ISODate = todayISO(),
): MemberReport | null {
  const member = data.members.find((m) => m.id === memberId);
  if (!member) return null;

  const rows: MemberMonthRow[] = [];

  const baseUntilAban = memberBase(data.settings, member);

  let distributedProfit = 0;
  let monthProfit = 0;

  let y: number = ERA_START.year;
  let m: number = ERA_START.month;
  while (compareYearMonth(y, m, year, month) <= 0) {
    // بعد از ماه «اتمام عضویت و تسویه» نه مقرری هست نه سود (هماهنگ با monthlyReport)
    const active = memberActiveInMonth(member, y, m);
    const due = active ? dueOfMember(data.settings, member, y, m) : 0;
    const paid = paidOfMember(data.payments, member.id, y, m);
    const pending = pendingOfMember(data.payments, member.id, y, m);
    const recorded = hasDepositRecord(data.payments, member.id, y, m);
    const status = dueStatusFor({ due, confirmedPaid: paid, pendingPaid: pending, year: y, month: m, today, recorded });
    const profitForfeited = isProfitForfeited(data, member, y, m, today);
    rows.push({
      year: y,
      month: m,
      due,
      paid,
      pending,
      shortage: status === 'future' && !recorded ? null : active ? recordedShortage(data.settings, data.payments, member, y, m) : 0,
      // «جمع واریزی از پایه» = پایه + SUMIFS واریزی‌های تأییدشده با ماه ≤ همین ردیف (مثل اکسل)
      cumulative: baseUntilAban + sumPaymentsUpTo(data.payments, member.id, y, m, 'confirmed'),
      status,
      profitForfeited,
    });
    if (active && !profitForfeited) {
      // موتور سود: سهم عضو از استخر ماه = استخر × سهم‌های او ÷ کل سهم‌های فعالِ همان ماه
      const pool = monthlyProfitPool(data.settings, y, m);
      const activeShares = data.members.filter((mm) => memberActiveInMonth(mm, y, m)).reduce((s2, mm) => s2 + mm.shares, 0);
      const share = activeShares > 0 ? Math.round((pool * member.shares) / activeShares) : 0;
      distributedProfit += share;
      if (compareYearMonth(y, m, year, month) === 0) monthProfit = share;
    } else if (compareYearMonth(y, m, year, month) === 0) {
      monthProfit = 0;
    }
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  // طبق فرمول اکسل (B4): پایه + SUMIFS همهٔ واریزی‌های تأییدشده تا ماه انتخابی
  const monthlyPaidTotal = sumPaymentsUpTo(data.payments, member.id, year, month, 'confirmed');
  const pendingTotal = sumPaymentsUpTo(data.payments, member.id, year, month, 'pending');
  const totalContributions = baseUntilAban + monthlyPaidTotal;

  const totalShares = data.members.reduce((sum, m) => sum + m.shares, 0);
  // ناخالص: کل سود قراردادهای وام (شامل سود اقساطی که هنوز وصول نشده و بعداً حساب می‌شود)
  const profitPerShare = totalShares > 0 ? Math.round(data.settings.totalContractualProfit / totalShares) : 0;
  // خالص: فقط سودِ وصول‌شده تا ماه انتخابی
  const collectedProfitTotal = data.loans.reduce((s, l) => s + (isLoanPlanned(l) ? 0 : loanSchedule(l, year, month, today).paidProfitPortion), 0);
  const profitPerShareNet = totalShares > 0 ? Math.round(collectedProfitTotal / totalShares) : 0;
  const monthlyProfitPerShare = data.settings.profitMonths > 0 ? Math.round(profitPerShare / data.settings.profitMonths) : 0;
  // موتور سود: سود تقسیمی ماهانهٔ هر سهم = استخر ماه ÷ کل سهم‌ها («سود قراردادی» فقط نمایشی است)
  const selectedActiveShares = data.members.filter((mm) => memberActiveInMonth(mm, year, month)).reduce((s2, mm) => s2 + mm.shares, 0);
  const monthlyDistributedPerShare = selectedActiveShares > 0 ? Math.round(monthlyProfitPool(data.settings, year, month) / selectedActiveShares) : 0;
  const forfeitedMonths = rows.filter((r) => r.profitForfeited).length;
  const forfeitedProfit = forfeitedMonths * member.shares * monthlyProfitPerShare;
  const memberProfit = Math.max(0, member.shares * profitPerShare - forfeitedProfit);

  // «سود کلی» (نمایشی) = سود قراردادی ناخالص + سهم عضو از سودِ کامل وامِ داده‌شده (اقساط بعدی هم حساب می‌شود)
  const onLoanProfitShare =
    totalShares > 0
      ? Math.round((Math.max(0, onLoanStatus(data.settings, today).contract - data.settings.onLoanPrincipal) * member.shares) / totalShares)
      : 0;
  const totalProfitAll = memberProfit + forfeitedProfit + onLoanProfitShare;

  const selectedDue = dueOfMember(data.settings, member, year, month);
  const selectedPaid = paidOfMember(data.payments, member.id, year, month);
  const selectedPending = pendingOfMember(data.payments, member.id, year, month);

  return {
    member,
    shareCount: member.shares,
    ratePerShare: rateOf(data.settings, year, month),
    selectedYear: year,
    selectedMonth: month,
    selectedDue,
    selectedPaid,
    selectedPending,
    selectedShortage: recordedShortage(data.settings, data.payments, member, year, month),
    selectedStatus: dueStatusFor({
      due: selectedDue,
      confirmedPaid: selectedPaid,
      pendingPaid: selectedPending,
      year,
      month,
      today,
      recorded: hasDepositRecord(data.payments, member.id, year, month),
    }),
    rows,
    monthlyPaidTotal,
    pendingTotal,
    baseUntilAban,
    totalContributions,
    totalShares,
    profitPerShare,
    profitPerShareNet,
    monthlyDistributedPerShare,
    distributedProfit,
    monthProfit,
    totalProfitAll,
    combinedWithOnLoan: totalContributions + totalProfitAll,
    monthlyProfitPerShare,
    forfeitedMonths,
    forfeitedProfit,
    memberProfit,
    combinedCalc: totalContributions + memberProfit,
  };
}

/* ============================================================
 * قانون «سود صفرِ ماه» — پرداخت چندنوبتی در ماه مبناست (جمع واریزی‌ها)
 * ============================================================ */

/** جمع واریزی‌های ماه (همهٔ نوبت‌های پرداخت، چند نوبتی هم جمع می‌شود) که «با تأخیر» نیستند */
export function inTimePaidOfMember(payments: Payment[], memberId: string, year: number, month: number): number {
  return payments
    .filter((p) => p.memberId === memberId && p.year === year && p.month === month && p.review !== 'rejected' && !isPaymentLate(p))
    .reduce((s, p) => s + p.amount, 0);
}

/**
 * قانون «سود صفرِ ماه»: اگر ماه گذشته باشد و مبلغ مقرر آن ماه
 * (با جمع همهٔ نوبت‌های واریزِ همان ماه) تا پایان ماه واریز نشده باشد،
 * سود ماهانهٔ همان ماه عضو صفر می‌شود — فقط همان ماه، نه همهٔ سودها.
 */
export function isProfitForfeited(
  data: AppData,
  member: Member,
  year: number,
  month: number,
  today: ISODate = todayISO(),
): boolean {
  const t = isoToJalali(today);
  if (compareYearMonth(year, month, t.jy, t.jm) >= 0) return false; // ماه هنوز تمام نشده
  if (!memberActiveInMonth(member, year, month)) return false;
  const due = dueOfMember(data.settings, member, year, month);
  return inTimePaidOfMember(data.payments, member.id, year, month) < due;
}

/* ============================================================
 * وام‌ها — دقیقاً طبق شیت‌های «۰۳-ثبت وام» و «۰۴-گزارش وام‌ها» اکسل
 * ============================================================ */

/** مبلغ هر قسط = (اصل + سود) ÷ تعداد اقساط — رو به پایین؛ باقیماندهٔ تقسیم روی قسط آخر می‌نشیند */
export function loanInstallment(loan: Loan): number {
  return loan.installments > 0 ? Math.floor((loan.principal + loan.profit) / loan.installments) : 0;
}

/** مبلغ قسط شمارهٔ n (جمع همهٔ قسط‌ها دقیقاً برابر اصل + سود است) */
export function installmentAmount(loan: Loan, n: number): number {
  const base = loanInstallment(loan);
  return n === loan.installments ? loan.principal + loan.profit - base * (loan.installments - 1) : base;
}

/**
 * وام‌هایی که شمار اقساطشان با وصول‌ها به‌روز شده (خروجی withReceiptPaidCounts):
 * شمار اقساط قبلیِ تأییدشده و وصول‌های همان وام — تا هیچ وصولی دوباره شمرده نشود.
 */
const receiptBasis = new WeakMap<Loan, { manual: number; receipts: InstallmentReceipt[] }>();

/** «اقساط قبلی تأییدشده» (بدون تاریخ و رسید) — جدا از وصول‌های جدید */
export function confirmedPreviousCount(loan: Loan): number {
  return receiptBasis.get(loan)?.manual ?? loan.paidInstallments;
}

/** وضعیت یک قسط بر اساس اقساط قبلی تأییدشده و وصول‌های ثبت‌شده */
export interface InstallmentState {
  n: number;
  due: { jy: number; jm: number; jd: number } | null;
  amount: number;
  /** قسط قبلیِ تأییدشده — رسیدی برایش ساخته نمی‌شود */
  previous: boolean;
  /** جمع وصول‌های همین قسط */
  received: number;
  /** ماندهٔ همین قسط = بیشینهٔ صفر و (مبلغ قسط − وصول) */
  remaining: number;
}

/**
 * ریز اقساط: هر وصول روی شمارهٔ واقعی قسط خودش می‌نشیند (مازاد به قسط دیگر منتقل نمی‌شود).
 * وصول‌های قدیمیِ بدون شماره، به ترتیب روی اولین قسط‌های مانده می‌نشینند.
 * asOf = فقط وصول‌های تا این تاریخ (وصول بدون تاریخ همیشه لحاظ می‌شود).
 */
export function installmentStates(loan: Loan, receipts: InstallmentReceipt[] = [], asOf?: ISODate): InstallmentState[] {
  const basis = receiptBasis.get(loan);
  const previousCount = basis?.manual ?? loan.paidInstallments;
  const list = (basis?.receipts ?? receipts).filter((r) => r.loanId === loan.id && (!asOf || !r.date || r.date <= asOf));
  const states: InstallmentState[] = [];
  for (let n = 1; n <= loan.installments; n += 1) {
    const amount = installmentAmount(loan, n);
    const previous = n <= previousCount;
    states.push({ n, due: installmentDueJalali(loan, n), amount, previous, received: 0, remaining: previous ? 0 : amount });
  }
  const put = (st: InstallmentState, amount: number) => {
    st.received += amount;
    if (!st.previous) st.remaining = Math.max(0, st.amount - st.received);
  };
  let loose = 0;
  for (const r of list) {
    const st = r.installmentNo ? states[r.installmentNo - 1] : undefined;
    if (st) put(st, r.amount);
    else loose += r.amount;
  }
  for (const st of states) {
    if (loose <= 0) break;
    if (st.remaining <= 0) continue;
    const take = Math.min(loose, st.remaining);
    put(st, take);
    loose -= take;
  }
  return states;
}

/** طلب باقی‌مانده (اصل + سود) یک وام = جمع ماندهٔ تک‌تک اقساط */
export function loanRemainingAmount(loan: Loan, receipts: InstallmentReceipt[] = []): number {
  return installmentStates(loan, receipts).reduce((s, st) => s + st.remaining, 0);
}

/** شمار اقساط پرداخت‌شده = اقساط قبلی تأییدشده + قسط‌هایی که وصولشان کامل است (بدون دوباره‌شماری) */
export function effectivePaidInstallments(loan: Loan, receipts: InstallmentReceipt[]): number {
  if (loanInstallment(loan) <= 0) return loan.paidInstallments;
  return installmentStates(loan, receipts).filter((st) => st.remaining <= 0).length;
}

/**
 * نمای یکدست برای همهٔ صفحه‌ها و گزارش‌ها: شمار اقساط پرداخت‌شدهٔ هر وام از روی وصول‌ها هم به‌روز می‌شود.
 * داده‌های ذخیره‌شده دست‌نخورده می‌ماند.
 */
export function withReceiptPaidCounts(data: AppData): AppData {
  if (data.installmentReceipts.length === 0) return data;
  return {
    ...data,
    loans: data.loans.map((loan) => {
      const receipts = data.installmentReceipts.filter((rc) => rc.loanId === loan.id);
      const derived: Loan = { ...loan, paidInstallments: effectivePaidInstallments(loan, receipts) };
      receiptBasis.set(derived, { manual: loan.paidInstallments, receipts });
      return derived;
    }),
  };
}

/** برعکسِ withReceiptPaidCounts: برگرداندن شمار دستیِ ذخیره‌شده (برای پشتیبان‌گیری) */
export function withStoredPaidCounts(data: AppData): AppData {
  return { ...data, loans: data.loans.map((l) => (receiptBasis.has(l) ? { ...l, paidInstallments: confirmedPreviousCount(l) } : l)) };
}

/**
 * وامِ برنامه‌ریزی‌شده (یادآوری) — نه پول از حساب خارج شده، نه طلبی ایجاد شده.
 * فقط وقتی حسابدار صریحاً «برنامه‌ریزی‌شده» گذاشته باشد؛ مثل اکسل، هر وام دیگری پرداخت‌شده حساب می‌شود (حتی با تاریخ آینده).
 */
export function isLoanPlanned(loan: Loan): boolean {
  return loan.disbursement === 'planned';
}

/**
 * جریمهٔ دیرکرد اقساط = مبلغ ثابت ریالی × تعداد ماه‌های تأخیر هر قسطِ معوق.
 * مبلغ (ریال) در «تنظیمات» قابل انتخاب است؛ پیش‌فرض ۰ = بدون جریمه.
 */
export function loanPenalty(
  loan: Loan,
  latePenaltyRialPerMonth: number,
  today: ISODate = todayISO(),
  receipts: InstallmentReceipt[] = [],
): number {
  if (!latePenaltyRialPerMonth || latePenaltyRialPerMonth <= 0) return 0;
  if (isLoanPlanned(loan)) return 0;
  const t = isoToJalali(today);
  let penalty = 0;
  for (const { due, remaining } of installmentStates(loan, receipts)) {
    if (!due || remaining <= 0) continue;
    const monthsLate = (t.jy - due.jy) * 12 + (t.jm - due.jm);
    if (monthsLate > 0) penalty += latePenaltyRialPerMonth * monthsLate;
  }
  return Math.round(penalty);
}

/** سررسید قسط n (۱ تا تعداد اقساط) = یک ماه شمسی پس از تاریخ واریز، به‌ازای هر قسط */
function installmentDueJalali(loan: Loan, n: number): { jy: number; jm: number; jd: number } | null {
  if (!loan.disbursedAt) return null;
  const base = isoToJalali(loan.disbursedAt);
  return addJalaliMonths(base, n);
}

export interface LoanScheduleSummary {
  /** مبلغ هر قسط */
  installment: number;
  /** ماندهٔ کل وام (طبق شمار اقساط) */
  remainingTotal: number;
  /** اصلِ هنوز بازپرداخت‌نشده */
  unpaidPrincipal: number;
  /** سود متناظر اقساط پرداخت‌شدهٔ اعلامی */
  paidProfitPortion: number;
  /** معوق تا روز بررسی = جمع ماندهٔ قسط‌هایی که سررسیدشان گذشته */
  overdueAmount: number;
  /** ریز همان معوق: هر قسط با شماره، سررسید و ماندهٔ خودش */
  overdueRows: InstallmentState[];
  /** قسطِ سررسیدِ ماه گزارش (نه وصول واقعی) — مثل ستون K شیت ۰۹ و ستون F شیت ۰۴ اکسل */
  dueInMonth: number;
  /** سررسید قسط آخر */
  lastDue: { jy: number; jm: number; jd: number } | null;
}

/**
 * برنامهٔ اقساط یک وام برای ماه گزارش.
 * «روز بررسی» مثل اکسل: ماه جاری = امروز؛ ماه گذشته = پایان ماه؛ ماه آینده = ۰.
 */
export function loanSchedule(loan: Loan, year: number, month: number, today: ISODate = todayISO()): LoanScheduleSummary {
  const installment = loanInstallment(loan);
  const perPrincipal = loan.installments > 0 ? loan.principal / loan.installments : 0;
  const perProfit = loan.installments > 0 ? loan.profit / loan.installments : 0;

  const remainingTotal = loanRemainingAmount(loan);
  // سهم اصل از طلب باقی‌مانده (با همان نسبت اصل به کل قسط)
  const unpaidPrincipal = installment > 0 ? remainingTotal * (perPrincipal / installment) : 0;
  const paidProfitPortion = loan.paidInstallments * perProfit;

  // روز بررسی ماه گزارش (همان «روز بررسی» شیت اکسل)
  const t = isoToJalali(today);
  const cmp = compareYearMonth(year, month, t.jy, t.jm);
  const reviewDay = cmp < 0 ? jalaliMonthDays(year, month) : cmp === 0 ? t.jd : 0;

  const overdueRows: InstallmentState[] = [];
  const planned = isLoanPlanned(loan);
  let dueInMonth = 0;
  let lastDue: LoanScheduleSummary['lastDue'] = null;
  for (const st of installmentStates(loan)) {
    const { due } = st;
    if (!due) continue;
    lastDue = due;
    if (planned) continue; // وام پرداخت‌نشده نه قسط سررسیددار دارد نه معوق
    const dueCmp = compareYearMonth(due.jy, due.jm, year, month);
    if (dueCmp === 0) dueInMonth += st.amount;
    // قاعده: قسطی که امروز سررسید شده، تا فردا معوق نیست؛ از روز بعد معوق است
    const past = dueCmp < 0 || (dueCmp === 0 && (cmp < 0 || (cmp === 0 && due.jd < reviewDay)));
    if (past && st.remaining > 0) overdueRows.push(st);
  }
  const overdueAmount = overdueRows.reduce((sum, st) => sum + st.remaining, 0);

  return {
    installment,
    remainingTotal,
    unpaidPrincipal,
    paidProfitPortion,
    overdueAmount,
    overdueRows,
    dueInMonth,
    lastDue,
  };
}

export interface LoanReportRow {
  loan: Loan;
  schedule: LoanScheduleSummary;
  /** وصول ثبت‌شدهٔ ماه (فقط رسید فیش‌دار)؛ null یعنی «ثبت نشده» */
  collectedWithReceipt: number | null;
  /** تاریخ واقعی وصولِ ثبت‌شدهٔ ماه */
  collectedDate: ISODate | null;
  /** جریمهٔ دیرکرد اقساط تا امروز (طبق نرخ تنظیمات) */
  penalty: number;
}

export interface LoanReport {
  rows: LoanReportRow[];
  /** وام‌های برنامه‌ریزی‌شده (هنوز پرداخت‌نشده) — در هیچ جمعی نیستند */
  plannedRows: LoanReportRow[];
  /** جمع اصل وام‌های پرداختی */
  principalTotal: number;
  /** جمع قراردادها (اصل + سود) */
  contractsTotal: number;
  /** مانده تا پایان اقساط (وام‌های فعال؛ بدون وامِ داده‌شده) */
  remainingTotal: number;
  /** قسط مقرر این ماه */
  dueInMonthTotal: number;
  /** معوق تا روز بررسی */
  overdueTotal: number;
  /** جمع جریمهٔ دیرکرد اقساط */
  penaltyTotal: number;
  /** وصول تاریخ‌دار ماه (فقط فیش)؛ null = «ثبت نشده» */
  collectedThisMonth: number | null;
}

export function loanReport(data: AppData, year: number, month: number, today: ISODate = todayISO()): LoanReport {
  // وام‌های تسویه‌شده/فسخ‌شده در «سابقهٔ وام‌ها» می‌مانند؛ این گزارش فقط وام‌های فعال است
  const all: LoanReportRow[] = data.loans.filter((l) => (l.status ?? 'active') === 'active').map((loan) => {
    const collected = monthReceipts(data.installmentReceipts, loan.id, year, month);
    return {
      loan,
      schedule: loanSchedule(loan, year, month, today),
      collectedWithReceipt: collected.total > 0 ? collected.total : null,
      collectedDate: collected.dates[0] ?? null,
      penalty: loanPenalty(loan, data.settings.latePenaltyRialPerMonth, today, data.installmentReceipts),
    };
  });

  const rows = all.filter((r) => !isLoanPlanned(r.loan));
  const plannedRows = all.filter((r) => isLoanPlanned(r.loan));

  const sum = (f: (r: LoanReportRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const collectedThisMonth = data.installmentReceipts
    .filter((rc) => rc.date && inJalaliMonth(rc.date, year, month))
    .reduce((s, rc) => s + rc.amount, 0);

  // وامِ داده‌شدهٔ صندوق جدا جمع نمی‌شود: همان وام ۱۹ است و خودش در ردیف‌های وام‌ها شمرده شده (جلوگیری از دوبارهٔ شمارش)
  return {
    rows,
    plannedRows,
    principalTotal: sum((r) => r.loan.principal),
    contractsTotal: sum((r) => r.loan.principal + r.loan.profit),
    remainingTotal: sum((r) => r.schedule.remainingTotal),
    dueInMonthTotal: sum((r) => r.schedule.dueInMonth),
    overdueTotal: sum((r) => r.schedule.overdueAmount),
    penaltyTotal: sum((r) => r.penalty),
    collectedThisMonth: collectedThisMonth > 0 ? collectedThisMonth : null,
  };
}

function inJalaliMonth(iso: ISODate, year: number, month: number): boolean {
  const d = isoToJalali(iso);
  return d.jy === year && d.jm === month;
}

export function monthReceipts(receipts: InstallmentReceipt[], loanId: string, year: number, month: number) {
  const list = receipts.filter((rc) => rc.loanId === loanId && rc.date && inJalaliMonth(rc.date, year, month));
  return { total: list.reduce((s, rc) => s + rc.amount, 0), dates: list.map((rc) => rc.date) };
}

/** وام‌های یک عضو (با نام کاربری) — بدهی او به صندوق */
export function memberLoans(data: AppData, memberUsername: string): Loan[] {
  return data.loans.filter((l) => l.memberUsername === memberUsername && (l.status ?? 'active') === 'active');
}

/** همهٔ وام‌های عضو — شامل تسویه‌شده/فسخ‌شده (برای «سابقهٔ وام‌ها») */
export function memberLoanHistory(data: AppData, memberUsername: string): Loan[] {
  return data.loans.filter((l) => l.memberUsername === memberUsername);
}

/* ============================================================
 * تفکیک‌ها (درخواست حسابدار): وام تسویه‌شده/جاری/عقب‌افتاده + واریزی‌های عقب‌افتاده
 * ============================================================ */

export type LoanState = 'active' | 'settled' | 'overdue';

export const LOAN_STATE_LABELS: Record<LoanState, string> = {
  active: 'جاری',
  settled: 'تسویه‌شده',
  overdue: 'عقب‌افتاده',
};

/** وضعیت وام در ماه گزارش: تسویه‌شده (همهٔ اقساط) · عقب‌افتاده (معوق تا روز بررسی) · جاری */
export function loanStateFor(loan: Loan, year: number, month: number, today: ISODate = todayISO()): LoanState {
  if (loanRemainingAmount(loan) <= 0) return 'settled';
  return loanSchedule(loan, year, month, today).overdueAmount > 0 ? 'overdue' : 'active';
}

export interface OverdueDepositRow {
  member: Member;
  year: number;
  month: number;
  due: number;
  paid: number;
  shortage: number;
}

/** «واریزی‌های عقب‌افتاده»: کسری ماه‌هایی که تمام شده‌اند (طبق قاعدهٔ رنگ‌ها: ماه جاری «در انتظار» است، نه عقب‌افتاده) */
export function overdueDeposits(data: AppData, today: ISODate = todayISO()): OverdueDepositRow[] {
  const t = isoToJalali(today);
  const rows: OverdueDepositRow[] = [];
  let y: number = ERA_START.year;
  let m: number = ERA_START.month;
  while (compareYearMonth(y, m, t.jy, t.jm) < 0) {
    for (const member of data.members) {
      if (!memberActiveInMonth(member, y, m)) continue;
      const due = dueOfMember(data.settings, member, y, m);
      const paid = paidOfMember(data.payments, member.id, y, m);
      const shortage = recordedShortage(data.settings, data.payments, member, y, m);
      if (shortage > 0) rows.push({ member, year: y, month: m, due, paid, shortage });
    }
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return rows;
}

/* ============================================================
 * وام صندوق (بدهی خود صندوق) — قسط ماهانهٔ ثابت تا تعداد اقساط
 * ============================================================ */

/** قسط ماهانهٔ وام صندوق در یک ماه — 0 اگر ماه خارج از بازهٔ اقساط باشد */
export function fundLoanDueInMonth(settings: AppData['settings'], year: number, month: number): number {
  const m = settings.fundLoanMonthlyInstallment;
  const n = settings.fundLoanMonths;
  if (n <= 0) return 0;
  const k = compareYearMonth(year, month, settings.fundLoanStartYear, settings.fundLoanStartMonth);
  if (k < 0 || k >= n) return 0;
  // فهرست اقساط واقعی (کمی کم‌وزیاد) مقدم است؛ اگر نبود، مبلغ ثابت
  const entry = settings.fundLoanInstallments?.[k];
  return entry ? entry.amount : m;
}

  /** برچسب روش‌های تسویه */
export interface SettlementBreakdown {
  /** اصل باقی‌مانده */
  unpaidPrincipal: number;
  /** سود باقی‌مانده (پیش از تخفیف) */
  remainingProfit: number;
  /** تخفیف سود */
  discount: number;
  /** جمع قابل دریافت هنگام تسویه */
  total: number;
}

/**
 * مبلغ تسویهٔ زودهنگام وام طبق روش انتخابی:
 * - fair (منصفانه): فقط اصل باقی‌مانده — سود فقط بابت ماه‌های استفاده‌شده که در قسط‌ها گرفته شده
 * - middle (میانه): اصل + نصف سود باقی‌مانده
 * - contractual (قراردادی): اصل + همهٔ سود باقی‌مانده (جمع اقساط مانده)
 */
/**
 * مبلغ تسویهٔ زودهنگام وام — قاعدهٔ واحد (طبق قرار دستهٔ ۵۳، روش‌های منصفانه/میانه/قراردادی لغو شد):
 * **سود فقط تا امروز** — فقط اصل باقی‌مانده دریافت می‌شود؛ سود ماه‌های آینده بخشیده می‌شود.
 */
export function settlementBreakdown(loan: Loan): SettlementBreakdown {
  // همان طلب باقی‌مانده‌ای که در کل صندوق حساب می‌شود (پرداخت‌های جزئی هم لحاظ می‌شوند)
  const remaining = loanRemainingAmount(loan);
  const principalShare = loan.principal + loan.profit > 0 ? loan.principal / (loan.principal + loan.profit) : 0;
  const unpaidPrincipal = Math.round(remaining * principalShare);
  const remainingProfit = Math.round(remaining) - unpaidPrincipal;
  return { unpaidPrincipal, remainingProfit, discount: remainingProfit, total: unpaidPrincipal };
}

/** باقیماندهٔ کل اقساط وام صندوق تا پایان ۳۶ ماه (بدهی صندوق) */
export function fundLoanRemainingTotal(settings: AppData['settings']): number {
  const m = settings.fundLoanMonthlyInstallment;
  const n = settings.fundLoanMonths;
  if (n <= 0) return 0;
  const list = settings.fundLoanInstallments ?? [];
  let sum = 0;
  for (let k = 0; k < n; k += 1) {
    const entry = list[k];
    const due = entry ? entry.amount : m;
    const paid = entry ? entry.paid : k < settings.fundLoanPaidMonths;
    if (!paid && due > 0) sum += due;
  }
  return sum;
}

/** قسط ماهانهٔ وامِ داده‌شده (۶۰ میلیون در مثال) = ماهانه × (۱۰۰+درصد) ÷ تعداد ماه‌ها */
export function onLoanMonthlyInstallment(settings: AppData['settings']): number {
  const p = settings.onLoanPrincipal;
  const n = settings.onLoanMonths;
  const rate = settings.onLoanRatePercent;
  if (p <= 0 || n <= 0) return 0;
  return Math.round((p * (100 + rate)) / 100 / n);
}

/** سود ماهانهٔ قابل تقسیم چرخه = قسط وام‌گیرنده − قسط وام صندوق (۴۵ میلیون در مثال؛ صفر یا بیشتر) */
export function onLoanNetMonthly(settings: AppData['settings'], year: number, month: number): number {
  return Math.max(0, onLoanMonthlyInstallment(settings) - fundLoanDueInMonth(settings, year, month));
}

/** قسط ماهانهٔ «وامِ داده‌شده» در ماه داده‌شده — فهرست واقعی (اقساط باقی‌مانده) مقدم؛ وگرنه مبلغ ثابت (چرخه تکرار می‌شود) */
export function onLoanDueInMonth(settings: AppData['settings'], year: number, month: number): number {
  const k = compareYearMonth(year, month, settings.fundLoanStartYear, settings.fundLoanStartMonth);
  if (k < 0) return 0;
  const entry = settings.onLoanInstallments?.[k];
  return entry ? entry.amount : onLoanMonthlyInstallment(settings);
}

/**
 * استخر سود ماهانهٔ قابل تقسیم بین اعضا (موتور سود) = خالصِ قسط‌های چرخه پس از شروع آن.
 * «سود قراردادی کل» فقط برای نمایش است؛ مبنای سود ماهانه/تقسیمی/تسویه همین استخر است.
 */
export function monthlyProfitPool(settings: AppData['settings'], year: number, month: number): number {
  const k = compareYearMonth(year, month, settings.fundLoanStartYear, settings.fundLoanStartMonth);
  if (k < 0) return 0;
  return Math.max(0, onLoanDueInMonth(settings, year, month) - fundLoanDueInMonth(settings, year, month));
}

/**
 * وضعیت «وامِ داده‌شده» (۵۰۰ میلیونِ دستهٔ ۵۰):
 * این وام **جزءِ «کل وام‌ها» است اما جزءِ «موجودی صندوق» نیست** (طبق تأکید صاحب صندوق).
 * اقساط طبق برنامهٔ چرخه (شروع = fundLoanStart) سپری می‌شوند؛ شمارش پرداخت جداگانه ثبت نمی‌شود.
 */
export function onLoanStatus(settings: AppData['settings'], today: ISODate = todayISO()) {
  const monthly = onLoanMonthlyInstallment(settings);
  const n = Math.max(0, settings.onLoanMonths);
  const t = isoToJalali(today);
  const startIdx = settings.fundLoanStartYear * 12 + settings.fundLoanStartMonth;
  const nowIdx = t.jy * 12 + t.jm;
  const elapsedMonths = Math.min(n, Math.max(0, nowIdx - startIdx + 1));
  const list = settings.onLoanInstallments ?? [];
  let contract = monthly * n;
  let remaining = monthly * (n - elapsedMonths);
  if (list.length > 0) {
    // فهرست واقعی (اقساط باقی‌مانده) مقدم است
    contract = 0;
    remaining = 0;
    for (let k = 0; k < n; k += 1) {
      const entry = list[k];
      const due = entry ? entry.amount : monthly;
      const paid = entry ? entry.paid : k < elapsedMonths;
      contract += due;
      if (!paid && due > 0) remaining += due;
    }
  }
  return { monthly, contract, elapsedMonths, remainingMonths: n - elapsedMonths, remaining };
}

/** شمار اقساط باقیماندهٔ وام صندوق */
export function fundLoanRemainingCount(settings: AppData['settings']): number {
  const n = settings.fundLoanMonths;
  if (n <= 0) return 0;
  const list = settings.fundLoanInstallments ?? [];
  let count = 0;
  for (let k = 0; k < n; k += 1) {
    const entry = list[k];
    const due = entry ? entry.amount : settings.fundLoanMonthlyInstallment;
    const paid = entry ? entry.paid : k < settings.fundLoanPaidMonths;
    if (!paid && due > 0) count += 1;
  }
  return count;
}

/* ============================================================
 * تسویهٔ عضو (اتمام عضویت) — طبق قاعدهٔ صاحب صندوق
 * پرداختی = «واریزی‌هایی که انجام داده» + «سودِ وام‌هایی که تا امروز دریافت کردیم»
 * سودِ تعلق‌گرفته ولی وصول‌نشده پرداخت نمی‌شود (درگیر اقساط باقیماندهٔ بانک).
 * ============================================================ */

export interface MemberSettlementReport {
  /** «واریزی‌هایی که انجام داده» = ماندهٔ پایه + واریزی‌های تأییدشده */
  contributions: number;
  /** سهم عضو (به نسبت سهم‌ها) از ماندهٔ بدهی بانک */
  bankShare: number;
  /** «قابل پرداخت نهایی» = واریزی‌ها + سودِ تا امروز (بدون کسر بدهی بانک — فعلاً طبق دستور صاحب صندوق) */
  netPayout: number;
  /** «سودِ وام‌هایی که تا امروز دریافت کردیم» = سودِ تقسیم‌شده تا امروز (سهم عضو از استخر ماه‌ها) */
  collectedProfit: number;
  /** سود تعلق‌گرفته (کل قراردادی عضو — منهای ماه‌های صفرشده) */
  declaredProfit: number;
  /** سود تعلق‌گرفته ولی وصول‌نشده — پرداخت نمی‌شود (درگیر اقساط بانک) */
  withheldProfit: number;
  /** مبلغ قابل پرداخت هنگام تسویه */
  payout: number;
  /** اقساط باقیماندهٔ وام صندوق (بدهی بانک) */
  bankRemaining: number;
  /** شمار اقساط باقیماندهٔ بانک */
  bankRemainingCount: number;
}

export function memberSettlement(
  data: AppData,
  memberId: string,
  year: number,
  month: number,
  today: ISODate = todayISO(),
): MemberSettlementReport | null {
  const report = memberReport(data, memberId, year, month, today);
  if (!report) return null;
  const contributions = report.totalContributions;
  // طبق قاعدهٔ صاحب صندوق: فقط سودِ «دریافت‌شده» (تقسیم‌شده از خالصِ قسط‌ها) پرداخت می‌شود
  const collectedProfit = report.distributedProfit;
  const declaredProfit = report.memberProfit; // «سود قراردادی» — نمایشی
  const withheldProfit = Math.max(0, declaredProfit - collectedProfit);
  const bankRemaining = fundLoanRemainingTotal(data.settings);
  const totalShares = data.members.reduce((sum, mm) => sum + mm.shares, 0);
  // سهم عضو از ماندهٔ بدهی بانک (به نسبت سهم‌ها) — طبق قرار: از مبلغ قابل پرداخت کم می‌شود
  const bankShare = totalShares > 0 ? Math.round((bankRemaining * report.shareCount) / totalShares) : bankRemaining;
  return {
    contributions,
    collectedProfit,
    declaredProfit,
    withheldProfit,
    payout: contributions + collectedProfit,
    bankRemaining,
    bankRemainingCount: fundLoanRemainingCount(data.settings),
    bankShare,
    // فعلاً بدهی بانک از قابل پرداخت کم نمی‌شود (دستور صاحب صندوق) — سهم بدهی فقط گزارشی می‌ماند
    netPayout: Math.max(0, contributions + collectedProfit),
  };
}

/** آیا واریز «با تأخیر» (در ماهی بعد از ماهِ خودش) واریز شده است؟ */
export function isPaymentLate(p: Payment): boolean {
  if (!p.depositDate) return false;
  const d = isoToJalali(p.depositDate);
  return compareYearMonth(d.jy, d.jm, p.year, p.month) > 0;
}

export type InstallmentStatus = 'paid' | 'due' | 'upcoming';

export interface InstallmentRow {
  n: number;
  /** سررسید قسط (شمسی) */
  due: { jy: number; jm: number; jd: number };
  amount: number;
  /** ماندهٔ همین قسط پس از وصول‌های جزئی */
  remaining: number;
  /** جمع وصول ثبت‌شدهٔ همین قسط */
  received: number;
  /** قسط قبلیِ تأییدشده (بدون تاریخ و رسید) */
  previous: boolean;
  status: InstallmentStatus;
}

/** جدول اقساط وام — «لیست اقساط» برای عضو و حسابدار (پرداخت چندنوبتی هم جمع می‌شود) */
export function installmentSchedule(
  loan: Loan,
  today: ISODate = todayISO(),
  receipts: InstallmentReceipt[] = [],
): InstallmentRow[] {
  const t = isoToJalali(today);
  const rows: InstallmentRow[] = [];
  const planned = isLoanPlanned(loan);
  for (const { n, due, amount, remaining, received, previous } of installmentStates(loan, receipts)) {
    if (!due) continue;
    const cmp = compareYearMonth(due.jy, due.jm, t.jy, t.jm);
    const isPast = cmp < 0 || (cmp === 0 && due.jd <= t.jd);
    rows.push({
      n,
      due,
      amount,
      remaining,
      received,
      previous,
      status: remaining <= 0 ? 'paid' : isPast && !planned ? 'due' : 'upcoming',
    });
  }
  return rows;
}

/* ============================================================
 * موجودی ماه بعد (شیت «۰۵») و پول همین ماه (شیت «۰۹»)
 * قاعدهٔ ضد دوباره‌شماری: ماندهٔ اعلامی حساب مبنای ثابت است؛
 * واریزی/اقساط/وامِ ماه دوباره به آن اضافه نمی‌شود.
 * ============================================================ */

export interface FundBalanceReport {
  /** پول در حساب‌ها (اعلامی) — مبنای ثابت */
  announcedBalance: number;
  /** اقساط باقی‌مانده نزد مردم (مانده تا پایان اقساط) */
  remainingInstallmentsTotal: number;
  /** سود کل قراردادهای وام */
  totalProfitContracts: number;
  /** سود متناظر اقساط پرداخت‌شدهٔ اعلامی */
  paidProfitPortionTotal: number;
  /** اصل طلبِ هنوز بازپرداخت‌نشده */
  unpaidPrincipalTotal: number;
  /** جمع هزینه‌های ثبت‌شده */
  expensesTotal: number;
  /** حساب + اصل طلب − هزینهٔ جدید */
  balancePlusReceivables: number;
  /** موجودی خالص = ماندهٔ اعلامی − هزینه‌ها (آنچه اکنون واقعاً نزد صندوق است؛ بدون طلب‌های وصول‌نشده) */
  netBalance: number;
  /** موجودی ناخالص = موجودی خالص + ماندهٔ اقساط وصول‌نشده (طلبکاری وام‌ها که بعداً وصول و حساب می‌شود) */
  grossBalance: number;
  /** حساب احتمالی اگر همهٔ اقساط مانده برسند (برآورد) */
  accountIfAllRemainingArrive: number;
  /** برنامهٔ ماه بعد: واریز اعضا (انتظار) */
  nextMonthDepositsExpected: number;
  /** برنامهٔ ماه بعد: اقساط سررسید ماه بعد */
  nextMonthInstallmentsDue: number;
  /** هزینهٔ برنامه‌ایِ ثبت‌نشده (خانهٔ زرد شیت ۰۵) */
  plannedExpenseNextMonth: number;
  /** قسط ماهانهٔ وام صندوق در ماه بعد (0 اگر خارج از بازه باشد) */
  fundLoanInstallmentNextMonth: number;
/** باقیماندهٔ کل اقساط وام صندوق (بدهی صندوق) */
  fundLoanRemainingTotal: number;
  /** پول احتمالیِ آخر ماه بعد (برآورد — پس از کسر هزینهٔ برنامه‌ای و اقساط وام صندوق) */
  nextMonthExpectedEnd: number;
}

/** شیت ۰۳ اکسل: فقط ۱۸ عضو اولیه پایهٔ آبان ۱۴۰۵ دارند؛ واریز عضو تازه (N019 به بعد) از صفر جمع می‌شود */
const FOUNDING_MEMBERS = 18;
export function defaultMemberBase(code: string, shares: number, perShare: number): number {
  return Number(code.replace(/\D/g, '')) <= FOUNDING_MEMBERS ? shares * perShare : 0;
}

/** ماندهٔ پایهٔ عضو؛ صفر یعنی عضو تازهٔ بدون پایه */
export function memberBase(settings: AppData['settings'], member: Member): number {
  return member.baseUntilAban >= 0 ? member.baseUntilAban : defaultMemberBase(member.code, member.shares, settings.basePerShareUntilAban1405);
}

/** جمع واریزی واقعی یک عضو = پایه + همهٔ واریزهای تأییدشده، بدون محدودیت تاریخ */
export function memberTotalDeposits(data: AppData, member: Member): number {
  const base = memberBase(data.settings, member);
  return base + data.payments.reduce((s, p) => (p.memberId === member.id && p.review === 'confirmed' ? s + p.amount : s), 0);
}

/**
 * بررسی یک وصول پیش از ثبت: error جلوی ثبت را می‌گیرد؛ warnings فقط نشان داده می‌شوند و داده بی‌اجازه عوض نمی‌شود.
 * pickedName = نامی که کاربر جدا از کد وام انتخاب کرده (برای هشدار ناسازگاری).
 */
export function checkInstallmentReceipt(
  data: AppData,
  input: { loanId: string; installmentNo?: number | null; date: ISODate | null; amount: number; trackingNumber: string | null },
  editingId?: string,
  pickedName?: string | null,
): { error: string | null; warnings: string[] } {
  const fail = (error: string) => ({ error, warnings: [] });
  const loan = data.loans.find((l) => l.id === input.loanId);
  if (!loan) return fail('انتخاب وام لازم است.');
  if (isLoanPlanned(loan)) return fail('این وام هنوز پرداخت نشده است؛ اول «پرداخت شد» را برای خود وام ثبت کنید.');
  if (!(input.amount > 0)) return fail('مبلغ وصول را درست وارد کنید.');
  if (!input.date) return fail('تاریخ واقعی پرداخت لازم است.');
  if (input.date > todayISO()) return fail('تاریخ پرداخت نمی‌تواند در آینده باشد.');
  const n = input.installmentNo ?? 0;
  if (!Number.isInteger(n) || n < 1 || n > loan.installments) return fail(`شمارهٔ قسط باید بین ۱ تا ${loan.installments} باشد.`);

  const others = data.installmentReceipts.filter((r) => r.id !== editingId);
  const warnings: string[] = [];
  if (pickedName && pickedName !== loan.borrowerName) warnings.push(`نام و کد ناسازگارند: ${loan.id} به نام «${loan.borrowerName}» است، نه «${pickedName}».`);
  if (n <= confirmedPreviousCount(loan)) warnings.push('این قسط جزو «اقساط قبلی تأییدشده» است و قبلاً پرداخت‌شده حساب شده.');
  const amount = installmentAmount(loan, n);
  const already = others.filter((r) => r.loanId === loan.id && r.installmentNo === n).reduce((s, r) => s + r.amount, 0);
  if (already > 0) warnings.push(`برای همین قسط قبلاً ${already.toLocaleString('en-US')} ریال ثبت شده است؛ تکراری نباشد.`);
  if (already + input.amount > amount) warnings.push(`جمع وصول از مبلغ قسط (${amount.toLocaleString('en-US')} ریال) بیشتر می‌شود.`);
  if (input.trackingNumber && others.some((r) => r.trackingNumber === input.trackingNumber)) warnings.push('این شمارهٔ رسید قبلاً برای وصول دیگری ثبت شده است.');
  if (data.settings.bankBaseDate && input.date > data.settings.bankBaseDate && !input.trackingNumber) {
    warnings.push('بدون شمارهٔ رسید یا عکس فیش، این وصول طلب را کم می‌کند ولی به نقدِ تأییدشده اضافه نمی‌شود.');
  }
  return { error: null, warnings };
}

/** آیا وصول قسط سند دارد؟ (شناسهٔ رسید یا عکس فیش) — فقط این‌ها ورودیِ تأییدشدهٔ بانک‌اند */
export function isVerifiedReceipt(r: InstallmentReceipt): boolean {
  return !!r.trackingNumber || !!r.receiptImage;
}

export interface FundPosition {
  /** ماندهٔ اعلامی بانک در تاریخ مبنا */
  bankBase: number;
  bankBaseDate: ISODate | null;
  depositsAfterBase: number;
  installmentsAfterBase: number;
  expensesAfterBase: number;
  loansPaidAfterBase: number;
  /** وجه نقد داخل حساب */
  cash: number;
  /** طلب قراردادی اقساط (نقد نیست؛ بدون وام‌های برنامه‌ریزی‌شده) */
  receivables: number;
  /** دارایی محاسباتی = نقد + طلب */
  assets: number;
  /** جمع واریزی واقعی اعضای فعال */
  totalDeposits: number;
  totalShares: number;
  activeMembers: number;
  /** دارایی − واریزی‌ها */
  surplus: number;
  /** سود محاسباتی هر سهم (گردشده به ریال) */
  profitPerShare: number;
  plannedLoanCount: number;
  plannedLoanPrincipal: number;
  /** ردیف‌هایی که به‌خاطر نبود تاریخ/سند در نقد نیامده‌اند و باید تکمیل شوند */
  skipped: { deposits: number; receipts: number; expenses: number };
}

/**
 * موجودی و سود سهم — منبع واحد همهٔ صفحه‌ها (شیت «۰۹-موجودی حساب»):
 * نقد = ماندهٔ بانک در تاریخ مبنا + ورودی‌های تأییدشدهٔ بعد از آن − هزینه‌های بعد از آن − اصل وام‌های واقعاً پرداخت‌شدهٔ بعد از آن.
 * سود محاسباتی هر سهم = (نقد + طلب اقساط − کل واریزی واقعی اعضا) ÷ تعداد سهم فعال.
 * بدون تاریخ مبنا، ماندهٔ دستی همان نقد است و هیچ گردشی به آن اضافه نمی‌شود.
 */
export function fundPosition(data: AppData, today: ISODate = todayISO()): FundPosition {
  const { settings } = data;
  const base = settings.bankBaseDate ?? null;
  // مثل خانه‌های L5 تا L8 شیت ۰۹: فقط «بعد از تاریخ مبنا»؛ سقف تاریخ ندارد
  const inRange = (d: ISODate | null) => !!base && !!d && d > base;
  const skipped = { deposits: 0, receipts: 0, expenses: 0 };
  let depositsAfterBase = 0;
  let installmentsAfterBase = 0;
  let expensesAfterBase = 0;
  let loansPaidAfterBase = 0;
  if (base) {
    const bj = isoToJalali(base);
    for (const p of data.payments) {
      if (p.review !== 'confirmed') continue;
      if (inRange(p.depositDate)) depositsAfterBase += p.amount;
      // فقط ماه‌های بعد از ماهِ مبنا مشکوک‌اند؛ ماه‌های قبل در ماندهٔ مبنا لحاظ شده‌اند
      else if (!p.depositDate && compareYearMonth(p.year, p.month, bj.jy, bj.jm) > 0) skipped.deposits += 1;
    }
    for (const r of data.installmentReceipts) {
      if (r.date && !inRange(r.date)) continue;
      if (r.date && isVerifiedReceipt(r)) installmentsAfterBase += r.amount;
      else skipped.receipts += 1;
    }
    for (const e of data.expenses) {
      if (inRange(e.date)) expensesAfterBase += e.amount;
      else if (!e.date) skipped.expenses += 1;
    }
    for (const l of data.loans) if (!isLoanPlanned(l) && inRange(l.disbursedAt)) loansPaidAfterBase += l.principal;
  }
  const active = data.members.filter((m) => m.status === 'active');
  const totalShares = active.reduce((s, m) => s + m.shares, 0);
  const totalDeposits = active.reduce((s, m) => s + memberTotalDeposits(data, m), 0);
  const openLoans = data.loans.filter((l) => (l.status ?? 'active') === 'active');
  const planned = openLoans.filter(isLoanPlanned);
  const receivables = openLoans.reduce((s, l) => (isLoanPlanned(l) ? s : s + loanRemainingAmount(l, data.installmentReceipts)), 0);
  const cash = settings.announcedAccountBalance + depositsAfterBase + installmentsAfterBase - expensesAfterBase - loansPaidAfterBase;
  const assets = cash + receivables;
  const surplus = assets - totalDeposits;
  return {
    bankBase: settings.announcedAccountBalance,
    bankBaseDate: base,
    depositsAfterBase,
    installmentsAfterBase,
    expensesAfterBase,
    loansPaidAfterBase,
    cash,
    receivables,
    assets,
    totalDeposits,
    totalShares,
    activeMembers: active.length,
    surplus,
    profitPerShare: totalShares > 0 ? Math.round(surplus / totalShares) : 0,
    plannedLoanCount: planned.length,
    plannedLoanPrincipal: planned.reduce((s, l) => s + l.principal, 0),
    skipped,
  };
}

/** سود محاسباتی n سهم — گردکردن فقط یک‌بار و در پایان، تا خطای ریالی چندبرابر نشود */
export function profitOfShares(surplus: number, totalShares: number, shares: number): number {
  return totalShares > 0 ? Math.round((surplus * shares) / totalShares) : 0;
}

/** درصد سود روی پول واریزی = سود ÷ واریزی × ۱۰۰؛ بدون واریزی = null */
export function profitPercent(profit: number, deposits: number): number | null {
  return deposits > 0 ? (profit / deposits) * 100 : null;
}

/**
 * ماه پیش‌فرض «مقرر هر سهم» (خانهٔ H4 شیت ۰۹): آخرین ماهی که همهٔ اعضای فعال واریز تأییدشده دارند، و دست‌کم آذر ۱۴۰۵.
 * ماهی که هنوز همه واریز نکرده‌اند به «کل محاسباتی هر سهم» اضافه نمی‌شود.
 */
export function defaultShareMonth(data: AppData, today: ISODate = todayISO()): { y: number; m: number } {
  const t = isoToJalali(today);
  let best = { y: ERA_START.year as number, m: ERA_START.month as number };
  for (let k = ERA_START.year * 12 + ERA_START.month - 1; k <= t.jy * 12 + t.jm - 1; k += 1) {
    const y = Math.floor(k / 12);
    const m = (k % 12) + 1;
    const active = data.members.filter((mm) => mm.status === 'active' && mm.shares > 0);
    if (active.length === 0 || !active.every((mm) => paidOfMember(data.payments, mm.id, y, m) > 0)) break;
    best = { y, m };
  }
  return best;
}

/**
 * وضعیت «هر سهم» تا ماه انتخابی — منبع واحد کارت موجودی و گزارش اعضا.
 * - contrib = مبلغ «مقرر» تجمعی هر سهم تا ماه انتخابی (واریزی واقعی نیست)
 * - netProfit = سود محاسباتی هر سهم؛ به ماه انتخابی وابسته نیست
 * - value = مقرر + سود (خانهٔ F9 شیت ۰۹)
 */
export function perSharePosition(data: AppData, year: number, month: number, today: ISODate = todayISO()) {
  const p = fundPosition(data, today);
  const contrib = scheduledPerShareThrough(data.settings, year, month);
  return { totalShares: p.totalShares, activeMembers: p.activeMembers, surplus: p.surplus, contrib, netProfit: p.profitPerShare, value: contrib + p.profitPerShare };
}

/** کل سود قراردادی همهٔ وام‌های پرداخت‌شده (خانهٔ D7 شیت ۰۹) */
export function contractualProfitOf(data: AppData): number {
  return data.loans.reduce((s, l) => (isLoanPlanned(l) ? s : s + l.profit), 0);
}

/** خلاصهٔ کل صندوق برای اعضا (بدون نام یا جزئیات هیچ عضوی) */
export function fundSummaryOf(data: AppData, today: ISODate = todayISO()): FundSummary {
  const p = fundPosition(data, today);
  return {
    totalShares: p.totalShares,
    activeMembers: p.activeMembers,
    value: p.totalShares > 0 ? Math.round(p.assets / p.totalShares) : 0,
    surplus: p.surplus,
    contractualProfit: contractualProfitOf(data),
    asOf: today,
  };
}

/** «هر سهم» برای عضو: همان فرمول perSharePosition، با خلاصهٔ صندوق به‌جای کل داده */
export function perSharePositionFromSummary(summary: FundSummary | null | undefined, settings: FundSettings, year: number, month: number) {
  const contrib = scheduledPerShareThrough(settings, year, month);
  const totalShares = summary?.totalShares ?? 0;
  const surplus = summary?.surplus ?? 0;
  const netProfit = profitOfShares(surplus, totalShares, 1);
  return { totalShares, activeMembers: summary?.activeMembers ?? 0, surplus, contrib, netProfit, value: contrib + netProfit };
}

export function fundBalanceReport(data: AppData, year: number, month: number, today: ISODate = todayISO()): FundBalanceReport {
  const loans = loanReport(data, year, month, today);
  const position = fundPosition(data, today);
  const announcedBalance = position.cash;
  const expensesTotal = data.expenses.reduce((s, e) => s + e.amount, 0);
  // با تاریخ مبنا، هزینه یک‌بار از نقد کم شده و دوباره کم نمی‌شود
  const expensesOutside = position.bankBaseDate ? 0 : expensesTotal;
  const paidOut = data.loans.filter((l) => !isLoanPlanned(l));

  const unpaidPrincipalTotal = paidOut.reduce((s, l) => s + loanSchedule(l, year, month, today).unpaidPrincipal, 0);
  const paidProfitPortionTotal = paidOut.reduce((s, l) => s + loanSchedule(l, year, month, today).paidProfitPortion, 0);

  // ماه بعد (شمسی)
  const nm = addJalaliMonths({ jy: year, jm: month, jd: 1 }, 1);
  const nextMonthDue = paidOut.reduce((s, l) => s + loanSchedule(l, nm.jy, nm.jm, today).dueInMonth, 0);
  const nextMonthShares = data.members.filter((m) => memberActiveInMonth(m, nm.jy, nm.jm)).reduce((s, m) => s + m.shares, 0);
  const nextMonthDepositsExpected = nextMonthShares * rateOf(data.settings, nm.jy, nm.jm);
  const plannedExpenseNextMonth = data.settings.plannedExpenseNextMonth;
  const fundLoanInstallmentNextMonth = fundLoanDueInMonth(data.settings, nm.jy, nm.jm);

  return {
    announcedBalance,
    remainingInstallmentsTotal: loans.remainingTotal,
    // سود کل قراردادهای وام‌ها (وامِ داده‌شدهٔ صندوق جدا حساب نمی‌شود — همان وام ۱۹ است)
    totalProfitContracts: paidOut.reduce((s, l) => s + l.profit, 0),
    paidProfitPortionTotal,
    unpaidPrincipalTotal,
    expensesTotal,
    balancePlusReceivables: announcedBalance + unpaidPrincipalTotal - expensesOutside,
    netBalance: announcedBalance - expensesOutside,
    grossBalance: announcedBalance - expensesOutside + loans.remainingTotal,
    accountIfAllRemainingArrive: announcedBalance + loans.remainingTotal - expensesOutside,
    nextMonthDepositsExpected,
    nextMonthInstallmentsDue: nextMonthDue,
    plannedExpenseNextMonth,
    fundLoanInstallmentNextMonth,
    fundLoanRemainingTotal: fundLoanRemainingTotal(data.settings),
    // مانده − هزینه‌ها + واریز اعضا + اقساط سررسید − هزینهٔ برنامه‌ای (بدهی صندوق حذف شده؛ قسط‌ها را مدیر دستی ثبت می‌کند)
    nextMonthExpectedEnd: announcedBalance - expensesOutside + nextMonthDepositsExpected + nextMonthDue - plannedExpenseNextMonth,
  };
}

export interface CashThisMonthReport {
  /** ماندهٔ اعلامی حساب — مبنای ثابت (ریز ماه دوباره اضافه نمی‌شود) */
  announcedBalance: number;
  /** واریزی ثبت‌شدهٔ اعضا در ماه (فقط اطلاعات) */
  depositsThisMonth: number;
  /** در انتظار تأیید همان ماه (اطلاعات) */
  depositsPendingThisMonth: number;
  /** وصول واقعی اقساط با فیش تاریخ‌دار؛ null = «ثبت نشده» */
  collectedWithReceipt: number | null;
  /** وام‌های پرداختی همین ماه (تاریخ واریز در همین ماه) */
  loansDisbursedThisMonth: number;
  /** اقساط سررسید همین ماه (نه وصول واقعی) — جمع K شیت ۰۹ اکسل */
  installmentsDueThisMonth: number;
  /** هزینه‌های ثبت‌شدهٔ خارج از ماندهٔ اعلامی (همهٔ هزینه‌های شیت ۰۸ — طبق فرمول اکسل) */
  expensesTotal: number;
  /** اصل طلبِ هنوز بازپرداخت‌نشده (جدا از نقد) */
  unpaidPrincipalTotal: number;
  /** حساب + اصل طلب − هزینه جدید */
  balancePlusReceivables: number;
  /** کل اقساط باقی‌مانده تا پایان قراردادها (برآورد وصول) */
  remainingInstallmentsTotal: number;
  /** حساب احتمالی اگر همهٔ اقساط مانده برسند (برآورد؛ نقد امروز نیست) */
  accountIfAllRemainingArrive: number;
}

/* ------------------------- تطبیق حساب (مغایرت‌گیری) ------------------------- */

export interface CashReconciliation {
  /** ماندهٔ پایهٔ اعضا (سرمایهٔ اولیهٔ ثبت‌شده) */
  openingFromMembers: number;
  /** واریزی‌های تأییدشده از ابتدا */
  depositsConfirmed: number;
  /** وصول اقساط با فیش تاریخ‌دار از ابتدا (اطلاعاتی — نقد واقعی) */
  collectedWithReceipt: number;
  /** سودِ اقساط پرداخت‌شده تا امروز (اقلام اعلامی) — طبق مدل «دارایی صندوق» تنها رشد مانده */
  profitPortionPaid: number;
  /** هزینه‌های ثبت‌شده */
  expenses: number;
  /** اقساط بانکِ پرداخت‌شده (طبق فهرست/ماه‌های پرداختی) */
  bankPaid: number;
  /** ماندهٔ محاسبه‌شده (مدل دارایی صندوق) = پایه + واریزی‌ها + سود اقساط − هزینه‌ها − اقساط بانک */
  computed: number;
  /** ماندهٔ اعلامی شما */
  announced: number;
  /** مغایرت = اعلامی − محاسبه‌شده */
  diff: number;
}

/**
 * «تطبیق حساب»: ماندهٔ اعلامی شما در برابر ماندهٔ محاسبه‌شده — طبق انتخاب صاحب صندوق، **مدل «دارایی صندوق»**:
 * وام‌های داده‌شده جز دارایی‌اند و از مانده کم نمی‌شوند؛ اصل قسط‌های برگشتی فقط تبدیل دارایی
 * (طلب ← نقد) است و تنها **سودِ اقساط پرداخت‌شده** به مانده اضافه می‌شود.
 * = پایه + واریزی‌های تأییدشده + سودِ اقساط − هزینه‌ها − اقساط بانکِ پرداخت‌شده.
 * تفاوت غیر صفر می‌تواند از موارد خارج از برنامه (ماندهٔ اولیهٔ بانک، تسویه‌های نقدی ثبت‌نشده و…) باشد.
 */
export function cashReconciliation(data: AppData, today: ISODate = todayISO()): CashReconciliation {
  const openingFromMembers = data.members.reduce((sum, m) => {
    return sum + memberBase(data.settings, m);
  }, 0);
  const depositsConfirmed = data.payments.filter((p) => (p.review ?? 'confirmed') === 'confirmed').reduce((sum, p) => sum + p.amount, 0);
  const collectedWithReceipt = data.installmentReceipts.reduce((sum, r) => sum + r.amount, 0);
  // طبق مدل «دارایی صندوق»: تنها سودِ اقساط پرداخت‌شده (اقلام اعلامی) رشد مانده است؛
  // اصل قسط‌های برگشتی تبدیل دارایی (طلب ← نقد) است و دوباره حساب نمی‌شود.
  const profitPortionPaid = data.loans.filter((l) => !isLoanPlanned(l)).reduce((sum, l) => {
    const perProfit = l.installments > 0 ? l.profit / l.installments : 0;
    return sum + l.paidInstallments * perProfit;
  }, 0);
  const expenses = data.expenses.reduce((sum, e) => sum + e.amount, 0);
  // اقساط بانکِ پرداخت‌شده = جمعِ قسط‌های علامت‌خورده (فهرست) + ماه‌های پرداختیِ بدون ردیف
  let bankPaid = 0;
  {
    const n = data.settings.fundLoanMonths;
    const list = data.settings.fundLoanInstallments ?? [];
    for (let k = 0; k < n; k += 1) {
      const entry = list[k];
      const due = entry ? entry.amount : data.settings.fundLoanMonthlyInstallment;
      const paid = entry ? entry.paid : k < data.settings.fundLoanPaidMonths;
      if (paid && due > 0) bankPaid += due;
    }
  }
  const computed = openingFromMembers + depositsConfirmed + profitPortionPaid - expenses - bankPaid;
  const announced = fundPosition(data, today).cash;
  return {
    openingFromMembers,
    depositsConfirmed,
    collectedWithReceipt,
    profitPortionPaid,
    expenses,
    bankPaid,
    computed,
    announced,
    diff: announced - computed,
  };
}

export function cashThisMonthReport(data: AppData, year: number, month: number, today: ISODate = todayISO()): CashThisMonthReport {
  const monthly = monthlyReport(data, year, month, today);
  const loans = loanReport(data, year, month, today);
  const balance = fundBalanceReport(data, year, month, today);

  const loansDisbursedThisMonth = data.loans
    .filter((l) => l.disbursedAt && !isLoanPlanned(l) && inJalaliMonth(l.disbursedAt, year, month))
    .reduce((s, l) => s + l.principal, 0);
  // طبق شیت ۰۹ اکسل (F6): همهٔ هزینه‌های ثبت‌شده، خارج از ماندهٔ اعلامی
  const expensesTotal = data.expenses.reduce((s, e) => s + e.amount, 0);

  return {
    announcedBalance: balance.announcedBalance,
    depositsThisMonth: monthly.totalPaid,
    depositsPendingThisMonth: monthly.totalPending,
    collectedWithReceipt: loans.collectedThisMonth,
    loansDisbursedThisMonth,
    installmentsDueThisMonth: loans.dueInMonthTotal,
    expensesTotal,
    unpaidPrincipalTotal: balance.unpaidPrincipalTotal,
    balancePlusReceivables: balance.balancePlusReceivables,
    remainingInstallmentsTotal: balance.remainingInstallmentsTotal,
    accountIfAllRemainingArrive: balance.accountIfAllRemainingArrive,
  };
}

export interface OverdueRow {
  loan: Loan;
  installment: InstallmentState;
  /** روزهای گذشته از سررسید */
  daysLate: number;
}

/** همهٔ قسط‌های معوق وام‌ها در یک فهرست جدا — قدیمی‌ترین سررسید اول */
export function overdueList(report: Pick<LoanReport, 'rows'>, today: ISODate): OverdueRow[] {
  const at = (iso: ISODate) => Date.parse(`${iso}T00:00:00Z`);
  return report.rows
    .flatMap(({ loan, schedule }) =>
      schedule.overdueRows.map((installment) => ({
        loan,
        installment,
        daysLate: installment.due ? Math.max(0, Math.round((at(today) - at(jalaliToISO(installment.due))) / 86_400_000)) : 0,
      })),
    )
    .sort((a, b) => b.daysLate - a.daysLate || a.loan.id.localeCompare(b.loan.id));
}
