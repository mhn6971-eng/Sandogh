/**
 * بررسی تفکیک وام‌ها، واریزی‌های عقب‌افتاده و منطق بله.
 * بردارهای مرجع: معوق ۳۰ آذر ۱۴۰۵ (وام‌های جاری ۰۹..۱۲،۱۴،۱۵) و کسری واریز N008 آذر.
 */

import assert from 'node:assert/strict';

import {
  ERA_START,
  LOAN_STATE_LABELS,
  loanSchedule,
  loanStateFor,
  overdueDeposits,
  type LoanState,
} from '../src/shared/domain/calc';
import { seedData } from './fixtures/demo-seed';
import { baleConfigured, baleMessage } from '../src/shared/utils/bale';
import { toFaDigits, formatRial } from '../src/shared/utils/format';

// روز بررسی ۳۰ آذر ۱۴۰۵ = 2026-12-21
const TODAY = '2026-12-21';
// پایان آذر (قاعدهٔ «معوق از روز بعد سررسید»): امروز ۱ دی
const LOAN_REVIEW = '2026-12-22';

const data = seedData();
const loans = data.loans;
const byId = (id: string) => {
  const loan = loans.find((l) => l.id === id);
  assert.ok(loan, `missing ${id}`);
  return loan;
};

// ————— تفکیک وضعیت وام‌ها —————
// تسویه‌شده: قسط پرداخت‌شده ≥ تعداد اقساط
// عقب‌افتاده: معوق روز بررسی > 0
// جاری: باقی
{
  const count = (s: LoanState) => loans.filter((l) => loanStateFor(l, ERA_START.year, ERA_START.month, LOAN_REVIEW) === s).length;
  // معوق صفر: وام-09..12،14،15 → جاری ۶؛ بقیه عقب‌افتاده ۱۲؛ تسویه‌شده ۰
  assert.equal(count('settled'), 0, 'no settled loans yet');
  assert.equal(count('active'), 6, 'active loans = 09..12,14,15');
  assert.equal(count('overdue'), 12, 'overdue loans = 12');
  assert.equal(LOAN_STATE_LABELS.settled, 'تسویه‌شده');

  // وام جاری نمونه: وام-09 (پرداخت ۳ از ۱۰، معوق صفر)
  assert.equal(loanStateFor(byId('وام-09'), ERA_START.year, ERA_START.month, LOAN_REVIEW), 'active');
  // وام عقب‌افتاده نمونه: وام-01 (معوق ۳۶۰م)
  assert.equal(loanStateFor(byId('وام-01'), ERA_START.year, ERA_START.month, LOAN_REVIEW), 'overdue');
  assert.equal(loanSchedule(byId('وام-01'), ERA_START.year, ERA_START.month, LOAN_REVIEW).overdueAmount, 360_000_000);
  // اگر وام-09 همهٔ اقساط را بدهد → تسویه‌شده
  assert.equal(loanStateFor({ ...byId('وام-09'), paidInstallments: 10 }, ERA_START.year, ERA_START.month, LOAN_REVIEW), 'settled');
  // ماندهٔ وام-09 بعد از ۳ قسط: ۷×۳۶۰م = ۲٬۵۲۰م
  assert.equal(loanSchedule(byId('وام-09'), ERA_START.year, ERA_START.month).remainingTotal, 7 * 360_000_000);
}

// ————— واریزی‌های عقب‌افتاده (فقط ماه‌های تمام‌شده — ماه جاری «در انتظار» است) —————
{
  // در ۳۰ آذر (ماه جاری): هنوز «عقب‌افتاده» نیست — طبق قاعدهٔ رنگ‌ها (روز ۱ تا ۳۰ = در انتظار)
  const rowsMid = overdueDeposits(data, TODAY);
  assert.equal(rowsMid.length, 0, 'current month is never overdue');

  // ماهی که ردیف واریز ندارد «ثبت نشده» است و بدهی نمی‌سازد
  assert.equal(overdueDeposits(data, '2026-12-22').length, 0, 'missing row is not a shortage');
  // N008 برای آذر ۱۰م ثبت کرده: بعد از پایان ماه، ۳۰م کسری دارد
  const withRow = { ...data, payments: [...data.payments, { id: 'low-9', memberId: 'N008', year: 1405, month: 9, amount: 10_000_000, depositDate: null, method: null, trackingNumber: null, receiptImage: null, notes: '', review: 'confirmed', reviewedAt: null } as const] };
  const rows = overdueDeposits(withRow, '2026-12-22');
  assert.equal(rows.length, 1, 'only N008 has a shortage for Azar');
  assert.equal(rows[0].member.username, 'N008');
  assert.equal(rows[0].month, ERA_START.month);
  // N008 یک سهم دارد: مقرر آذر ۴۰م، واریز ۱۰م → کسری ۳۰م
  assert.equal(rows[0].due, 40_000_000);
  assert.equal(rows[0].paid, 10_000_000);
  assert.equal(rows[0].shortage, 30_000_000);
}

// ————— پیام بله —————
{
  const msg = baleMessage({ memberName: 'عضو نمونه ۰۱', username: 'N008', year: 1405, month: 9, amount: 880_000_000, notes: 'کارت به کارت' });
  assert.ok(msg.includes('عضو نمونه ۰۱'));
  assert.ok(msg.includes('N008'));
  assert.ok(msg.includes(formatRial(880_000_000)));
  assert.ok(msg.includes(toFaDigits(1405)));
  assert.ok(msg.includes('کارت به کارت'));

  assert.equal(baleConfigured({ token: '', channelId: '' }), false);
  assert.equal(baleConfigured({ token: '123:abc', channelId: '' }), false);
  assert.equal(baleConfigured({ token: '123:abc', channelId: '@fund' }), true);
}

console.log('breakdown tests passed ✓');
