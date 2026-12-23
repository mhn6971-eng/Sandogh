import assert from 'node:assert/strict';
import { test } from 'node:test';

import { effectivePaidInstallments, installmentSchedule } from '../src/shared/domain/calc';
import type { InstallmentReceipt, Loan } from '../src/shared/domain/types';

// وام-13 واقعی: اصل ۵۰۰ میلیون + سود ۱۰۰ میلیون، ۱۰ قسط ۶۰ میلیونی، ۲ قسط دستی پرداخت‌شده
const loan = {
  id: 'وام-13',
  principal: 500_000_000,
  profit: 100_000_000,
  installments: 10,
  paidInstallments: 2,
  disbursedAt: '2026-09-16',
  borrowerName: 'وام‌گیرنده نمونه ۰۴',
  borrowerType: 'other',
  memberUsername: null,
  notes: '',
} as unknown as Loan;

const receipt = (amount: number, id = 'rc-1'): InstallmentReceipt => ({
  id,
  loanId: 'وام-13',
  date: '2026-12-16',
  amount,
  trackingNumber: '01',
  notes: '',
});

test('فیش یک قسط کامل روی شمار دستی اضافه می‌شود (قسط سوم تیک می‌خورد)', () => {
  assert.equal(effectivePaidInstallments(loan, [receipt(60_000_000)]), 3);
});

test('فیش ناقص قسط را تیک نمی‌زند', () => {
  assert.equal(effectivePaidInstallments(loan, [receipt(30_000_000)]), 2);
});

test('جمع چند فیش به‌اندازهٔ دو قسط، دو قسط اضافه می‌کند', () => {
  assert.equal(effectivePaidInstallments(loan, [receipt(60_000_000, 'a'), receipt(60_000_000, 'b')]), 4);
});

test('شمار اقساط از تعداد کل بیشتر نمی‌شود', () => {
  assert.equal(effectivePaidInstallments(loan, [receipt(600_000_000)]), 10);
});

test('جدول اقساط با فیش‌ها: قسط سوم پرداخت‌شده است', () => {
  const rows = installmentSchedule(loan, '2026-12-20', [receipt(60_000_000)]);
  assert.equal(rows[2]?.status, 'paid');
  assert.equal(rows[3]?.status !== 'paid', true);
});
