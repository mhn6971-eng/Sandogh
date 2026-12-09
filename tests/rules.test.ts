/**
 * آزمون قوانین جدید: پرداخت چندنوبتی در ماه، «سود صفرِ ماهِ بی‌پرداخت»، جریمهٔ دیرکرد اقساط.
 * اجرا: npx tsx tests/rules.test.ts
 */

import assert from 'node:assert/strict';

import {
  effectivePaidInstallments,
  inTimePaidOfMember,
  isPaymentLate,
  isProfitForfeited,
  loanPenalty,
  memberReport,
} from '../src/shared/domain/calc';
import { seedData } from '../src/shared/domain/seed';
import type { InstallmentReceipt, Loan, Payment } from '../src/shared/domain/types';

const data = seedData();

// ————— پرداخت چندنوبتی: جمع واریزی‌های ماه مبناست —————
{
  const parts: Payment[] = [
    { id: 'p1', memberId: 'N001', year: 1405, month: 11, amount: 15_000_000, depositDate: '2027-01-05', method: 'card', trackingNumber: null, receiptImage: null, notes: '', review: 'pending', reviewedAt: null },
    { id: 'p2', memberId: 'N001', year: 1405, month: 11, amount: 15_000_000, depositDate: '2027-01-12', method: 'card', trackingNumber: null, receiptImage: null, notes: '', review: 'pending', reviewedAt: null },
    { id: 'p3', memberId: 'N001', year: 1405, month: 11, amount: 10_000_000, depositDate: '2027-01-20', method: 'card', trackingNumber: null, receiptImage: null, notes: '', review: 'pending', reviewedAt: null },
  ];
  // سه نوبت واریز در بهمن (جمع = ۴۰ میلیون = مبلغ مقرر)
  const sum = inTimePaidOfMember(parts, 'N001', 1405, 11);
  assert.equal(sum, 40_000_000, 'جمع سه نوبت واریز در ماه = مبلغ مقرر');

  const n001 = data.members.find((m) => m.id === 'N001')!;
  const withParts = { ...data, payments: parts };
  // ۱۴۰۵/۱۲ = اسفند؛ بهمن کامل گذشته
  assert.equal(isProfitForfeited(withParts, n001, 1405, 11, '2027-03-01'), false, 'پرداخت چندنوبتیِ کامل = سود صفر نمی‌شود');

  const partial = { ...data, payments: parts.slice(0, 2) }; // فقط ۳۰ میلیون
  assert.equal(isProfitForfeited(partial, n001, 1405, 11, '2027-03-01'), true, 'جمع کمتر از مبلغ مقرر = سود همان ماه صفر');
}

// ————— سود صفرِ ماه: فقط همان ماه، نه همهٔ سودها —————
{
  const n008 = data.members.find((m) => m.id === 'N008')!; // N008 واریز آذر ندارد
  // تا پایان آذر (۱۴۰۵/۰۹/۳۰) هنوز ماه تمام نشده
  assert.equal(isProfitForfeited(data, n008, 1405, 9, '2026-12-21'), false, 'ماه جاری هنوز تمام نشده');
  // از اول دی، آذر گذشته و واریز نشده → سود آذر صفر
  assert.equal(isProfitForfeited(data, n008, 1405, 9, '2026-12-22'), true, 'ماه گذشته بدون واریز → سود صفر');
  const n001 = data.members.find((m) => m.id === 'N001')!;
  assert.equal(isProfitForfeited(data, n001, 1405, 9, '2026-12-22'), false, 'واریزشده → سود کامل');

  // واریز «با تأخیر» (بعد از پایان ماه) ماه را نجات نمی‌دهد
  const latePay: Payment = { id: 'late', memberId: 'N008', year: 1405, month: 9, amount: 40_000_000, depositDate: '2026-12-25', method: 'card', trackingNumber: null, receiptImage: null, notes: '', review: 'confirmed', reviewedAt: null };
  assert.equal(isPaymentLate(latePay), true);
  const withLate = { ...data, payments: [latePay] };
  assert.equal(isProfitForfeited(withLate, n008, 1405, 9, '2026-12-26'), true, 'واریز با تأخیر = سود همان ماه صفر می‌ماند');

  // گزارش عضو: فقط یک ماه صفر، باقی سودها کامل
  const rep = memberReport(data, 'N008', 1405, 10, '2026-12-22');
  assert.ok(rep);
  assert.equal(rep.forfeitedMonths, 1, 'فقط یک ماه (آذر) صفر شده');
  assert.equal(rep.monthlyProfitPerShare, Math.round(429_000_000 / 12), 'سود ماهانهٔ هر سهم = ۴۲۹M ÷ ۱۲');
  assert.equal(rep.forfeitedProfit, rep.monthlyProfitPerShare * 1, 'سود صفرشده = یک ماه × ۱ سهم');
  assert.equal(rep.memberProfit, 429_000_000 - rep.forfeitedProfit, 'سود خالص = کل − فقط ماه صفرشده');

  // رگرسیون بردارها: بدون گذشتن ماه، تغییری در «جمع واریزی + سود» نیست
  const n014 = memberReport(data, 'N014', 1405, 9, '2026-12-06')!;
  assert.equal(n014.combinedCalc, 2_768_000_000, 'N014 جمع واریزی+سود بدون تغییر');
}

// ————— جریمهٔ دیرکرد اقساط —————
{
  const loan: Loan = {
    id: 'وام-T',
    borrowerName: 'تست',
    memberUsername: 'N001',
    borrowerType: 'member',
    principal: 120_000_000,
    profit: 0,
    installments: 4,
    disbursedAt: '2026-09-21', // سررسیدها: ۱۴۰۵/۰۷/۳۰، ۰۸/۳۰، ۰۹/۳۰، ۱۰/۳۰
    paidInstallments: 0,
    notes: '',
  };
  // مبلغ پیش‌فرض ۰ = بدون جریمه
  assert.equal(loanPenalty(loan, 0, '2026-12-22'), 0, 'پیش‌فرض جریمه صفر');

  // جریمه = مبلغ ثابت ریالی در ماه؛ امروز ۱۴۰۵/۱۰/۰۱ → قسط‌های ۰۷ (۳ ماه)، ۰۸ (۲ ماه)، ۰۹ (۱ ماه) تأخیر دارند
  // جریمه = ۱٬۰۰۰٬۰۰۰ ریال × (۳+۲+۱) = ۶٬۰۰۰٬۰۰۰
  assert.equal(loanPenalty(loan, 1_000_000, '2026-12-22'), 6_000_000, 'جریمه = مبلغ ماهانه × ماه‌های تأخیر');

  // پرداخت چندنوبتی اقساط: سه رسید ۱۰ میلیونی = یک قسط
  const receipts: InstallmentReceipt[] = [
    { id: 'r1', loanId: 'وام-T', date: '2026-12-01', amount: 10_000_000, trackingNumber: '1', notes: '' },
    { id: 'r2', loanId: 'وام-T', date: '2026-12-05', amount: 10_000_000, trackingNumber: '2', notes: '' },
    { id: 'r3', loanId: 'وام-T', date: '2026-12-10', amount: 10_000_000, trackingNumber: '3', notes: '' },
  ];
  assert.equal(effectivePaidInstallments(loan, receipts), 1, 'سه نوبت پرداخت در ماه = یک قسط پرداخت‌شده');
  assert.equal(loanPenalty(loan, 1_000_000, '2026-12-22', receipts), 3_000_000, 'با یک قسط پرداختی، جریمه فقط برای ۲ قسط بعدی');
}

console.log('━━━━━━━━━━━━━━━━━━━━');
console.log('🎉 آزمون قوانین جدید سبز است.');
