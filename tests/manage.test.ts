/**
 * آزمون قابلیت‌های «تنظیمات»: اتمام عضویت و تسویه، تغییر مقادیر مالی، ویرایش داده‌ها.
 * اجرا: npx tsx tests/manage.test.ts
 */

import assert from 'node:assert/strict';

import {
  fundBalanceReport,
  fundLoanDueInMonth,
  fundLoanRemainingTotal,
  onLoanMonthlyInstallment,
  onLoanNetMonthly,
  isPaymentLate,
  memberActiveInMonth,
  memberReport,
  monthlyReport,
  overdueDeposits,
  dueOfMember,
} from '../src/shared/domain/calc';
import { seedData } from './fixtures/demo-seed';
import { sanitizeAppData } from '../src/shared/domain/storage';
import { isoToJalali } from '../src/shared/utils/jalali';

const data = seedData();

// ————— پیش‌فرض تاریخ‌ها —————
// 2026-12-22 = ۱۴۰۵/۱۰/۰۱ (اول دی) — ماه تسویهٔ N008 در این آزمون
{
  const t = isoToJalali('2026-12-22');
  assert.equal(t.jy, 1405);
  assert.equal(t.jm, 10);
  const t2 = isoToJalali('2027-01-22');
  assert.equal(t2.jm, 11, '2027-01-22 must be Bahman 1405');
}

// ————— memberActiveInMonth —————
{
  const n008 = data.members.find((m) => m.username === 'N008')!;
  assert.equal(memberActiveInMonth(n008, 1405, 9), true, 'active member always active');
  const closed = { ...n008, status: 'closed' as const, closedAt: '2026-12-22' }; // تسویه ۱۴۰۵/۱۰
  assert.equal(memberActiveInMonth(closed, 1405, 9), true, 'آذر (before closure) still due');
  assert.equal(memberActiveInMonth(closed, 1405, 10), true, 'closure month still due');
  assert.equal(memberActiveInMonth(closed, 1405, 11), false, 'after closure: no due');
}

// ————— اثر تسویه روی گزارش ماهانه —————
{
  const d = seedData();
  d.members = d.members.map((m) => (m.username === 'N008' ? { ...m, status: 'closed' as const, closedAt: '2026-12-22' } : m));

  const dec = monthlyReport(d, 1405, 10);
  assert.equal(dec.rows.length, 18, 'closure month still lists all 18');
  assert.ok(dec.rows.some((r) => r.member.username === 'N008'));

  const bahman = monthlyReport(d, 1405, 11);
  assert.equal(bahman.rows.length, 17, 'next month excludes closed member');
  assert.ok(!bahman.rows.some((r) => r.member.username === 'N008'));
  assert.equal(bahman.shareCount, 21, 'shares 22 − 1');
  assert.equal(bahman.totalDue, 21 * 40_000_000);
}

// ————— اثر تسویه روی واریزی‌های عقب‌افتاده —————
{
  const d = seedData();
  d.members = d.members.map((m) => (m.username === 'N008' ? { ...m, status: 'closed' as const, closedAt: '2026-12-22' } : m));
  // کسری فقط برای ماهی است که ردیف واریز دارد؛ برای آذر، دی و بهمن مبلغ ناقص ثبت می‌شود
  for (const month of [9, 10, 11]) d.payments.push({ id: `low-${month}`, memberId: 'N008', year: 1405, month, amount: 10_000_000, depositDate: null, method: null, trackingNumber: null, receiptImage: null, notes: '', review: 'confirmed', reviewedAt: null });
  // در بهمن ۱۴۰۵: آذر و دی گذشته‌اند — N008 تا پایان دی مقرر داشته (ماه تسویه)
  const rows = overdueDeposits(d, '2027-01-22');
  const n008Rows = rows.filter((r) => r.member.username === 'N008');
  assert.equal(n008Rows.length, 2, 'Azar + Dey shortages remain (closure month counted)');
  // اما از بهمن به بعد دیگر مقرری ندارد
  const later = overdueDeposits(d, '2027-02-22');
  const months = later.filter((r) => r.member.username === 'N008').map((r) => r.month);
  assert.ok(!months.includes(11), 'no Bahman due for closed member');
}

// ————— اثر تسویه روی برنامهٔ ماه بعد (موجودی) —————
{
  const d = seedData();
  const before = fundBalanceReport(d, 1405, 10, '2026-12-22');
  assert.equal(before.nextMonthDepositsExpected, 22 * 40_000_000, 'all active: 22 shares');

  d.members = d.members.map((m) => (m.username === 'N008' ? { ...m, status: 'closed' as const, closedAt: '2026-12-22' } : m));
  const after = fundBalanceReport(d, 1405, 10, '2026-12-22');
  assert.equal(after.nextMonthDepositsExpected, 21 * 40_000_000, 'closed member excluded from next month');
}

// ————— تغییر نرخ ماهانه (تنظیمات) —————
{
  const d = seedData();
  const m = d.members[0];
  assert.equal(dueOfMember(d.settings, m, 1405, 9), m.shares * 40_000_000);
  d.settings = { ...d.settings, monthlyRatePerShare: 50_000_000 };
  assert.equal(dueOfMember(d.settings, m, 1405, 9), m.shares * 50_000_000, 'rate change flows to dues');
  const rep = monthlyReport(d, 1405, 9);
  assert.equal(rep.totalDue, 22 * 50_000_000);
}

// ————— رفت‌وبرگشت ذخیره‌سازی: وضعیت عضو + درصد وام —————
{
  const d = seedData();
  d.members = d.members.map((m) => (m.username === 'N008' ? { ...m, status: 'closed' as const, closedAt: '2026-12-22' } : m));
  d.settings = { ...d.settings, defaultLoanProfitRate: 25 };
  d.payments[0].notes = 'ویرایش‌شده';
  const restored = sanitizeAppData(JSON.parse(JSON.stringify(d)));
  assert.ok(restored);
  const r008 = restored!.members.find((m) => m.username === 'N008')!;
  assert.equal(r008.status, 'closed');
  assert.equal(r008.closedAt, '2026-12-22');
  assert.equal(restored!.settings.defaultLoanProfitRate, 25);
  assert.equal(restored!.payments[0].notes, 'ویرایش‌شده');

  // دادهٔ قدیمی بدون فیلدهای جدید → پیش‌فرض‌های سالم
  const legacy = sanitizeAppData({ members: [{ id: 'X', fullName: 'قدیمی', shares: 1 }], payments: [] });
  assert.ok(legacy);
  assert.equal(legacy!.members[0].status, 'active');
  assert.equal(legacy!.members[0].closedAt, null);
}

// ————— وام صندوق (بدهی خود صندوق) — ماهانه ۱۵۰M ریال × ۳۶ ماه از دی ۱۴۰۵ —————
{
  const d = seedData();
  assert.equal(d.settings.fundLoanMonthlyInstallment, 150_000_000);
  assert.equal(d.settings.fundLoanMonths, 36);
  assert.equal(fundLoanDueInMonth(d.settings, 1405, 9), 0, 'before start (Azar)');
  assert.equal(fundLoanDueInMonth(d.settings, 1405, 10), 150_000_000, 'first installment Dey 1405');
  assert.equal(fundLoanDueInMonth(d.settings, 1408, 9), 150_000_000, '36th installment (k=35)');
  assert.equal(fundLoanDueInMonth(d.settings, 1408, 10), 0, 'after the 36-month window');
  assert.equal(fundLoanRemainingTotal(d.settings), 36 * 150_000_000, 'total remaining = 36 × 150M');
  d.settings = { ...d.settings, fundLoanPaidMonths: 5 };
  assert.equal(fundLoanRemainingTotal(d.settings), 31 * 150_000_000, 'after 5 paid: 31 left');

  // فهرست اقساط واقعی (کمی کم‌وزیاد): ماه اول پرداخت‌شده، ماه دوم ۱۵۱٫۵M، ماه‌های بعدی از مبلغ ثابت
  const dl = seedData();
  dl.settings.fundLoanInstallments = [
    { amount: 148_000_000, paid: true },
    { amount: 151_500_000, paid: false },
  ];
  assert.equal(fundLoanDueInMonth(dl.settings, 1405, 10), 148_000_000, 'قسط اول از فهرست واقعی');
  assert.equal(fundLoanDueInMonth(dl.settings, 1405, 11), 151_500_000, 'قسط دوم از فهرست واقعی');
  assert.equal(fundLoanDueInMonth(dl.settings, 1405, 12), 150_000_000, 'ماه بدون ردیف = مبلغ ثابت');
  assert.equal(
    fundLoanRemainingTotal(dl.settings),
    151_500_000 + 34 * 150_000_000,
    'باقیمانده = قسط دوم + ۳۴ ماه ثابت (اولی پرداخت‌شده)',
  );
  dl.settings.fundLoanInstallments = [
    { amount: 148_000_000, paid: true },
    { amount: 151_500_000, paid: true },
    { amount: 149_000_000, paid: false },
  ];
  assert.equal(fundLoanRemainingTotal(dl.settings), 149_000_000 + 33 * 150_000_000, 'با دو پرداخت‌شده در فهرست');

  // چرخهٔ وام ۵۰۰ میلیونی → شخص ۱۰ ماهه ۲۰٪: قسط ۶۰ میلیون تومان؛ خالص = ۴۵ میلیون تومان
  const dc = seedData();
  assert.equal(onLoanMonthlyInstallment(dc.settings), 600_000_000, 'قسط وام‌گیرنده = ۶۰۰M ریال (۶۰M تومان)');
  assert.equal(onLoanNetMonthly(dc.settings, 1405, 10), 450_000_000, 'سود قابل تقسیم = ۴۵۰M ریال (۴۵M تومان)');
  dc.settings.onLoanMonths = 0;
  assert.equal(onLoanMonthlyInstallment(dc.settings), 0, 'بدون ماه = صفر');

  // بدهی صندوق از گزارش موجودی حذف شد: پیش‌بینی ماه بعد قسط وام صندوق را کم نمی‌کند
  const withLoan = fundBalanceReport(seedData(), 1405, 9);
  const d0 = seedData();
  d0.settings = { ...d0.settings, fundLoanMonthlyInstallment: 0 };
  const withoutLoan = fundBalanceReport(d0, 1405, 9);
  assert.equal(
    withLoan.nextMonthExpectedEnd,
    withoutLoan.nextMonthExpectedEnd,
    'next-month prediction ignores the fund-loan installment (debt removed from balance)',
  );
  assert.equal(withLoan.fundLoanInstallmentNextMonth, 150_000_000);
  assert.equal(withoutLoan.fundLoanInstallmentNextMonth, 0);
}

// ————— پرداخت با تأخیر (واریز ماه خودش را در ماه بعد ریخته) —————
{
  const base = {
    id: 'p1',
    memberId: 'N001',
    year: 1405,
    month: 9,
    amount: 1,
    method: null,
    trackingNumber: null,
    receiptImage: null,
    notes: '',
    review: 'confirmed' as const,
    reviewedAt: null,
  };
  assert.equal(isPaymentLate({ ...base, depositDate: '2026-12-25' }), true, 'paid in Dey for Azar = late');
  assert.equal(isPaymentLate({ ...base, depositDate: '2026-12-06' }), false, 'paid within Azar = on time');
  assert.equal(isPaymentLate({ ...base, depositDate: null }), false, 'no date = not judged');
}


// ————— کارنامه بعد از تسویه: نه مقرری افسانه‌ای، نه سود ادامه‌دار —————
{
  const d = seedData();
  d.members = d.members.map((m) => (m.username === 'N008' ? { ...m, status: 'closed' as const, closedAt: '2027-01-22' } : m)); // تسویه 1405/11
  const n008 = d.members.find((m) => m.username === 'N008')!;
  const rep = memberReport(d, n008.id, 1405, 12, '2027-03-22')!;
  const row12 = rep.rows.find((r) => r.year === 1405 && r.month === 12)!;
  assert.equal(row12.due, 0, 'after closure: no due in memberReport');
  assert.equal(row12.shortage ?? 0, 0, 'after closure: no shortage');
  assert.equal(row12.status, 'future', 'after closure: row is neutral');
  assert.equal(rep.monthProfit, 0, 'after closure: no month profit');
  const row11 = rep.rows.find((r) => r.year === 1405 && r.month === 11)!;
  assert.equal(row11.due, n008.shares * 40_000_000, 'closure month still due');
  // ماه بعد از تسویه: استخر فقط بین سهم‌های فعال تقسیم می‌شود (بدون نشت)
  // («دی» با این تاریخ هنوز تمام نشده → سود صفر نمی‌شود)
  const other = d.members.find((m) => m.status !== 'closed')!;
  const repOther = memberReport(d, other.id, 1405, 12, '2027-03-01')!;
  const activeShares = d.members.filter((mm) => memberActiveInMonth(mm, 1405, 12)).reduce((s2, mm) => s2 + mm.shares, 0);
  assert.equal(repOther.monthProfit, Math.round((450_000_000 * other.shares) / activeShares), 'pool splits among active shares only');
  assert.equal(repOther.distributedProfit > 0, true, 'active member keeps earning');
}

console.log('manage tests passed ✓');
