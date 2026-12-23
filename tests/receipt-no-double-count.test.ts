import { test } from 'node:test';
import assert from 'node:assert/strict';

import { effectivePaidInstallments, installmentSchedule, withReceiptPaidCounts } from '../src/shared/domain/calc';
import type { AppData, InstallmentReceipt, Loan } from '../src/shared/domain/types';

// وام-۱۸: قسط ۶۰۰ میلیون، شمار دستی ۰، یک فیش ۶۰۰ میلیونی → فقط ۱ قسط پرداخت‌شده
const loan = {
  id: 'وام-18',
  borrowerName: 'عضو نمونه ۰۸',
  borrowerType: 'member',
  memberUsername: 'N008',
  principal: 5_000_000_000,
  profit: 1_000_000_000,
  installments: 10,
  paidInstallments: 0,
  disbursedAt: '2026-11-16',
  notes: '',
} as unknown as Loan;

const receipt = {
  id: 'rc-1',
  date: '2026-12-15',
  notes: '',
  amount: 600_000_000,
  loanId: 'وام-18',
  trackingNumber: '50924847031293',
} as unknown as InstallmentReceipt;

test('یک فیش ۶۰۰ میلیونی برای قسط ۶۰۰ میلیونی = یک قسط، نه دو', () => {
  assert.equal(effectivePaidInstallments(loan, [receipt]), 1);
});

test('نمای مشتق‌شده (خروجی withReceiptPaidCounts) دوباره با فیش‌ها جمع نمی‌شود', () => {
  const data = { loans: [loan], installmentReceipts: [receipt] } as unknown as AppData;
  const derived = withReceiptPaidCounts(data);
  const dl = derived.loans[0];
  assert.equal(dl.paidInstallments, 1);
  assert.equal(effectivePaidInstallments(dl, derived.installmentReceipts), 1);
  const rows = installmentSchedule(dl, '2026-12-19', derived.installmentReceipts);
  assert.equal(rows.filter((r) => r.status === 'paid').length, 1);
});

test('شمار دستی + فیش همچنان جمع می‌شود (داده خام)', () => {
  const manual = { ...loan, paidInstallments: 1 } as Loan;
  assert.equal(effectivePaidInstallments(manual, [receipt]), 2);
});

test('پرداخت کمتر از قسط، طلب را به‌اندازهٔ مبلغ واقعی کم می‌کند (نه کل قسط)', async () => {
  const { loanRemainingAmount } = await import('../src/shared/domain/calc');
  // قسط ۶۰۰ میلیون، ۱۰ قسط، بدون شمار دستی؛ فقط یک فیش ۶۰ میلیونی
  const partial = { ...loan, principal: 5_000_000_000, profit: 1_000_000_000, installments: 10, paidInstallments: 0 } as Loan;
  const rc = { ...receipt, amount: 60_000_000 } as InstallmentReceipt;
  const derived = withReceiptPaidCounts({ loans: [partial], installmentReceipts: [rc] } as unknown as AppData).loans[0];
  assert.equal(derived.paidInstallments, 0);
  assert.equal(loanRemainingAmount(derived), 6_000_000_000 - 60_000_000);
});

test('پرداخت کامل قسط: طلب همان قبلی (۹ قسط × قسط)', async () => {
  const { loanRemainingAmount } = await import('../src/shared/domain/calc');
  const data = { loans: [loan], installmentReceipts: [receipt] } as unknown as AppData;
  const dl = withReceiptPaidCounts(data).loans[0];
  assert.equal(loanRemainingAmount(dl), 9 * 600_000_000);
});

test('همهٔ نماهای طلب اقساط یک عدد می‌دهند (جمع وام‌ها = گزارش صندوق = گزارش وام‌ها)', async () => {
  const calc = await import('../src/shared/domain/calc');
  const loans = [
    { ...loan, id: 'وام-A', principal: 5_000_000_000, profit: 1_000_000_000, installments: 10, paidInstallments: 2 },
    { ...loan, id: 'وام-B', principal: 2_000_000_000, profit: 400_000_000, installments: 10, paidInstallments: 0 },
  ] as unknown as Loan[];
  const receipts = [
    { ...receipt, id: 'r1', loanId: 'وام-A', amount: 600_000_000 },
    { ...receipt, id: 'r2', loanId: 'وام-B', amount: 60_000_000 },
  ] as unknown as InstallmentReceipt[];
  const data = { loans, installmentReceipts: receipts, members: [], payments: [], expenses: [], messages: [], settings: {} } as unknown as AppData;
  const derived = calc.withReceiptPaidCounts(data);
  const today = '2026-12-19';
  const bySchedule = derived.loans.reduce((s, l) => s + calc.loanSchedule(l, 1405, 9, today).remainingTotal, 0);
  const byReport = calc.loanReport(derived, 1405, 9, today).remainingTotal;
  const bySettlement = derived.loans.reduce((s, l) => s + calc.settlementBreakdown(l).total + calc.settlementBreakdown(l).remainingProfit, 0);
  assert.equal(byReport, bySchedule);
  assert.equal(bySettlement, bySchedule);
  // وام-A: ۸×۶۰۰ − ۶۰۰ = ۴٬۲۰۰ میلیون؛ وام-B: ۱۰×۲۴۰ − ۶۰ = ۲٬۳۴۰ میلیون
  assert.equal(byReport, 4_200_000_000 + 2_340_000_000);
});
