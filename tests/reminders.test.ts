/**
 * آزمون‌های یادآورهای خودکار (روز ۱ و ۵ واریز ماهانه + یک روز قبل از قسط وام).
 */

import assert from 'node:assert';

import {
  REMINDER_MONTHLY_BODY,
  filterNewSeeds,
  loanInstallmentReminders,
  monthlyDepositReminders,
  reminderLoanBody,
} from '../src/shared/domain/reminders';
import type { Loan, Member, Payment, InstallmentReceipt } from '../src/shared/domain/types';

const member = (id: string, opts: Partial<Member> = {}): Member => ({
  id,
  code: id,
  username: id,
  fullName: `عضو ${id}`,
  fatherName: '',
  shares: 1,
  phone: '',
  nationalId: '',
  joinedAt: null,
  baseUntilAban: 0,
  status: 'active',
  closedAt: null,
  profileCompletedAt: '2026-01-01',
  ...opts,
});

const payment = (memberId: string, year: number, month: number, review: Payment['review']): Payment => ({
  id: `p-${memberId}-${year}-${month}-${review}`,
  memberId,
  year,
  month,
  amount: 40_000_000,
  depositDate: null,
  method: null,
  trackingNumber: null,
  receiptImage: null,
  notes: '',
  review,
  reviewedAt: review === 'pending' ? null : '2026-01-01',
});

/* ---------- واریز ماهانه ---------- */
{
  const members = [member('N001'), member('N002'), member('N003'), member('N004', { status: 'closed' })];
  const payments: Payment[] = [
    payment('N001', 1405, 10, 'confirmed'), // پرداخت کرده → بدون یادآور
    payment('N003', 1405, 10, 'pending'), // هنوز تأیید نشده → یادآور می‌گیرد
  ];

  // روز اول ماه
  const day1 = monthlyDepositReminders(members, payments, 1405, 10, 1);
  assert.strictEqual(day1.length, 2, 'day1: only N002 + N003');
  assert.deepStrictEqual(
    day1.map((s) => s.toMemberId).sort(),
    ['N002', 'N003'],
    'day1: members without confirmed payment',
  );
  assert.strictEqual(day1[0].body, REMINDER_MONTHLY_BODY, 'day1: body text');

  // روز پنجم — همان‌ها که هنوز نپرداخته‌اند؛ اگر کسی یکم واریز کرده باشد نمی‌گیرد
  const day5 = monthlyDepositReminders(members, [...payments, payment('N002', 1405, 10, 'confirmed')], 1405, 10, 5);
  assert.deepStrictEqual(day5.map((s) => s.toMemberId), ['N003'], 'day5: paid members excluded');

  // روزهای دیگر ماه: هیچ یادآوری نمی‌رود
  assert.strictEqual(monthlyDepositReminders(members, payments, 1405, 10, 3).length, 0, 'day3: no reminders');
  assert.strictEqual(monthlyDepositReminders(members, payments, 1405, 10, 20).length, 0, 'day20: no reminders');

  // برچسب‌ها یکتا و متمایز بین روز ۱ و ۵
  assert.notStrictEqual(day1[0].tag, day5[0]?.tag ?? '', 'tags differ per day');
}

/* ---------- قسط وام ---------- */
{
  const loan = (id: string, username: string): Loan => ({
    id,
    borrowerName: `عضو ${username}`,
    memberUsername: username,
    borrowerType: 'member',
    principal: 1_200_000_000,
    profit: 360_000_000,
    installments: 12,
    disbursedAt: '2026-01-01',
    paidInstallments: 0,
    notes: '',
  });
  const loans = [loan('L1', 'N001'), loan('L2', 'N002')];
  const receipts: InstallmentReceipt[] = [];

  // تاریخ دقیق سررسید قسط اول = تاریخ پرداخت + ۱ ماه (۲۰۲۶-۰۱-۳۱) → یادآور باید یک روز قبل (۲۰۲۶-۰۱-۳۰) باشد
  const seeds = loanInstallmentReminders(loans, receipts, '2026-01-30');
  assert.strictEqual(seeds.length, 2, 'loan: one reminder per loan on day before due');
  assert.ok(seeds.every((s) => s.body.includes('فردا')), 'loan: body mentions tomorrow');
  assert.ok(seeds[0].tag.startsWith('rem:loan:L'), 'loan: tag per loan+installment');

  // روزهای دیگر یادآوری نیست
  assert.strictEqual(loanInstallmentReminders(loans, receipts, '2026-01-29').length, 0, 'loan: other days silent');
  assert.strictEqual(loanInstallmentReminders(loans, receipts, '2026-01-31').length, 0, 'loan: due day itself silent');

  // اگر قسط پرداخت شده باشد (رسید تأییدشده)، یادآور نمی‌رود
  const paidReceipts: InstallmentReceipt[] = [
    {
      id: 'r1',
      loanId: 'L1',
      date: '2026-01-30',
      amount: 130_000_000,
      trackingNumber: null,
      notes: '',
    },
  ];
  const seeds2 = loanInstallmentReminders(loans, paidReceipts, '2026-01-30');
  assert.deepStrictEqual(seeds2.map((s) => s.toMemberId), ['N002'], 'loan: paid installment excluded');
}

/* ---------- عدم تکرار ---------- */
{
  const seeds = [
    { tag: 'rem:dep:N001:1405-10:1', toMemberId: 'N001', body: REMINDER_MONTHLY_BODY },
    { tag: 'rem:dep:N002:1405-10:1', toMemberId: 'N002', body: REMINDER_MONTHLY_BODY },
  ];
  const fresh = filterNewSeeds(seeds, ['rem:dep:N001:1405-10:1', null, undefined]);
  assert.strictEqual(fresh.length, 1, 'dedupe: already-sent filtered');
  assert.strictEqual(fresh[0].toMemberId, 'N002', 'dedupe: keeps new ones');
}

assert.strictEqual(
  reminderLoanBody('فردا').includes('مدیر صندوق قرض‌الحسنه شب‌زنده‌داران'),
  true,
  'loan body signature',
);

console.log('reminders.test: همهٔ آزمون‌ها سبز شد ✓');
