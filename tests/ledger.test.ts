/** آزمون کیف پول و تاریخچهٔ تراکنش‌های عضو (ledger) */
import assert from 'node:assert';

import { fundLedger, groupLedgerByMonth, memberLedger } from '../src/shared/domain/ledger';
import { cashReconciliation, memberReport } from '../src/shared/domain/calc';
import { SETTINGS, seedAccounts, seedData, seedLoans, seedMembers, seedPayments } from './fixtures/demo-seed';
import type { AppData, Payment } from '../src/shared/domain/types';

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

// تراکمی = پایه + واریزهای تأییدشده — سازگار با memberReport
{
  const d = makeData();
  const member = d.members.find((m) => m.username === 'N008')!;
  const ledger = memberLedger(d, member, TODAY);
  const report = memberReport(d, member.id, 1405, 9);
  assert.strictEqual(ledger.balance, report!.totalContributions, 'ماندهٔ تراکمی باید = کل واریزی گزارش عضو باشد');
  assert.ok(ledger.balance >= member.baseUntilAban, 'مانده حداقل پایه است');
}
console.log('سازگاری ماندهٔ تراکمی با گزارش عضو: ✓');

// وام: بدون اثر در مانده
{
  const d = makeData();
  const member = d.members.find((m) => m.username === 'N008')!;
  const ledger = memberLedger(d, member, TODAY);
  const loanRows = ledger.rows.filter((r) => r.kind === 'loan_received' || r.kind === 'loan_installment');
  for (const r of loanRows) assert.strictEqual(r.balanceDelta, 0, 'ردیف وام نباید مانده را تغییر دهد');
  if (ledger.totals.loanReceived > 0) {
    assert.ok(loanRows.length > 0, 'اگر وام هست ردیف وام باید باشد');
  }
}
console.log('عدم اثر وام در مانده: ✓');

// دسته‌ها جدا: هر ردیف برچسب دستهٔ خودش را دارد
{
  const d = makeData();
  const member = d.members[0];
  const ledger = memberLedger(d, member, TODAY);
  for (const r of ledger.rows) {
    assert.ok(r.label.length > 0, 'برچسب ردیف خالی نیست');
    if (r.kind === 'deposit') assert.ok(r.balanceDelta === r.amount, 'واریز تأییدشده = اثر کامل در مانده');
    if (r.kind === 'pending' || r.kind === 'shortage') {
      assert.strictEqual(r.balanceDelta, 0, `${r.kind} نباید مانده را عوض کند`);
    }
  }
  // ترتیب زمانی صعودی
  for (let i = 1; i < ledger.rows.length; i += 1) {
    const a = ledger.rows[i - 1];
    const b = ledger.rows[i];
    const key = (r: typeof a) => r.year * 100 + r.month;
    assert.ok(key(a) <= key(b), 'ردیف‌ها باید به ترتیب زمانی باشند');
  }
}
console.log('جدا بودن دسته‌ها + ترتیب زمانی: ✓');

// سود در دفتر عضو ردیف ندارد — نه با دادهٔ کامل، نه با دادهٔ خود عضو (قبلاً آنجا کل سود صندوق به نام یک نفر می‌آمد)
{
  const d = makeData();
  for (const member of d.members) {
    const view = { ...d, members: [member], payments: d.payments.filter((p) => p.memberId === member.id), loans: d.loans.filter((l) => l.memberUsername === member.username) };
    for (const data of [d, view]) {
      const rows = memberLedger(data, member, '2027-03-22').rows;
      assert.ok(rows.length > 0 && rows.every((r) => !r.label.includes('سود')), `${member.username}: ردیف سود نباید باشد`);
    }
  }
}
console.log('بدون ردیف سود در دفتر عضو: ✓');

// واریز چندنوبتی = چند ردیف
{
  const d = makeData();
  const member = d.members.find((m) => m.username === 'N008')!;
  const extra: Payment = {
    id: 'p-extra',
    memberId: member.id,
    year: 1405,
    month: 9,
    amount: 5_000_000,
    depositDate: null,
    method: null,
    trackingNumber: null,
    receiptImage: null,
    notes: '',
    review: 'confirmed',
    reviewedAt: null,
  };
  const extra2: Payment = { ...extra, id: 'p-extra-2', amount: 7_000_000 };
  d.payments = [...d.payments, extra, extra2];
  const ledger = memberLedger(d, member, TODAY);
  const sepRows = ledger.rows.filter((r) => r.year === 1405 && r.month === 9 && r.kind === 'deposit' && r.amount >= 5_000_000);
  assert.strictEqual(sepRows.length, 2, 'هر واریز باید ردیف جدا داشته باشد (دو واریز = دو ردیف)');
}
console.log('واریز چندنوبتی = چند ردیف: ✓');


// ————— دفتر عضو بعد از تسویه: بدون ردیف کسری افسانه‌ای —————
{
  const d = seedData();
  d.members = d.members.map((mm) => (mm.username === 'N008' ? { ...mm, status: 'closed' as const, closedAt: '2027-01-22' } : mm)); // تسویه 1405/11
  const n008 = d.members.find((mm) => mm.username === 'N008')!;
  const led = memberLedger(d, n008, '2027-03-22');
  const lateRows = led.rows.filter((r) => r.year * 12 + r.month > 1405 * 12 + 11 && r.kind === 'shortage');
  assert.equal(lateRows.length, 0, 'ledger: no shortage rows after closure month');
}

// دفتر تراکنش‌های «موجودی کل» — با جزئیات و اثر هر ردیف
{
  const d = makeData();
  const fund = fundLedger(d, TODAY);
  const rec = cashReconciliation(d, TODAY);
  assert.ok(Math.abs(fund.balance - rec.computed) < 1, 'موجودی کلِ دفتر باید = ماندهٔ محاسبه‌شدهٔ تطبیق حساب باشد');
  assert.strictEqual(fund.totals.opening, rec.openingFromMembers, 'ماندهٔ اولیه = پایهٔ اعضا');
  assert.strictEqual(fund.totals.deposits, rec.depositsConfirmed, 'واریزهای تأییدشده = ردیف‌های تأییدشده');
  assert.ok(Math.abs(fund.totals.profitCollected - rec.profitPortionPaid) < 1, 'سودِ اقساط وصول‌شده = سودِ اقساط پرداخت‌شده');
  assert.strictEqual(fund.totals.expenses, rec.expenses, 'هزینه‌ها');
  assert.strictEqual(fund.totals.bankPaid, rec.bankPaid, 'اقساط بانکِ پرداخت‌شده');
  assert.ok(fund.rows.some((r) => r.kind === 'opening'), 'ردیف ماندهٔ اولیه هست');
  assert.ok(fund.rows.some((r) => r.kind === 'deposit' || r.kind === 'pending'), 'ردیف واریزها هست');
  assert.ok(fund.rows.every((r) => r.kind === 'loan_given' ? r.balanceDelta === 0 : true), 'وام پرداختی بدون اثر در موجودی است');
}
console.log('دفتر تراکنش‌های موجودی کل: ✓');

console.log('🎉 آزمون کیف پول سبز است.');

// groupLedgerByMonth — دسته‌بندی ترتیبی ماه به ماه
{
  const rows = [
    { year: 1405, month: 9, v: 'a' },
    { year: 1405, month: 9, v: 'b' },
    { year: 1405, month: 10, v: 'c' },
    { year: 1405, month: 10, v: 'd' },
    { year: 1405, month: 11, v: 'e' },
  ];
  const groups = groupLedgerByMonth(rows);
  assert.equal(groups.length, 3, 'سه ماه جدا می‌شود');
  assert.deepEqual(
    groups.map((g) => [g.year, g.month, g.rows.length]),
    [
      [1405, 9, 2],
      [1405, 10, 2],
      [1405, 11, 1],
    ],
    'ترتیب و تعداد ردیف‌ها حفظ می‌شود',
  );
  assert.deepEqual(
    groups.flatMap((g) => g.rows.map((r) => r.v)),
    ['a', 'b', 'c', 'd', 'e'],
    'ترتیب ورود ردیف‌ها در هر دسته حفظ می‌شود',
  );
  console.log('groupLedgerByMonth: ✓');
}

// ————— واریزِ «برگشت‌خورده» نباید در «در انتظار بررسی» حساب شود —————
{
  const d = seedData();
  const member = d.members.find((mm) => mm.username === 'N014')!;
  const basePending = memberLedger(d, member, TODAY).totals.pending;
  const baseFundPending = fundLedger(d, TODAY).totals.pending;
  // یک واریز تستی ۱۰ ریالی که «رد» شده
  d.payments.push({ ...d.payments[0], id: 'test-rejected', memberId: member.id, amount: 10, review: 'rejected' as const });

  const led = memberLedger(d, member, TODAY);
  assert.equal(led.totals.pending, basePending, 'برگشت‌خورده نباید در جمع «در انتظار بررسی» عضو بیاید');
  const row = led.rows.find((r) => r.status === 'برگشت‌خورده');
  assert.ok(row, 'ردیفِ برگشت‌خورده در دفتر عضو هست (با وضعیت درست)');
  assert.equal(row!.kind, 'rejected', 'نوع ردیف = rejected (نه pending)');
  assert.equal(row!.balanceDelta, 0, 'برگشت‌خورده اثری در مانده ندارد');

  const fund = fundLedger(d, TODAY);
  assert.equal(fund.totals.pending, baseFundPending, 'برگشت‌خورده نباید در جمع «در انتظار بررسی» صندوق بیاید');
  const frow = fund.rows.find((r) => r.status === 'برگشت‌خورده');
  assert.ok(frow && frow.kind === 'rejected', 'ردیفِ برگشت‌خورده در دفتر صندوق هم با نوع درست هست');
  console.log('واریز برگشت‌خورده خارج از «در انتظار بررسی»: ✓');
}
