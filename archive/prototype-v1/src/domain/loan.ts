/**
 * محاسبات وام: ساخت اقساط، مانده و آمار صندوق.
 */

import { addJalaliMonths, isoToJalali, jalaliToISO, type ISODate } from '@/utils/jalali';

import type { AppData, Installment, Loan, Member } from './types';

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/**
 * ساخت جدول اقساط مساوی؛ مبلغ باقی‌ماندهٔ تقسیم روی قسط آخر می‌نشیند.
 * سررسید هر قسط، همان روزِ ماهِ شمسیِ تاریخ پرداخت است.
 */
export function generateInstallments(
  loanId: string,
  principal: number,
  count: number,
  issuedAt: ISODate,
): Installment[] {
  const base = Math.floor(principal / count);
  const remainder = principal - base * count;
  const start = isoToJalali(issuedAt);
  const list: Installment[] = [];
  for (let i = 1; i <= count; i++) {
    const due = addJalaliMonths(start, i);
    list.push({
      id: uid(),
      index: i,
      dueDate: jalaliToISO(due),
      amount: i === count ? base + remainder : base,
      paidAmount: 0,
      paidAt: null,
    });
  }
  return list;
}

export function loanPaidTotal(loan: Loan): number {
  return loan.installments.reduce((sum, inst) => sum + inst.paidAmount, 0);
}

/** ماندهٔ بازپرداخت وام‌های غیرلغوشده */
export function loanRemaining(loan: Loan): number {
  if (loan.status === 'cancelled') return 0;
  return loan.installments.reduce((sum, inst) => sum + Math.max(0, inst.amount - inst.paidAmount), 0);
}

export function loanProgress(loan: Loan): number {
  if (loan.amount <= 0) return 0;
  return Math.min(1, loanPaidTotal(loan) / loan.amount);
}

export type InstallmentState = 'paid' | 'due' | 'overdue';

export function installmentState(inst: Installment, today: ISODate): InstallmentState {
  if (inst.paidAmount >= inst.amount) return 'paid';
  return inst.dueDate < today ? 'overdue' : 'due';
}

export interface FundStats {
  cashBalance: number;
  outstanding: number;
  memberCount: number;
  activeLoanCount: number;
  overdueCount: number;
  overdueAmount: number;
  nextDueAmount: number;
}

export function computeStats(data: AppData, today: ISODate): FundStats {
  let deposited = 0;
  for (const d of data.deposits) deposited += d.amount;

  let issued = 0;
  let repaid = 0;
  let outstanding = 0;
  let overdueCount = 0;
  let overdueAmount = 0;
  let nextDueAmount = 0;

  for (const loan of data.loans) {
    if (loan.status === 'cancelled') continue;
    issued += loan.amount;
    for (const inst of loan.installments) {
      repaid += inst.paidAmount;
      if (loan.status !== 'active') continue;
      const remaining = Math.max(0, inst.amount - inst.paidAmount);
      outstanding += remaining;
      if (remaining > 0 && inst.dueDate < today) {
        overdueCount += 1;
        overdueAmount += remaining;
      } else if (remaining > 0) {
        nextDueAmount += remaining;
      }
    }
  }

  return {
    cashBalance: deposited - issued + repaid,
    outstanding,
    memberCount: data.members.length,
    activeLoanCount: data.loans.filter((l) => l.status === 'active').length,
    overdueCount,
    overdueAmount,
    nextDueAmount,
  };
}

export interface DueInstallment {
  loan: Loan;
  installment: Installment;
  memberName: string;
  remaining: number;
}

/** اقساط پرداخت‌نشدهٔ وام‌های جاری، مرتب‌شده بر اساس سررسید */
export function dueInstallments(data: AppData, today: ISODate): DueInstallment[] {
  const memberNames = new Map<string, string>(data.members.map((m) => [m.id, m.fullName]));
  const rows: DueInstallment[] = [];
  for (const loan of data.loans) {
    if (loan.status !== 'active') continue;
    for (const inst of loan.installments) {
      const remaining = Math.max(0, inst.amount - inst.paidAmount);
      if (remaining <= 0) continue;
      rows.push({
        loan,
        installment: inst,
        memberName: memberNames.get(loan.memberId) ?? 'عضو ناشناس',
        remaining,
      });
    }
  }
  rows.sort((a, b) => (a.installment.dueDate < b.installment.dueDate ? -1 : 1));
  return rows;
}

export function memberName(data: AppData, memberId: string): string {
  return data.members.find((m) => m.id === memberId)?.fullName ?? 'عضو ناشناس';
}

export function memberOf(data: AppData, memberId: string): Member | undefined {
  return data.members.find((m) => m.id === memberId);
}
