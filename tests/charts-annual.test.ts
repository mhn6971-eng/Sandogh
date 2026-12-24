/** آزمون دادهٔ نمودارها + گزارش سالانه */
import assert from 'node:assert';

import { annualReport, catmullRomPath, loansStatusChart, memberGrowthSeries, memberTrendSeries, membersDepositsChart, monthlyDepositsChart, niceTicks } from '../src/shared/domain/charts';
import { monthlyReport, paidOfMember } from '../src/shared/domain/calc';
import { SETTINGS, seedAccounts, seedLoans, seedMembers, seedPayments } from './fixtures/demo-seed';
import type { AppData } from '../src/shared/domain/types';

function makeData(): AppData {
  const members = seedMembers();
  return {
    version: 1,
    settings: { ...SETTINGS },
    members,
    payments: seedPayments(),
    loans: seedLoans(),
    expenses: [],
    installmentReceipts: [],
    loanChecks: [],
    notifications: [],
    accounts: seedAccounts(members),
    messages: [],
    loanRequests: [],
    balanceReviews: [],
  };
}

const TODAY = '2026-12-22';

// نمودار واریز ماهانه = جمع paidOfMember همان ماه
{
  const d = makeData();
  const chart = monthlyDepositsChart(d, 6, TODAY);
  for (const bar of chart) {
    const [y, m] = bar.label.split('/').map(Number);
    let expected = 0;
    for (const member of d.members) expected += paidOfMember(d.payments, member.id, y, m);
    assert.strictEqual(bar.value, expected, `جمع ماه ${bar.label} باید درست باشد`);
    const mr = monthlyReport(d, y, m, TODAY);
    const mrPaid = mr.rows.reduce((s, r) => s + r.paid, 0);
    assert.strictEqual(bar.value, mrPaid, `نمودار با گزارش ماهانه یکی باشد (${bar.label})`);
  }
}
console.log('نمودار واریز ماهانه: ✓');

// سهم اعضا: نزولی + جمع = کل واریزهای تأییدشده
{
  const d = makeData();
  const chart = membersDepositsChart(d);
  for (let i = 1; i < chart.length; i += 1) assert.ok(chart[i - 1].value >= chart[i].value, 'نزولی باشد');
  const total = chart.reduce((s, b) => s + b.value, 0);
  const expected = d.payments.filter((p) => p.review === 'confirmed').reduce((s, p) => s + p.amount, 0);
  assert.strictEqual(total, expected, 'جمع نمودار = کل واریزهای تأییدشده');
}
console.log('نمودار سهم اعضا: ✓');

// وضعیت وام‌ها: جمع ستون‌ها = جمع اصلِ همهٔ وام‌ها
{
  const d = makeData();
  const chart = loansStatusChart(d, TODAY);
  const total = chart.reduce((s, b) => s + b.value, 0);
  const expected = d.loans.reduce((s, l) => s + l.principal, 0);
  assert.strictEqual(total, expected, 'جمع ستون‌های وام = جمع اصل وام‌ها');
  assert.strictEqual(chart.length, 3, 'سه وضعیت');
}
console.log('نمودار وضعیت وام‌ها: ✓');

// گزارش سالانه: جمع ماه‌ها = کل سال
{
  const d = makeData();
  const y = 1405;
  const annual = annualReport(d, y);
  const byMonth = annual.depositsByMonth.reduce((s, b) => s + b.value, 0);
  assert.strictEqual(byMonth, annual.depositsTotal, 'جمع ماه‌ها = کل واریز سال');
  const expected = d.payments
    .filter((p) => p.year === y && p.review === 'confirmed')
    .reduce((s, p) => s + p.amount, 0);
  assert.strictEqual(annual.depositsTotal, expected, 'کل واریزهای تأییدشدهٔ سال درست');
  assert.strictEqual(annual.memberCount, d.members.length, 'شمار اعضا');
}
console.log('گزارش سالانه: ✓');

// سری «سود و موجودی» عضو — اعداد دستی قابل راستی‌آزمایی
{
  const member = {
    id: 'M1', code: 'M1', username: 'm1', fullName: 'عضو آزمون', fatherName: '—', shares: 2,
    phone: '', nationalId: '', joinedAt: '2026-11-01', baseUntilAban: 200_000_000,
    status: 'active' as const, closedAt: null, profileCompletedAt: null,
  };
  const d: AppData = {
    version: 1,
    settings: {
      ...SETTINGS,
      monthlyRatePerShare: 10_000_000,
      basePerShareUntilAban1405: 100_000_000,
      profitMonths: 10,
      totalContractualProfit: 1_000_000_000,
      // استخر ماهانه = 100M (خالصِ قسط‌ها: 1B ÷ 10 با نرخ 0؛ بدون قسط بانک) — موتور سود دسته ۵۱
      onLoanPrincipal: 1_000_000_000,
      onLoanMonths: 10,
      onLoanRatePercent: 0,
      fundLoanMonthlyInstallment: 0,
      fundLoanMonths: 0,
      fundLoanStartYear: 1405,
      fundLoanStartMonth: 1,
    },
    members: [member],
    payments: [
      { id: 'p1', memberId: 'M1', year: 1405, month: 9, amount: 50_000_000, depositDate: '2026-11-20', method: 'card' as const, trackingNumber: 'T1', receiptImage: null, notes: '', review: 'confirmed' as const, reviewedAt: '2026-11-20' },
      { id: 'p2', memberId: 'M1', year: 1405, month: 10, amount: 60_000_000, depositDate: '2026-12-05', method: 'card' as const, trackingNumber: 'T2', receiptImage: null, notes: '', review: 'confirmed' as const, reviewedAt: '2026-12-05' },
    ],
    loans: [], expenses: [], installmentReceipts: [], loanChecks: [], notifications: [], accounts: [], messages: [], loanRequests: [], balanceReviews: [],
  };
  // سود سهم = round(1000M ÷ 2) = 500M → ماهانه = round(500M ÷ 10) = 50M → سود عضو = 2 × 50M = 100M
  // پایه = 2 سهم × 100M = 200M
  const pts = memberGrowthSeries(d, 'M1', 1405, 10, '2026-12-22');
  assert.strictEqual(pts.length, 2, 'آذر و دی (ماه آینده پیش‌بینی نمی‌شود)');
  assert.strictEqual(pts[0].profit, 100_000_000, 'سود ماهانهٔ آذر');
  assert.strictEqual(pts[1].profit, 100_000_000, 'سود ماهانهٔ دی');
  assert.strictEqual(pts[0].balance, 350_000_000, 'موجودی آذر = 200 پایه + 50 واریز + 100 سود');
  assert.strictEqual(pts[1].balance, 510_000_000, 'موجودی دی = 200 + 110 واریز + 200 سود تجمعی');
  assert.strictEqual(pts[0].deposit, 50_000_000, 'واریزی آذر');
  assert.strictEqual(pts[1].deposit, 60_000_000, 'واریزی دی');
  assert.strictEqual(pts[0].profitGross, 100_000_000, 'سود ناخالص آذر');
  assert.strictEqual(pts[1].profitGross, 100_000_000, 'سود ناخالص دی');
}

// سود خالص و ناخالص: ماهِ صفرشده — خالص صفر، ناخالص کامل
{
  const member = {
    id: 'M1', code: 'M1', username: 'm1', fullName: 'عضو آزمون', fatherName: '—', shares: 2,
    phone: '', nationalId: '', joinedAt: '2026-11-01', baseUntilAban: 200_000_000,
    status: 'active' as const, closedAt: null, profileCompletedAt: null,
  };
  const d: AppData = {
    version: 1,
    settings: {
      ...SETTINGS,
      monthlyRatePerShare: 10_000_000,
      basePerShareUntilAban1405: 100_000_000,
      profitMonths: 10,
      totalContractualProfit: 1_000_000_000,
      // استخر ماهانه = 100M (خالصِ قسط‌ها: 1B ÷ 10 با نرخ 0؛ بدون قسط بانک) — موتور سود دسته ۵۱
      onLoanPrincipal: 1_000_000_000,
      onLoanMonths: 10,
      onLoanRatePercent: 0,
      fundLoanMonthlyInstallment: 0,
      fundLoanMonths: 0,
      fundLoanStartYear: 1405,
      fundLoanStartMonth: 1,
    },
    members: [member],
    payments: [
      // آذر: کسری (۵ از ۲۰ مقرر) → سود آذر صفر می‌شود
      { id: 'p1', memberId: 'M1', year: 1405, month: 9, amount: 5_000_000, depositDate: '2026-11-20', method: 'card' as const, trackingNumber: 'T1', receiptImage: null, notes: '', review: 'confirmed' as const, reviewedAt: '2026-11-20' },
      { id: 'p2', memberId: 'M1', year: 1405, month: 10, amount: 60_000_000, depositDate: '2026-12-05', method: 'card' as const, trackingNumber: 'T2', receiptImage: null, notes: '', review: 'confirmed' as const, reviewedAt: '2026-12-05' },
    ],
    loans: [], expenses: [], installmentReceipts: [], loanChecks: [], notifications: [], accounts: [], messages: [], loanRequests: [], balanceReviews: [],
  };
  const pts = memberGrowthSeries(d, 'M1', 1405, 10, '2026-12-22');
  assert.strictEqual(pts[0].profit, 0, 'سود خالص آذر = صفر (ماه صفرشده)');
  assert.strictEqual(pts[0].profitGross, 100_000_000, 'سود ناخالص آذر = کامل');
  assert.strictEqual(pts[1].profit, 100_000_000, 'سود خالص دی = کامل');
  assert.strictEqual(pts[1].profitGross, 100_000_000, 'سود ناخالص دی = کامل');
}
console.log('سری سود و موجودی عضو: ✓');

// سری روی دادهٔ بذری: فقط ماه‌های سپری‌شده، موجودی صعودی
{
  const d = makeData();
  const pts = memberGrowthSeries(d, d.members[0].id, 1405, 12, TODAY);
  // TODAY = 2026-12-22 = دی ۱۴۰۵ → فقط آذر و دی سپری شده‌اند
  assert.strictEqual(pts.length, 2, 'فقط ماه‌های سپری‌شده');
  for (let i = 1; i < pts.length; i += 1) {
    assert.ok(pts[i].balance >= pts[i - 1].balance, 'موجودی نزولی نمی‌شود');
    assert.ok(pts[i].profit >= 0, 'سود منفی نیست');
  }
}
console.log('سری سود و موجودی (دادهٔ بذری): ✓');

// هندسهٔ نمودار: تیک‌های مرتب + هموارسازی
{
  const t = niceTicks(250_000_000, 375_000_000, 5);
  assert.strictEqual(t.step, 25_000_000, 'گام ۲۵M مثل نمونه');
  assert.strictEqual(t.ticks[0], 250_000_000, 'شروع از مضرب گام');
  assert.ok(t.ticks.includes(375_000_000), 'بیشینه تیک می‌خورد');

  const smooth = catmullRomPath(
    [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 5 },
    ],
    6,
  );
  assert.strictEqual(smooth[0].x, 0, 'منحنی از نقطهٔ اول');
  assert.strictEqual(smooth[smooth.length - 1].x, 20, 'منحنی به نقطهٔ آخر');
  assert.strictEqual(smooth.length, 13, '۲ بازه × ۶ نمونه + نقطهٔ اول');
}
console.log('هندسهٔ نمودار (تیک‌ها + هموارسازی): ✓');



// ================= memberTrendSeries — «کل واریزی‌ها و سود کلی» از ابتدا تا الان =================
{
  const member = {
    id: 'M1', code: 'M1', username: 'm1', fullName: 'عضو آزمون', fatherName: '—', shares: 2,
    phone: '', nationalId: '', joinedAt: '2026-11-01', baseUntilAban: 200_000_000,
    status: 'active' as const, closedAt: null, profileCompletedAt: null,
  };
  const d: AppData = {
    version: 1,
    settings: {
      ...SETTINGS,
      monthlyRatePerShare: 10_000_000,
      basePerShareUntilAban1405: 100_000_000,
      profitMonths: 10,
      totalContractualProfit: 1_000_000_000,
      // استخر ماهانه = 100M (خالصِ قسط‌ها: 1B ÷ 10 با نرخ 0؛ بدون قسط بانک) — موتور سود دسته ۵۱
      onLoanPrincipal: 1_000_000_000,
      onLoanMonths: 10,
      onLoanRatePercent: 0,
      fundLoanMonthlyInstallment: 0,
      fundLoanMonths: 0,
      fundLoanStartYear: 1405,
      fundLoanStartMonth: 1,
    },
    members: [member],
    payments: [
      { id: 'p1', memberId: 'M1', year: 1405, month: 9, amount: 50_000_000, depositDate: '2026-11-20', method: 'card' as const, trackingNumber: 'T1', receiptImage: null, notes: '', review: 'confirmed' as const, reviewedAt: '2026-11-20' },
      { id: 'p2', memberId: 'M1', year: 1405, month: 10, amount: 60_000_000, depositDate: '2026-12-05', method: 'card' as const, trackingNumber: 'T2', receiptImage: null, notes: '', review: 'confirmed' as const, reviewedAt: '2026-12-05' },
    ],
    loans: [], expenses: [], installmentReceipts: [], loanChecks: [], notifications: [], accounts: [], messages: [], loanRequests: [], balanceReviews: [],
  };
  // سود ماهانه = 2×50M = 100M؛ دورهٔ تقسیم = ۱۰ ماه ← «از ابتدا» = ۱۴۰۵/۰۱؛ پایه = 200M
  const pts = memberTrendSeries(d, 'M1', 1405, 10, '2026-12-22');
  assert.strictEqual(pts.length, 10, 'دورهٔ تقسیم ۱۰ ماه: از ابتدا (۱۴۰۵/۰۱) تا ماه انتخابی (۱۴۰۵/۱۰)');
  assert.strictEqual(pts[0].year, 1405, 'سال شروع دوره');
  assert.strictEqual(pts[0].month, 1, 'ماه شروع دوره = انتخابی منهای profitMonths-1');
  // «سود کلی از ابتدا تا الان» = سود قراردادی هر نفر (memberProfit) = 2×500M دقیقاً
  assert.strictEqual(pts[pts.length - 1].profitTotal, 1_000_000_000, 'سود کلی در ماه آخر = memberProfit (کل دورهٔ تقسیم)');
  assert.strictEqual(pts[0].profitTotal, 100_000_000, 'سود کلی ماه اول = یک ماهانه');
  // «کل واریزی‌ها تا الان» = ماندهٔ پایه + جمع واریزی‌ها = totalContributions = 200M+50M+60M
  assert.strictEqual(pts[pts.length - 1].cumContrib, 310_000_000, 'کل واریزی‌ها در ماه آخر = پایه + واریزی‌ها');
  assert.strictEqual(pts[pts.length - 1].deposit, 60_000_000, 'واریزی دی');
  assert.strictEqual(pts[8].deposit, 50_000_000, 'واریزی آذر');
  assert.strictEqual(pts[8].cumContrib, 250_000_000, 'کل واریزی‌ها تا آذر = پایه + ۵۰M');
  assert.strictEqual(pts[0].cumContrib, 200_000_000, 'کل واریزی‌ها تا ماه اول = پایه');
  // ماه صفرشده: کسری آذر (۵M از ۲۰M مقرر و عقب‌افتاده) → آذر صفر می‌شود و سود کلی یک ماهانه عقب می‌ماند
  const d2 = JSON.parse(JSON.stringify(d));
  (d2.payments as any[]).forEach((x: any) => {
    if (x.memberId === 'M1' && x.year === 1405 && x.month === 9) x.amount = 5_000_000;
  });
  const pts2 = memberTrendSeries(d2, 'M1', 1405, 10, '2026-12-22');
  assert.strictEqual(pts2[pts2.length - 1].profitTotal, 900_000_000, 'ماه صفرشده: سود کلی = ۹ ماهانه (منهای آذر)');
}
console.log('سری «کل واریزی‌ها و سود کلی» از ابتدا: ✓');

console.log('🎉 آزمون نمودارها و گزارش سالانه سبز است.');
