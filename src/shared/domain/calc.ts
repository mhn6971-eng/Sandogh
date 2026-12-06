/**
 * محاسبات مالی صندوق — خالص و دقیق.
 *
 * قواعد (طبق مشخصات):
 * - مبلغ مقرر هر ماه = تعداد سهم عضو × نرخ ماهانهٔ هر سهم
 * - کسری = بیشینهٔ صفر و «مقرر − مجموع واریزی همان ماه»
 * - کل واریزی عضو = ماندهٔ پایه تا پایان آبان ۱۴۰۵ + واریزی‌های ماهانه از آذر تا ماه انتخابی
 * - سود قراردادی جدا از واریزی است و مبنای آن «سهم از مجموع سهم‌های صندوق» است
 */

import type { AppData, Member, Payment } from './types';

/** شروع دورهٔ واریز ماهانه: آذر ۱۴۰۵ */
export const ERA_START = { year: 1405, month: 9 } as const;

/** پایان دورهٔ پایه: آبان ۱۴۰۵ */
export const BASE_CUTOFF = { year: 1405, month: 8 } as const;

export type MonthStatus = 'not_paid' | 'incomplete' | 'complete';

export const STATUS_LABELS: Record<MonthStatus, string> = {
  not_paid: 'واریز نکرده',
  incomplete: 'ناقص',
  complete: 'تکمیل',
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

/** مجموع واریزی‌های ثبت‌شدهٔ عضو در یک ماه (همهٔ ثبت‌های جداگانه) */
export function paidOfMember(payments: Payment[], memberId: string, year: number, month: number): number {
  let sum = 0;
  for (const p of payments) {
    if (p.memberId === memberId && p.year === year && p.month === month) {
      sum += p.amount;
    }
  }
  return sum;
}

export function shortageOf(due: number, paid: number): number {
  return Math.max(0, due - paid);
}

export function statusOf(due: number, paid: number): MonthStatus {
  if (paid <= 0) return 'not_paid';
  if (paid < due) return 'incomplete';
  return 'complete';
}

/* --------------------------------------------- گزارش واریز ماهانه */

export interface MonthlyReportRow {
  member: Member;
  due: number;
  paid: number;
  shortage: number;
  status: MonthStatus;
}

export interface MonthlyReport {
  year: number;
  month: number;
  ratePerShare: number;
  memberCount: number;
  shareCount: number;
  totalDue: number;
  totalPaid: number;
  totalShortage: number;
  rows: MonthlyReportRow[];
}

export function monthlyReport(data: AppData, year: number, month: number): MonthlyReport {
  const rows: MonthlyReportRow[] = [];
  let shareCount = 0;
  let totalDue = 0;
  let totalPaid = 0;
  let totalShortage = 0;

  for (const member of [...data.members].sort((a, b) => a.code.localeCompare(b.code))) {
    const due = dueOfMember(data.settings, member, year, month);
    const paid = paidOfMember(data.payments, member.id, year, month);
    const shortage = shortageOf(due, paid);
    shareCount += member.shares;
    totalDue += due;
    totalPaid += paid;
    totalShortage += shortage;
    rows.push({ member, due, paid, shortage, status: statusOf(due, paid) });
  }

  return {
    year,
    month,
    ratePerShare: data.settings.monthlyRatePerShare,
    memberCount: data.members.length,
    shareCount,
    totalDue,
    totalPaid,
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
  shortage: number;
  status: MonthStatus;
}

export interface MemberReport {
  member: Member;
  shareCount: number;
  ratePerShare: number;
  selectedYear: number;
  selectedMonth: number;
  selectedDue: number;
  selectedPaid: number;
  selectedShortage: number;
  selectedStatus: MonthStatus;
  /** ریز ماه‌ها از آذر ۱۴۰۵ تا ماه انتخابی */
  rows: MemberMonthRow[];
  /** جمع واریزی‌های ماهانهٔ ثبت‌شده از آذر تا ماه انتخابی */
  monthlyPaidTotal: number;
  /** ماندهٔ پایه تا پایان آبان ۱۴۰۵ — مقدار ثبت‌شدهٔ عضو (برای تطبیق دقیق) */
  baseUntilAban: number;
  /** کل واریزی = ماندهٔ پایه + جمع واریزی‌های ماهانه */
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

export function memberReport(data: AppData, memberId: string, year: number, month: number): MemberReport | null {
  const member = data.members.find((m) => m.id === memberId);
  if (!member) return null;

  const rows: MemberMonthRow[] = [];
  let monthlyPaidTotal = 0;

  let y: number = ERA_START.year;
  let m: number = ERA_START.month;
  while (compareYearMonth(y, m, year, month) <= 0) {
    const due = dueOfMember(data.settings, member, y, m);
    const paid = paidOfMember(data.payments, member.id, y, m);
    monthlyPaidTotal += paid;
    rows.push({ year: y, month: m, due, paid, shortage: shortageOf(due, paid), status: statusOf(due, paid) });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  const baseUntilAban =
    member.baseUntilAban > 0 ? member.baseUntilAban : member.shares * data.settings.basePerShareUntilAban1405;
  const totalContributions = baseUntilAban + monthlyPaidTotal;

  const totalShares = data.members.reduce((sum, m) => sum + m.shares, 0);
  const profitPerShare = totalShares > 0 ? Math.round(data.settings.totalContractualProfit / totalShares) : 0;
  const memberProfit = member.shares * profitPerShare;

  const selectedDue = dueOfMember(data.settings, member, year, month);
  const selectedPaid = paidOfMember(data.payments, member.id, year, month);

  return {
    member,
    shareCount: member.shares,
    ratePerShare: data.settings.monthlyRatePerShare,
    selectedYear: year,
    selectedMonth: month,
    selectedDue,
    selectedPaid,
    selectedShortage: shortageOf(selectedDue, selectedPaid),
    selectedStatus: statusOf(selectedDue, selectedPaid),
    rows,
    monthlyPaidTotal,
    baseUntilAban,
    totalContributions,
    totalShares,
    profitPerShare,
    memberProfit,
    combinedCalc: totalContributions + memberProfit,
  };
}
