/**
 * ماشین‌حساب وام — پیش‌نمایش سود/قسط/جدول اقساط بدون دست زدن به دادهٔ صندوق.
 * فرمول دقیقاً همان قرارداد وام است: سود = مبلغ × درصد ÷ ۱۰۰ (ساده/flat) و قسط = (اصل + سود) ÷ تعداد اقساط.
 */

import { installmentSchedule, loanInstallment, type InstallmentRow } from './calc';
import type { Loan } from './types';

export interface LoanCalcInput {
  principal: number;
  profitPercent: number;
  installments: number;
  /** تاریخ شروع (شمسی YYYY/MM/DD) — مبنای سررسید قسط‌ها */
  disbursedAt: string;
}

export interface LoanCalcPreview {
  profit: number;
  total: number;
  installment: number;
  rows: InstallmentRow[];
}

export function loanCalcPreview(input: LoanCalcInput): LoanCalcPreview {
  const principal = Math.max(0, Math.round(input.principal));
  const profitPercent = Math.max(0, input.profitPercent);
  const installments = Math.max(0, Math.floor(input.installments));
  const profit = Math.round((principal * profitPercent) / 100);

  const loan: Loan = {
    id: 'محاسبه',
    borrowerName: 'محاسبه',
    memberUsername: null,
    borrowerType: 'other',
    principal,
    profit,
    installments,
    disbursedAt: input.disbursedAt,
    paidInstallments: 0,
    notes: '',
  };

  return {
    profit,
    total: principal + profit,
    installment: loanInstallment(loan),
    rows: installments > 0 ? installmentSchedule(loan) : [],
  };
}
