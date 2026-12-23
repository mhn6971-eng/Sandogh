import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMistakes, countBySeverity } from '../src/shared/domain/mistakes';
import type { AppData } from '../src/shared/domain/types';

// 2026-12-15 = ۱۴۰۵/۰۹/۲۴ (آذر)؛ 2027-01-15 = ۱۴۰۵/۱۰/۲۵ (دی)
const TODAY_AZAR = '2026-12-15';
const TODAY_DEY = '2027-01-15';

function base(overrides: Partial<AppData> = {}): AppData {
  return {
    version: 1,
    settings: {
      monthlyRatePerShare: 1000,
      basePerShareUntilAban1405: 0,
      latePenaltyRialPerMonth: 0,
      announcedAccountBalance: 0,
      plannedExpenseNextMonth: 0,
      totalContractualProfit: 0,
      profitMonths: 12,
      fundLoanInstallments: [],
      onLoanInstallments: [],
      fundLoanMonthlyInstallment: 0,
      fundLoanMonths: 0,
      onLoanPrincipal: 0,
      onLoanMonths: 0,
      onLoanRatePercent: 0,
      lockedMonths: [],
    } as unknown as AppData['settings'],
    members: [
      {
        id: 'm1', code: 'N001', username: 'N001', fullName: 'علی', fatherName: '', shares: 2, phone: '', nationalId: '',
        joinedAt: null, baseUntilAban: 0, status: 'active', closedAt: null, profileCompletedAt: null,
      },
    ],
    payments: [],
    loans: [],
    expenses: [],
    installmentReceipts: [],
    loanChecks: [],
    notifications: [],
    accounts: [],
    messages: [],
    loanRequests: [],
    balanceReviews: [],
    ...overrides,
  } as AppData;
}

const payment = (over: Record<string, unknown>) => ({
  id: 'p1', memberId: 'm1', year: 1405, month: 9, amount: 2000, depositDate: null, method: null,
  trackingNumber: null, receiptImage: null, notes: '', review: 'confirmed', reviewedAt: null, ...over,
});

test('واریزی کامل: هیچ خطای واریزی نمی‌دهد', () => {
  const items = findMistakes(base({ payments: [payment({})] as never }), TODAY_AZAR);
  assert.equal(items.filter((i) => i.category === 'payment' && i.severity === 'error').length, 0);
});

test('ماه گذشته بدون واریزی: فقط اطلاع، بدون مبلغ کسری', () => {
  const items = findMistakes(base(), TODAY_DEY);
  const missing = items.filter((i) => i.title === '۱ واریزی این ماه ثبت نشده');
  assert.equal(missing.length, 1);
  assert.equal(missing[0].year, 1405);
  assert.equal(missing[0].month, 9);
  assert.equal(missing[0].amount, null);
  assert.equal(missing[0].severity, 'info');
  assert.equal(missing[0].route, '/payments');
});

test('ماه جاری بدون واریزی خطا نیست (هنوز تمام نشده)', () => {
  const items = findMistakes(base(), TODAY_AZAR);
  assert.equal(items.filter((i) => i.title.includes('واریزی این ماه ثبت نشده')).length, 0);
});

test('واریزی ناقص ماه گذشته: هشدار با مبلغ کسری', () => {
  const items = findMistakes(base({ payments: [payment({ amount: 500 })] as never }), TODAY_DEY);
  const short = items.find((i) => i.title === '۱ واریزی ناقص');
  assert.ok(short);
  assert.equal(short!.severity, 'warning');
  assert.equal(short!.amount, 1500);
});

test('واریزی بیشتر از مقرر: هشدار (احتمال صفر اضافه)', () => {
  const items = findMistakes(base({ payments: [payment({ amount: 20000 })] as never }), TODAY_AZAR);
  assert.ok(items.some((i) => i.title === '۱ واریزی بیشتر از مقرر' && i.amount === 18000));
});

test('ثبت دوباره: همان عضو، ماه و مبلغ', () => {
  const items = findMistakes(
    base({ payments: [payment({ id: 'a' }), payment({ id: 'b', trackingNumber: null })] as never }),
    TODAY_AZAR,
  );
  assert.ok(items.some((i) => i.title === 'احتمال ثبت دوباره'));
});

test('شماره پیگیری تکراری در واریزی: خطا', () => {
  const items = findMistakes(
    base({ payments: [payment({ id: 'a', trackingNumber: 'T1' }), payment({ id: 'b', month: 8, trackingNumber: 'T1' })] as never }),
    TODAY_AZAR,
  );
  assert.ok(items.some((i) => i.title === 'شماره پیگیری تکراری' && i.severity === 'error'));
});

test('واریزی برای عضوِ ناموجود: خطا', () => {
  const items = findMistakes(base({ payments: [payment({ memberId: 'ghost' })] as never }), TODAY_AZAR);
  assert.ok(items.some((i) => i.title === 'واریزی بدون عضو' && i.severity === 'error'));
});

test('اقساط اعلامی بدون فیش: هشدار نمی‌دهد', () => {
  const loan = {
    id: 'L1', borrowerName: 'x', memberUsername: null, borrowerType: 'other', principal: 3000, profit: 0,
    installments: 3, disbursedAt: '2026-08-01', paidInstallments: 2, notes: '', status: 'active',
  };
  const receipts = [{ id: 'r1', loanId: 'L1', date: '2026-10-01', amount: 1000, trackingNumber: 'x', notes: '' }];
  const items = findMistakes(base({ loans: [loan] as never, installmentReceipts: receipts as never }), TODAY_AZAR);
  // اقساط (تعداد اعلامی در برابر فیش) جزو اشتباهات نیست؛ وام‌های پرداخت‌شده بی‌فیش هشدار نمی‌دهند
  assert.equal(items.filter((i) => i.category === 'loan' && i.title.includes('قسط')).length, 0);
});

test('فیش برای وام ناموجود: خطا', () => {
  const receipts = [{ id: 'r9', loanId: 'NOPE', date: '2026-10-01', amount: 1000, trackingNumber: null, notes: '' }];
  const items = findMistakes(base({ installmentReceipts: receipts as never }), TODAY_AZAR);
  assert.ok(items.some((i) => i.title === 'فیش قسط بدون وام' && i.severity === 'error'));
});

test('هزینهٔ صفر و هزینهٔ بدون تاریخ', () => {
  const expenses = [
    { id: 'e1', date: null, title: 'کرایه', amount: 0, category: '', trackingNumber: null, notes: '', receiptImage: null },
  ];
  const items = findMistakes(base({ expenses: expenses as never }), TODAY_AZAR);
  assert.ok(items.some((i) => i.title === 'مبلغ هزینه صفر یا منفی' && i.severity === 'error'));
  assert.ok(items.some((i) => i.title === 'هزینه بدون تاریخ'));
});

test('داده‌های سالم: بدون خطا', () => {
  const items = findMistakes(base({ payments: [payment({})] as never }), TODAY_AZAR);
  // مغایرت مانده در این فیکسچر (تنظیمات صفر) طبیعی است؛ فقط خطاهای سوابق بررسی می‌شوند
  const records = items.filter((i) => i.category !== 'balance');
  assert.equal(countBySeverity(records).error, 0);
});

test('کد عضو تکراری: خطا', () => {
  const dup = base();
  dup.members.push({ ...dup.members[0], id: 'm2', username: 'N002' });
  const items = findMistakes(dup, TODAY_AZAR);
  assert.ok(items.some((i) => i.title === 'کد عضو تکراری'));
});

test('چند عضوِ جاافتاده در یک ماه: یک مورد (نه یک مورد برای هر نفر)', () => {
  const twoMembers = base({
    members: [
      { ...base().members[0] },
      { ...base().members[0], id: 'm2', code: 'N002', username: 'N002', fullName: 'رضا' },
    ] as never,
  });
  const items = findMistakes(twoMembers, TODAY_DEY).filter((i) => i.year === 1405 && i.month === 9 && i.category === 'payment');
  const missing = items.filter((i) => i.severity === 'info');
  assert.equal(missing.length, 1);
  assert.equal(missing[0].amount, null);
  assert.ok(missing[0].title.startsWith('۲ '));
});

test('قسط معوق و مغایرت مانده در این بخش نیستند', () => {
  const items = findMistakes(base(), TODAY_DEY);
  assert.equal(items.some((i) => i.category === 'balance'), false);
  assert.equal(items.some((i) => i.title === 'قسط معوق'), false);
});
