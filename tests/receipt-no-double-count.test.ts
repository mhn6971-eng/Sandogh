import { test } from 'node:test';
import assert from 'node:assert/strict';

import { effectivePaidInstallments, installmentSchedule, withReceiptPaidCounts } from '../src/shared/domain/calc';
import type { AppData, InstallmentReceipt, Loan } from '../src/shared/domain/types';

// وام-۱۸: قسط ۶۰۰ میلیون، شمار دستی ۰، یک فیش ۶۰۰ میلیونی → فقط ۱ قسط پرداخت‌شده
const loan = {
  id: 'وام-18',
  borrowerName: 'بهنام بیگی',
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
