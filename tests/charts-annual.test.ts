/** آزمون دادهٔ نمودارها + گزارش سالانه */
import assert from 'node:assert';

import { annualReport, loansStatusChart, membersDepositsChart, monthlyDepositsChart } from '../src/shared/domain/charts';
import { monthlyReport, paidOfMember } from '../src/shared/domain/calc';
import { SETTINGS, seedAccounts, seedLoans, seedMembers, seedPayments } from '../src/shared/domain/seed';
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

console.log('🎉 آزمون نمودارها و گزارش سالانه سبز است.');
