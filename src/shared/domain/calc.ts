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
import { addJalaliMonths, isoToJalali, jalaliMonthDays, todayISO, type ISODate } from '@/shared/utils/jalali';

/** شروع دورهٔ واریز ماهانه: آذر ۱۴۰۵ */
export const ERA_START = { year: 1405, month: 9 } as const;

/** پایان دورهٔ پایه: آبان ۱۴۰۵ */
export const BASE_CUTOFF = { year: 1405, month: 8 } as const;

export type DueStatus = 'future' | 'paid' | 'partial' | 'awaiting' | 'review' | 'overdue';

export const DUE_STATUS_LABELS: Record<DueStatus, string> = {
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

/** مبلغ مقرر عضو در یک ماه */
export function dueOfMember(settings: AppData['settings'], member: Member, year: number, month: number): number {
  if (!isMonthlyEra(year, month)) return 0;
  return member.shares * settings.monthlyRatePerShare;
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
}): DueStatus {
  const { due, confirmedPaid, pendingPaid, year, month, today } = args;
  const t = isoToJalali(today);
  if (compareYearMonth(year, month, t.jy, t.jm) > 0) return 'future';
  if (due <= 0) return 'future';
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
    const shortage = shortageOf(due, paid);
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
      status: dueStatusFor({ due, confirmedPaid: paid, pendingPaid: pending, year, month, today }),
    });
  }

  return {
    year,
    month,
    ratePerShare: data.settings.monthlyRatePerShare,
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

  const baseUntilAban =
    member.baseUntilAban > 0 ? member.baseUntilAban : member.shares * data.settings.basePerShareUntilAban1405;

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
    const status = dueStatusFor({ due, confirmedPaid: paid, pendingPaid: pending, year: y, month: m, today });
    const profitForfeited = isProfitForfeited(data, member, y, m, today);
    rows.push({
      year: y,
      month: m,
      due,
      paid,
      pending,
      shortage: status === 'future' ? null : shortageOf(due, paid),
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
  const collectedProfitTotal = data.loans.reduce((s, l) => s + loanSchedule(l, year, month, today).paidProfitPortion, 0);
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
    ratePerShare: data.settings.monthlyRatePerShare,
    selectedYear: year,
    selectedMonth: month,
    selectedDue,
    selectedPaid,
    selectedPending,
    selectedShortage: shortageOf(selectedDue, selectedPaid),
    selectedStatus: dueStatusFor({
      due: selectedDue,
      confirmedPaid: selectedPaid,
      pendingPaid: selectedPending,
      year,
      month,
      today,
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

/** مبلغ هر قسط = (اصل + سود) ÷ تعداد اقساط */
export function loanInstallment(loan: Loan): number {
  return loan.installments > 0 ? (loan.principal + loan.profit) / loan.installments : 0;
}

/**
 * شمار اقساطِ پوشش‌داده‌شده — پرداخت چندنوبتی (چند رسید/فیش در یک ماه) هم جمع می‌شود
 * و هر وقت جمع رسیدها از مبلغ قسط بگذرد، آن قسط پرداخت‌شده حساب می‌شود.
 */
/** وام‌هایی که شمار اقساطشان از قبل با فیش‌ها به‌روز شده (خروجی withReceiptPaidCounts) — فیش دوباره شمرده نمی‌شود */
const receiptDerivedLoans = new WeakSet<Loan>();
/** پایهٔ محاسبهٔ طلب: شمار دستی اولیه و جمع واقعی فیش‌های همان وام (پرداخت کمتر از قسط هم کم می‌کند) */
const receiptBasis = new WeakMap<Loan, { manual: number; receiptTotal: number }>();

/**
 * طلب باقی‌مانده (اصل + سود) یک وام.
 * برای وام‌های با فیش: همهٔ قسط‌های مانده منهای جمع واقعی فیش‌ها (هر پرداخت، حتی کمتر از قسط، طلب را کم می‌کند).
 * برای داده‌های خام بدون فیش: شمار قسط‌های مانده × مبلغ قسط.
 */
export function loanRemainingAmount(loan: Loan): number {
  const inst = loanInstallment(loan);
  const basis = receiptBasis.get(loan);
  if (!basis) return Math.max(0, loan.installments - loan.paidInstallments) * inst;
  const owed = Math.max(0, loan.installments - basis.manual) * inst;
  return Math.max(0, owed - basis.receiptTotal);
}

export function effectivePaidInstallments(loan: Loan, receipts: InstallmentReceipt[]): number {
  if (receiptDerivedLoans.has(loan)) return loan.paidInstallments;
  const installment = loanInstallment(loan);
  if (installment <= 0) return loan.paidInstallments;
  const total = receipts.filter((rc) => rc.loanId === loan.id).reduce((s, rc) => s + rc.amount, 0);
  // شمار دستی قبلی + هر قسطی که فیش‌هایش کامل شده (فیش‌ها روی شمار دستی اضافه می‌شوند، جایگزین آن نمی‌شوند)
  return Math.min(loan.installments, loan.paidInstallments + Math.floor(total / installment));
}

/**
 * نمای یکدست برای همهٔ صفحه‌ها و گزارش‌ها: شمار اقساط پرداخت‌شدهٔ هر وام از روی فیش‌ها هم به‌روز می‌شود
 * (هر فیشی که جمعش از مبلغ قسط بگذرد، قسط را «پرداخت‌شده» می‌کند). داده‌های ذخیره‌شده دست‌نخورده می‌ماند.
 */
export function withReceiptPaidCounts(data: AppData): AppData {
  if (data.installmentReceipts.length === 0) return data;
  return {
    ...data,
    loans: data.loans.map((loan) => {
      const eff = effectivePaidInstallments(loan, data.installmentReceipts);
      const receiptTotal = data.installmentReceipts
        .filter((rc) => rc.loanId === loan.id)
        .reduce((s, rc) => s + rc.amount, 0);
      const derived: Loan = { ...loan, paidInstallments: eff };
      receiptDerivedLoans.add(derived);
      receiptBasis.set(derived, { manual: loan.paidInstallments, receiptTotal });
      return derived;
    }),
  };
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
  const paidCount = effectivePaidInstallments(loan, receipts);
  const t = isoToJalali(today);
  let penalty = 0;
  for (let n = paidCount + 1; n <= loan.installments; n += 1) {
    const due = installmentDueJalali(loan, n);
    if (!due) continue;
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
  /** معوق تا روز بررسی ماه گزارش (اقساط سررسیدگذشتهٔ فراتر از شمار اعلامی) */
  overdueAmount: number;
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

  const remainingCount = Math.max(0, loan.installments - loan.paidInstallments);
  const remainingTotal = loanRemainingAmount(loan);
  // سهم اصل از طلب باقی‌مانده (با همان نسبت اصل به کل قسط)
  const unpaidPrincipal = installment > 0 ? remainingTotal * (perPrincipal / installment) : 0;
  const paidProfitPortion = loan.paidInstallments * perProfit;

  // روز بررسی ماه گزارش (همان «روز بررسی» شیت اکسل)
  const t = isoToJalali(today);
  const cmp = compareYearMonth(year, month, t.jy, t.jm);
  const reviewDay = cmp < 0 ? jalaliMonthDays(year, month) : cmp === 0 ? t.jd : 0;

  let dueCountUpToReview = 0;
  let dueInMonth = 0;
  let lastDue: LoanScheduleSummary['lastDue'] = null;
  for (let n = 1; n <= loan.installments; n += 1) {
    const due = installmentDueJalali(loan, n);
    if (!due) continue;
    lastDue = due;
    const dueCmp = compareYearMonth(due.jy, due.jm, year, month);
    if (dueCmp === 0) dueInMonth += installment;
    // قاعده: قسطی که امروز سررسید شده، تا فردا معوق نیست؛ از روز بعد معوق است
    if (dueCmp < 0 || (dueCmp === 0 && (cmp < 0 || (cmp === 0 && due.jd < reviewDay)))) {
      dueCountUpToReview += 1;
    }
  }

  const overdueAmount = Math.max(0, Math.min(loan.installments, dueCountUpToReview) - loan.paidInstallments) * installment;

  return {
    installment,
    remainingTotal,
    unpaidPrincipal,
    paidProfitPortion,
    overdueAmount,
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
  const rows: LoanReportRow[] = data.loans.filter((l) => (l.status ?? 'active') === 'active').map((loan) => {
    const collected = monthReceipts(data.installmentReceipts, loan.id, year, month);
    return {
      loan,
      schedule: loanSchedule(loan, year, month, today),
      collectedWithReceipt: collected.total > 0 ? collected.total : null,
      collectedDate: collected.dates[0] ?? null,
      penalty: loanPenalty(loan, data.settings.latePenaltyRialPerMonth, today, data.installmentReceipts),
    };
  });

  const sum = (f: (r: LoanReportRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const collectedThisMonth = data.installmentReceipts
    .filter((rc) => rc.date && inJalaliMonth(rc.date, year, month))
    .reduce((s, rc) => s + rc.amount, 0);

  // وامِ داده‌شدهٔ صندوق جدا جمع نمی‌شود: همان وام ۱۹ است و خودش در ردیف‌های وام‌ها شمرده شده (جلوگیری از دوبارهٔ شمارش)
  return {
    rows,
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
  if (loan.paidInstallments >= loan.installments) return 'settled';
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
      const shortage = shortageOf(due, paid);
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
  const remainingCount = Math.max(0, loan.installments - loan.paidInstallments);
  const perPrincipal = loan.installments > 0 ? loan.principal / loan.installments : 0;
  const perProfit = loan.installments > 0 ? loan.profit / loan.installments : 0;
  const unpaidPrincipal = Math.round(remainingCount * perPrincipal);
  const remainingProfit = Math.round(remainingCount * perProfit);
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
  status: InstallmentStatus;
}

/** جدول اقساط وام — «لیست اقساط» برای عضو و حسابدار (پرداخت چندنوبتی هم جمع می‌شود) */
export function installmentSchedule(
  loan: Loan,
  today: ISODate = todayISO(),
  receipts: InstallmentReceipt[] = [],
): InstallmentRow[] {
  const amount = loanInstallment(loan);
  const paidCount = effectivePaidInstallments(loan, receipts);
  const t = isoToJalali(today);
  const rows: InstallmentRow[] = [];
  for (let n = 1; n <= loan.installments; n += 1) {
    const due = installmentDueJalali(loan, n);
    if (!due) continue;
    const cmp = compareYearMonth(due.jy, due.jm, t.jy, t.jm);
    const isPast = cmp < 0 || (cmp === 0 && due.jd <= t.jd);
    rows.push({
      n,
      due,
      amount,
      status: n <= paidCount ? 'paid' : isPast ? 'due' : 'upcoming',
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

/**
 * وضعیت «هر سهم» تا ماه انتخابی — منبع واحد برای کارت موجودی و گزارش اعضا.
 * - واریزی هر سهم = پایه + ماهانه × (۱ + ماه‌های پس از آذر)  (آذر = صفر)
 * - ارزش هر سهم = (موجودی حساب + طلب اقساط باقی‌مانده) ÷ کل سهم‌ها — بدون کسر هزینه‌ها
 * - سود هر سهم = ارزش هر سهم − واریزی هر سهم
 */
export function perSharePosition(data: AppData, year: number, month: number, today: ISODate = todayISO()) {
  const report = fundBalanceReport(data, ERA_START.year, ERA_START.month, today);
  const totalShares = data.members.reduce((s, m) => s + m.shares, 0);
  const activeMembers = data.members.filter((m) => m.status === 'active').length;
  const monthsSinceAzar = Math.max(0, year * 12 + month - (ERA_START.year * 12 + ERA_START.month));
  const contrib = data.settings.basePerShareUntilAban1405 + data.settings.monthlyRatePerShare * (1 + monthsSinceAzar);
  const value = totalShares > 0 ? Math.round((report.announcedBalance + report.remainingInstallmentsTotal) / totalShares) : 0;
  const netProfit = value - contrib;
  return { totalShares, activeMembers, contrib, value, netProfit };
}

/** خلاصهٔ کل صندوق برای اعضا (بدون نام یا جزئیات هیچ عضوی) */
export function fundSummaryOf(data: AppData, today: ISODate = todayISO()): FundSummary {
  const p = perSharePosition(data, ERA_START.year, ERA_START.month, today);
  return { totalShares: p.totalShares, activeMembers: p.activeMembers, value: p.value, asOf: today };
}

/** «هر سهم» برای عضو: همان فرمول perSharePosition، با خلاصهٔ صندوق به‌جای کل داده */
export function perSharePositionFromSummary(summary: FundSummary, settings: FundSettings, year: number, month: number) {
  const monthsSinceAzar = Math.max(0, year * 12 + month - (ERA_START.year * 12 + ERA_START.month));
  const contrib = settings.basePerShareUntilAban1405 + settings.monthlyRatePerShare * (1 + monthsSinceAzar);
  const value = summary.value;
  return { totalShares: summary.totalShares, activeMembers: summary.activeMembers, contrib, value, netProfit: value - contrib };
}

export function fundBalanceReport(data: AppData, year: number, month: number, today: ISODate = todayISO()): FundBalanceReport {
  const loans = loanReport(data, year, month, today);
  const announcedBalance = data.settings.announcedAccountBalance;
  const expensesTotal = data.expenses.reduce((s, e) => s + e.amount, 0);

  const unpaidPrincipalTotal = data.loans.reduce((s, l) => s + loanSchedule(l, year, month, today).unpaidPrincipal, 0);
  const paidProfitPortionTotal = data.loans.reduce((s, l) => s + loanSchedule(l, year, month, today).paidProfitPortion, 0);

  // ماه بعد (شمسی)
  const nm = addJalaliMonths({ jy: year, jm: month, jd: 1 }, 1);
  const nextMonthDue = data.loans.reduce((s, l) => s + loanSchedule(l, nm.jy, nm.jm, today).dueInMonth, 0);
  const nextMonthShares = data.members.filter((m) => memberActiveInMonth(m, nm.jy, nm.jm)).reduce((s, m) => s + m.shares, 0);
  const nextMonthDepositsExpected = nextMonthShares * data.settings.monthlyRatePerShare;
  const plannedExpenseNextMonth = data.settings.plannedExpenseNextMonth;
  const fundLoanInstallmentNextMonth = fundLoanDueInMonth(data.settings, nm.jy, nm.jm);

  return {
    announcedBalance,
    remainingInstallmentsTotal: loans.remainingTotal,
    // سود کل قراردادهای وام‌ها (وامِ داده‌شدهٔ صندوق جدا حساب نمی‌شود — همان وام ۱۹ است)
    totalProfitContracts: data.loans.reduce((s, l) => s + l.profit, 0),
    paidProfitPortionTotal,
    unpaidPrincipalTotal,
    expensesTotal,
    balancePlusReceivables: announcedBalance + unpaidPrincipalTotal - expensesTotal,
    netBalance: announcedBalance - expensesTotal,
    grossBalance: announcedBalance - expensesTotal + loans.remainingTotal,
    accountIfAllRemainingArrive: announcedBalance + loans.remainingTotal - expensesTotal,
    nextMonthDepositsExpected,
    nextMonthInstallmentsDue: nextMonthDue,
    plannedExpenseNextMonth,
    fundLoanInstallmentNextMonth,
    fundLoanRemainingTotal: fundLoanRemainingTotal(data.settings),
    // مانده − هزینه‌ها + واریز اعضا + اقساط سررسید − هزینهٔ برنامه‌ای (بدهی صندوق حذف شده؛ قسط‌ها را مدیر دستی ثبت می‌کند)
    nextMonthExpectedEnd: announcedBalance - expensesTotal + nextMonthDepositsExpected + nextMonthDue - plannedExpenseNextMonth,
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
  /** قسط ماهانهٔ وام صندوق در همین ماه (0 اگر خارج از بازه باشد) */
  fundLoanInstallmentThisMonth: number;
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
    const base = m.baseUntilAban > 0 ? m.baseUntilAban : m.shares * data.settings.basePerShareUntilAban1405;
    return sum + base;
  }, 0);
  const depositsConfirmed = data.payments.filter((p) => (p.review ?? 'confirmed') === 'confirmed').reduce((sum, p) => sum + p.amount, 0);
  const collectedWithReceipt = data.installmentReceipts.reduce((sum, r) => sum + r.amount, 0);
  // طبق مدل «دارایی صندوق»: تنها سودِ اقساط پرداخت‌شده (اقلام اعلامی) رشد مانده است؛
  // اصل قسط‌های برگشتی تبدیل دارایی (طلب ← نقد) است و دوباره حساب نمی‌شود.
  const profitPortionPaid = data.loans.reduce((sum, l) => {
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
  const announced = data.settings.announcedAccountBalance;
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
    .filter((l) => l.disbursedAt && inJalaliMonth(l.disbursedAt, year, month))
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
    fundLoanInstallmentThisMonth: fundLoanDueInMonth(data.settings, year, month),
    unpaidPrincipalTotal: balance.unpaidPrincipalTotal,
    balancePlusReceivables: balance.balancePlusReceivables,
    remainingInstallmentsTotal: balance.remainingInstallmentsTotal,
    accountIfAllRemainingArrive: balance.accountIfAllRemainingArrive,
  };
}
