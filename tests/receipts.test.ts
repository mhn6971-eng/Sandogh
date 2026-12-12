/**
 * آزمون «آرشیو رسیدها» + «ماشین‌حساب وام».
 * اجرا: npx tsx tests/receipts.test.ts
 */

import assert from 'node:assert/strict';

import { loanCalcPreview } from '../src/shared/domain/loan-calc';
import { receiptArchive, receiptLabel, receiptMonths } from '../src/shared/domain/receipts';
import type { InstallmentReceipt, Loan, Member, Payment } from '../src/shared/domain/types';

const member = (id: string, fullName: string): Member => ({
  id,
  code: id,
  username: id,
  fullName,
  fatherName: '',
  shares: 1,
  phone: '',
  nationalId: '',
  joinedAt: '2024-03-21',
  baseUntilAban: 0,
  status: 'active',
  closedAt: null,
  profileCompletedAt: '2024-03-21',
});

const payment = (patch: Partial<Payment>): Payment => ({
  id: 'P-1',
  memberId: 'N001',
  year: 1405,
  month: 9,
  amount: 10_000_000,
  depositDate: '2026-11-21',
  method: 'card',
  trackingNumber: 'T-1',
  receiptImage: null,
  notes: '',
  review: 'confirmed',
  reviewedAt: '2026-11-22',
  ...patch,
});

const loan = (patch: Partial<Loan>): Loan => ({
  id: 'وام-01',
  borrowerName: 'رضا رضایی',
  memberUsername: 'N001',
  borrowerType: 'member',
  principal: 100_000_000,
  profit: 30_000_000,
  installments: 4,
  disbursedAt: '2026-10-22',
  paidInstallments: 0,
  notes: '',
  ...patch,
});

const receipt = (patch: Partial<InstallmentReceipt>): InstallmentReceipt => ({
  id: 'R-1',
  loanId: 'وام-01',
  date: '2026-11-25',
  amount: 32_500_000,
  trackingNumber: 'TR-1',
  notes: '',
  ...patch,
});

const source = {
  members: [member('N001', 'علی علوی'), member('N002', 'حسن حسینی')],
  loans: [loan({})],
  payments: [],
  installmentReceipts: [],
  loanChecks: [],
};

// --- آرشیو رسیدها ---
{
  const rows = receiptArchive({
    ...source,
    payments: [payment({ id: 'P-9', amount: 5_000_000 }), payment({ id: 'P-8', memberId: 'N002', year: 1405, month: 8 })],
    installmentReceipts: [receipt({})],
    loanChecks: [],
  });
  assert.equal(rows.length, 3);

  const dep = rows.find((r) => r.id === 'P-9')!;
  assert.equal(dep.kind, 'deposit');
  assert.equal(dep.memberName, 'علی علوی');
  assert.equal(dep.year, 1405);
  assert.equal(dep.month, 9);
  assert.equal(receiptLabel(dep), 'واریز ماهانه ۱۴۰۵/۹');

  const inst = rows.find((r) => r.id === 'R-1')!;
  assert.equal(inst.kind, 'installment');
  assert.equal(inst.memberName, 'علی علوی');
  assert.equal(inst.year, 1405);
  assert.equal(inst.month, 9);
  assert.equal(inst.review, 'confirmed');
  assert.equal(receiptLabel(inst), 'قسط وام-01');

  // مرتب: جدیدترین تاریخ اول (قسط 2026-11-25، سپس واریزهای 2026-11-21 با شناسهٔ بزرگ‌تر جلوتر)
  assert.deepEqual(
    rows.map((r) => r.id),
    ['R-1', 'P-9', 'P-8'],
  );
  console.log('✓ آرشیو: یکپارچه‌سازی + برچسب + مرتب‌سازی');
}

{
  // وام غیرعضو: نام وام‌گیرنده، memberId نال
  const rows = receiptArchive({
    ...source,
    loans: [loan({ id: 'وام-02', borrowerName: 'بیرونی', memberUsername: null, borrowerType: 'other' })],
    installmentReceipts: [receipt({ id: 'R-2', loanId: 'وام-02', date: null })],
    loanChecks: [],
  });
  assert.equal(rows[0].memberName, 'بیرونی');
  assert.equal(rows[0].memberId, null);
  assert.equal(rows[0].year, null); // بدون تاریخ ⇒ بدون ماه
  console.log('✓ آرشیو: وام غیرعضو + بدون تاریخ');
}

{
  const rows = receiptArchive({
    ...source,
    payments: [
      payment({ id: 'P-1', year: 1405, month: 9, depositDate: null }),
      payment({ id: 'P-2', year: 1405, month: 8, depositDate: '2026-10-20' }),
      payment({ id: 'P-3', year: 1405, month: 9, depositDate: '2026-11-20' }),
    ],
    installmentReceipts: [receipt({ id: 'R-1', date: '2026-11-25' })],
    loanChecks: [],
  });
  const months = receiptMonths(rows);
  // ماه‌ها: آذر ۱۴۰۵ (از ماه واریز + تاریخ قسط) و آبان ۱۴۰۵ — جدیدترین اول، یکتا
  assert.deepEqual(
    months.map((m) => m.key),
    ['1405-9', '1405-8'],
  );
  assert.equal(months[0].label, 'آذر ۱۴۰۵');
  console.log('✓ آرشیو: فیلتر ماه‌ها (یکتا، جدیدترین اول)');
}

// --- ماشین‌حساب وام ---
{
  const p = loanCalcPreview({ principal: 200_000_000, profitPercent: 30, installments: 4, disbursedAt: '2027-03-01' });
  assert.equal(p.profit, 60_000_000);
  assert.equal(p.total, 260_000_000);
  assert.equal(p.installment, 65_000_000);
  assert.equal(p.rows.length, 4);
  assert.ok(p.rows.every((r) => r.amount === 65_000_000));
  console.log('✓ ماشین‌حساب: ۲۰۰M@۳۰٪×۴ ⇒ قسط ۶۵M');
}

{
  const zero = loanCalcPreview({ principal: 100_000_000, profitPercent: 0, installments: 0, disbursedAt: '2027-03-01' });
  assert.equal(zero.profit, 0);
  assert.equal(zero.installment, 0);
  assert.equal(zero.rows.length, 0);

  const round = loanCalcPreview({ principal: 100_000_001, profitPercent: 2.5, installments: 3, disbursedAt: '2027-03-01' });
  assert.equal(round.profit, 2_500_000); // رُند به نزدیک‌ترین
  console.log('✓ ماشین‌حساب: حالت‌های مرزی (صفر + رُند)');
}

console.log('receipts.test: همهٔ آزمون‌ها سبز شد ✓');
