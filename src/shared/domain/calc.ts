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

import type { AppData, Member, Payment } from './types';
import { isoToJalali, todayISO, type ISODate } from '@/shared/utils/jalali';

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
    memberCount: data.members.length,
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
  /** سود قراردادی هر سهم */
  profitPerShare: number;
  /** سود قراردادی سهم‌های این عضو */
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
  let monthlyPaidTotal = 0;
  let pendingTotal = 0;

  const baseUntilAban =
    member.baseUntilAban > 0 ? member.baseUntilAban : member.shares * data.settings.basePerShareUntilAban1405;

  let y: number = ERA_START.year;
  let m: number = ERA_START.month;
  while (compareYearMonth(y, m, year, month) <= 0) {
    const due = dueOfMember(data.settings, member, y, m);
    const paid = paidOfMember(data.payments, member.id, y, m);
    const pending = pendingOfMember(data.payments, member.id, y, m);
    monthlyPaidTotal += paid;
    pendingTotal += pending;
    const status = dueStatusFor({ due, confirmedPaid: paid, pendingPaid: pending, year: y, month: m, today });
    rows.push({
      year: y,
      month: m,
      due,
      paid,
      pending,
      shortage: status === 'future' ? null : shortageOf(due, paid),
      cumulative: baseUntilAban + monthlyPaidTotal,
      status,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  const totalContributions = baseUntilAban + monthlyPaidTotal;

  const totalShares = data.members.reduce((sum, m) => sum + m.shares, 0);
  const profitPerShare = totalShares > 0 ? Math.round(data.settings.totalContractualProfit / totalShares) : 0;
  const memberProfit = member.shares * profitPerShare;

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
    memberProfit,
    combinedCalc: totalContributions + memberProfit,
  };
}
