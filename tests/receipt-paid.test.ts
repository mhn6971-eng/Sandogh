import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loanSchedule, withReceiptPaidCounts } from '../src/shared/domain/calc';
import { installmentSchedule } from '../src/shared/domain/calc';
import type { AppData, Loan } from '../src/shared/domain/types';

const loan: Loan = {
  id: 'وام-10', borrowerName: 'بهنام بیگی', borrowerType: 'member', memberUsername: 'behnam',
  principal: 12_000_000, profit: 0, installments: 12, disbursedAt: '2026-11-01', paidInstallments: 0, notes: '', status: 'active',
} as never;

function dataWith(receipts: { id: string; loanId: string; date: string | null; amount: number; trackingNumber: string | null; notes: string }[]): AppData {
  return {
    members: [], payments: [], expenses: [], loanChecks: [], notifications: [], accounts: [], messages: [], loanRequests: [], balanceReviews: [],
    loans: [loan], installmentReceipts: receipts, settings: { monthlyRatePerShare: 0, lockedMonths: [] },
  } as never;
}

test('فیش یک قسط کامل: قسط اول تیک می‌خورد و طلب کم می‌شود', () => {
  const data = dataWith([{ id: 'rc1', loanId: 'وام-10', date: '2026-12-01', amount: 1_000_000, trackingNumber: 'T1', notes: '' }]);
  const view = withReceiptPaidCounts(data);
  assert.equal(view.loans[0].paidInstallments, 1);
  const rows = installmentSchedule(view.loans[0], '2026-12-06', data.installmentReceipts);
  assert.equal(rows[0].status, 'paid');
  const before = loanSchedule(loan, 1405, 9, '2026-12-06');
  const after = loanSchedule(view.loans[0], 1405, 9, '2026-12-06');
  assert.equal(after.remainingTotal, before.remainingTotal - 1_000_000);
});

test('داده خام تغییر نمی‌کند و بدون فیش همان است', () => {
  const data = dataWith([{ id: 'rc1', loanId: 'وام-10', date: '2026-12-01', amount: 1_000_000, trackingNumber: 'T1', notes: '' }]);
  withReceiptPaidCounts(data);
  assert.equal(data.loans[0].paidInstallments, 0);
  const none = dataWith([]);
  assert.equal(withReceiptPaidCounts(none), none);
});

test('فیش کمتر از یک قسط تیک نمی‌زند (جمع فیش‌ها تا رسیدن به مبلغ قسط)', () => {
  const data = dataWith([{ id: 'rc1', loanId: 'وام-10', date: '2026-12-01', amount: 400_000, trackingNumber: 'T1', notes: '' }]);
  assert.equal(withReceiptPaidCounts(data).loans[0].paidInstallments, 0);
});
