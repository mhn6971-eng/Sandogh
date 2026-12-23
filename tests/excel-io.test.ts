import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  checkInstallmentReceipt,
  fundPosition,
  installmentStates,
  isLoanPlanned,
  loanReport,
  overdueList,
  memberTotalDeposits,
  perSharePosition,
  profitOfShares,
  recordedShortage,
  rateOf,
  scheduledPerShareThrough,
  withReceiptPaidCounts,
} from '../src/shared/domain/calc';
import { buildFundWorkbook, parseFundWorkbook, planImport, type ImportSection } from '../src/shared/domain/excel-io';
import { sanitizeAppData } from '../src/shared/domain/storage';
import { seedData } from '../src/shared/domain/seed';
import type { AppData, InstallmentReceipt, Loan, Member, Payment } from '../src/shared/domain/types';
import { buildBackupJson } from '../src/shared/utils/backup';
import { jalaliToISO } from '../src/shared/utils/jalali';
import { readXlsx, writeXlsx } from '../src/shared/utils/xlsx';

const TODAY = '2026-12-23'; // ۱۴۰۵/۱۰/۰۲
const M = 1_000_000;
const ALL = new Set<ImportSection>(['members', 'deposits', 'loans', 'receipts', 'expenses', 'bank', 'rates']);
const iso = (jy: number, jm: number, jd: number) => jalaliToISO({ jy, jm, jd });

// دادهٔ ساختگی: ۲ عضو (۳ سهم)، ۴ وام
const member = (code: string, shares: number): Member => ({
  id: code, code, username: code, fullName: `عضو ${code}`, fatherName: '', shares, phone: '', nationalId: '',
  joinedAt: null, baseUntilAban: shares * 915 * M, status: 'active', closedAt: null, profileCompletedAt: null,
});
const deposit = (memberId: string, month: number, amount: number, depositDate: string | null): Payment => ({
  id: `p-${memberId}-${month}`, memberId, year: 1405, month, amount, depositDate, method: null, trackingNumber: null,
  receiptImage: null, notes: '', review: 'confirmed', reviewedAt: TODAY,
});
const loan = (id: string, patch: Partial<Loan>): Loan => ({
  id, borrowerName: `گیرنده ${id}`, memberUsername: null, borrowerType: 'other', principal: 1000 * M, profit: 200 * M,
  installments: 10, disbursedAt: iso(1405, 7, 5), paidInstallments: 1, notes: '', ...patch,
});
const receipt = (loanId: string, installmentNo: number, amount: number, date: string, trackingNumber: string | null = null): InstallmentReceipt => ({
  id: `r-${loanId}-${installmentNo}-${amount}`, loanId, installmentNo, amount, date, trackingNumber, notes: '',
});
const fund = (): AppData => {
  const d = seedData();
  return {
    ...d,
    settings: { ...d.settings, announcedAccountBalance: 500 * M, bankBaseDate: iso(1405, 9, 25) },
    members: [member('N001', 2), member('N002', 1)],
    payments: [deposit('N001', 9, 80 * M, iso(1405, 9, 15)), deposit('N002', 9, 40 * M, iso(1405, 9, 15)), deposit('N002', 10, 40 * M, iso(1405, 10, 1))],
    loans: [
      loan('وام-01', { borrowerName: 'عضو N001', memberUsername: 'N001', borrowerType: 'member' }),
      loan('وام-02', { paidInstallments: 0, disbursedAt: iso(1405, 8, 30) }),
      loan('وام-03', { paidInstallments: 0, disbursedAt: iso(1405, 10, 5), disbursement: 'planned' }),
    ],
    installmentReceipts: [receipt('وام-01', 2, 50 * M, iso(1405, 9, 20))],
    expenses: [],
  };
};

test('نقد، طلب، دارایی و سود: گردش تا تاریخ مبنا دوباره شمرده نمی‌شود', () => {
  const pos = fundPosition(fund(), TODAY);
  assert.equal(pos.cash, 540 * M, 'فقط واریز ۱ دی بعد از تاریخ مبناست');
  assert.equal(pos.receivables, 9 * 120 * M - 50 * M + 1200 * M, 'وصول جزئی فقط طلب را کم می‌کند؛ وام آینده طلب نیست');
  assert.equal(pos.plannedLoanPrincipal, 1000 * M);
  const deposits = 3 * 915 * M + 160 * M;
  assert.equal(pos.totalDeposits, deposits);
  assert.equal(pos.surplus, pos.assets - deposits);
  assert.equal(memberTotalDeposits(fund(), fund().members[0]), 2 * 915 * M + 80 * M);
  assert.equal(perSharePosition(fund(), 1405, 10, TODAY).netProfit, profitOfShares(pos.surplus, 3, 1));
});

test('هزینه و وام پرداخت‌شدهٔ بعد از تاریخ مبنا یک بار کم می‌شوند؛ وام «برنامه‌ریزی‌شده» پرداخت نیست', () => {
  const d = fund();
  d.expenses = [{ id: 'e1', title: 'هزینه', amount: 10 * M, category: '', date: iso(1405, 9, 26), trackingNumber: null, receiptImage: null, notes: '' }];
  assert.equal(fundPosition(d, TODAY).cash, 530 * M);
  const later = iso(1405, 10, 20);
  assert.equal(fundPosition(d, later).cash, 530 * M, 'وام-03 هنوز تأیید پرداخت ندارد');
  d.loans = d.loans.map((l) => (l.id === 'وام-03' ? { ...l, disbursement: 'paid' as const } : l));
  assert.equal(fundPosition(d, later).cash, 530 * M - 1000 * M);
  assert.equal(isLoanPlanned(d.loans[2]), false);
});

test('معوق: ماندهٔ هر قسط با سررسید گذشته، جدا و با وصول جزئی', () => {
  const r = loanReport(withReceiptPaidCounts(fund()), 1405, 10, TODAY);
  const rows = r.rows.flatMap((x) => x.schedule.overdueRows.map((o) => [x.loan.id, o.n, o.due?.jm, o.due?.jd, o.remaining]));
  assert.deepEqual(rows, [['وام-01', 2, 9, 5, 70 * M], ['وام-02', 1, 9, 30, 120 * M]]);
  assert.equal(r.overdueTotal, 190 * M);
  assert.deepEqual(r.plannedRows.map((x) => x.loan.id), ['وام-03']);
});

test('سررسید روز ۳۱ در ماه ۳۰ روزه و اسفند عادی و کبیسه', () => {
  const due = (start: string, n: number) => installmentStates(loan('L', { disbursedAt: start, installments: 12 }))[n - 1].due;
  assert.deepEqual(due(iso(1405, 6, 31), 1), { jy: 1405, jm: 7, jd: 30 });
  assert.deepEqual(due(iso(1405, 6, 31), 6), { jy: 1405, jm: 12, jd: 29 });
  assert.deepEqual(due(iso(1408, 6, 31), 6), { jy: 1408, jm: 12, jd: 30 }); // ۱۴۰۸ کبیسه است
  assert.deepEqual(due(iso(1405, 6, 31), 7), { jy: 1406, jm: 1, jd: 31 });
});

test('تقویم نرخ: نرخ تازه گذشته را عوض نمی‌کند', () => {
  const s = { ...fund().settings, monthlyRateChanges: [{ year: 1406, month: 3, rate: 50 * M }] };
  assert.equal(scheduledPerShareThrough(s, 1405, 8), 915 * M);
  assert.equal(scheduledPerShareThrough(s, 1405, 9), 955 * M);
  assert.equal(scheduledPerShareThrough(s, 1405, 10), 995 * M);
  assert.deepEqual([rateOf(s, 1406, 2), rateOf(s, 1406, 3), rateOf(s, 1407, 1)], [40 * M, 50 * M, 50 * M]);
  const d = fund();
  assert.equal(recordedShortage(d.settings, d.payments, d.members[0], 1405, 10), 0, 'نبود ردیف کسری نیست');
});

test('کنترل وصول: خطاها جلوی ثبت را می‌گیرند و هشدارها فقط اعلام می‌شوند', () => {
  const d = withReceiptPaidCounts(fund());
  const base = { loanId: 'وام-01', installmentNo: 2, date: iso(1405, 10, 1), amount: 70 * M, trackingNumber: 'T1' };
  assert.match(checkInstallmentReceipt(d, { ...base, installmentNo: null }).error ?? '', /شمارهٔ قسط/);
  assert.match(checkInstallmentReceipt(d, { ...base, installmentNo: 11 }).error ?? '', /بین ۱ تا/);
  assert.match(checkInstallmentReceipt(d, { ...base, date: null }).error ?? '', /تاریخ/);
  assert.match(checkInstallmentReceipt(d, { ...base, date: '2027-01-30' }).error ?? '', /آینده/);
  assert.match(checkInstallmentReceipt(d, { ...base, loanId: 'وام-03', installmentNo: 1 }).error ?? '', /پرداخت نشده/);
  const partial = checkInstallmentReceipt(d, base, undefined, 'نام دیگر');
  assert.equal(partial.error, null);
  assert.match(partial.warnings.join('|'), /ناسازگار.*\|.*تکراری نباشد/);
  assert.match(checkInstallmentReceipt(d, { ...base, amount: 71 * M }).warnings.join('|'), /بیشتر می‌شود/);
  assert.match(checkInstallmentReceipt(d, { ...base, installmentNo: 1 }).warnings.join('|'), /اقساط قبلی/);
  assert.match(checkInstallmentReceipt(d, { ...base, installmentNo: 3, trackingNumber: null }).warnings.join('|'), /به نقدِ تأییدشده اضافه نمی‌شود/);
});

test('پشتیبان و بارگذاری: شمار اقساط دوباره شمرده نمی‌شود و فیلدهای تازه می‌مانند', () => {
  const d = fund();
  d.installmentReceipts = [receipt('وام-01', 2, 120 * M, iso(1405, 10, 1), 'T1')];
  d.loans[2] = { ...d.loans[2], disbursement: 'planned' };
  const view = withReceiptPaidCounts(d);
  assert.equal(view.loans[0].paidInstallments, 2);
  const restored = sanitizeAppData(JSON.parse(buildBackupJson(view)).data)!;
  assert.equal(restored.loans[0].paidInstallments, 1);
  assert.equal(restored.loans[2].disbursement, 'planned');
  assert.equal(restored.installmentReceipts[0].installmentNo, 2);
  assert.equal(restored.settings.bankBaseDate, d.settings.bankBaseDate);
  assert.deepEqual(fundPosition(withReceiptPaidCounts(restored), TODAY), fundPosition(d, TODAY));
});

const roundTrip = (d: AppData) => parseFundWorkbook(readXlsx(writeXlsx(buildFundWorkbook(d, TODAY), '1405/10/02')));

test('ماندهٔ منفی بانک از اکسل خوانده می‌شود', () => {
  const d = fund();
  const draft = roundTrip({ ...d, settings: { ...d.settings, announcedAccountBalance: -2120 * M } });
  assert.deepEqual(draft.issues, []);
  assert.deepEqual(draft.bank, { amount: -2120 * M, date: iso(1405, 9, 25) });
});

test('خروجی اکسل دوباره خوانده می‌شود: بدون اختلاف با برنامه و با همان عددها در دادهٔ خالی', () => {
  const d = fund();
  d.members[0] = { ...d.members[0], accountNumber: '0012', cardNumber: '6037000000000001' };
  const draft = roundTrip(d);
  assert.deepEqual(draft.issues, []);
  assert.equal(draft.reservedCodes.length, 23);
  assert.deepEqual(planImport(d, draft, TODAY, ALL).diffs.filter((x) => x.kind !== 'same'), []);

  const fresh = planImport(seedData(), draft, TODAY, ALL).next;
  assert.deepEqual(fundPosition(fresh, TODAY), fundPosition(d, TODAY));
  assert.equal(fresh.members[0].accountNumber, '0012', 'صفر اول شماره حساب می‌ماند');
  assert.equal(fresh.loans[2].disbursement, 'planned');
  assert.deepEqual(fresh.payments[0].source, { sheet: '02-واریز ماهیانه', row: 6 });
  assert.equal(fresh.installmentReceipts[0].trackingNumber, null, 'رسید ساخته نمی‌شود');
});

test('درون‌ریزی: اختلاف نشان داده می‌شود، فقط بخش انتخاب‌شده عوض می‌شود و چیزی حذف نمی‌شود', () => {
  const app = fund();
  const file = fund();
  file.members[1] = { ...file.members[1], shares: 2 };
  file.payments = file.payments.filter((p) => p.month === 9).map((p) => ({ ...p, amount: p.amount + 1 }));
  const plan = planImport(app, roundTrip(file), TODAY, new Set<ImportSection>(['members']));
  assert.equal(plan.next.members[1].shares, 2);
  assert.equal(plan.next.members[1].baseUntilAban, 2 * 915 * M);
  assert.deepEqual(plan.next.payments, app.payments);
  assert.equal(plan.diffs.filter((x) => x.section === 'deposits' && x.kind === 'change').length, 2);
  assert.equal(plan.diffs.filter((x) => x.section === 'deposits' && x.kind === 'app-only').length, 1);
  assert.equal(app.members[1].shares, 1, 'دادهٔ اصلی دست نمی‌خورد');
});

test('درون‌ریزی: ردیف خراب با نشانی دقیق رد می‌شود', () => {
  const sheets = buildFundWorkbook(fund(), TODAY);
  const deposits = sheets.find((s) => s.name.startsWith('02-'))!;
  deposits.rows[5][9] = '1405/13/40';
  deposits.rows[6][2] = 'نام ناشناس';
  deposits.rows.push([...deposits.rows[7]]);
  const draft = parseFundWorkbook(readXlsx(writeXlsx(sheets, '')));
  assert.equal(draft.deposits.length, 1);
  assert.deepEqual(draft.issues.map((i) => i.where.split(' · ')[1]), ['J6', 'C7', 'C9']);
  const broken = parseFundWorkbook(readXlsx(writeXlsx([{ name: 'شیت دیگر', rows: [['x']] }], '')));
  assert.equal(broken.issues.filter((i) => i.level === 'error').length, 7);
  assert.throws(() => readXlsx(new Uint8Array([1, 2, 3])));
});

test('مثل اکسل: وامی که در فایل ثبت شده حتی با تاریخ آینده پرداخت‌شده است و در نقد و طلب می‌آید', () => {
  const d = fund();
  d.loans = d.loans.map((l) => (l.id === 'وام-03' ? { ...l, disbursement: undefined } : l));
  const pos = fundPosition(d, TODAY);
  assert.equal(pos.cash, 540 * M - 1000 * M);
  assert.equal(pos.receivables, 9 * 120 * M - 50 * M + 2 * 1200 * M);
});

test('«دقیقاً مثل اکسل»: موردی که در فایل نیست حذف می‌شود و واریز در انتظار اعضا می‌ماند', () => {
  const file = fund();
  const app = fund();
  app.installmentReceipts = [...app.installmentReceipts, receipt('وام-01', 3, 20 * M, iso(1405, 10, 1), 'OLD')];
  app.expenses = [{ id: 'e1', title: 'هزینه', amount: 10 * M, category: '', date: iso(1405, 9, 26), trackingNumber: null, receiptImage: null, notes: '' }];
  app.payments = [...app.payments, { ...deposit('N001', 10, 80 * M, null), review: 'pending' }];
  const draft = roundTrip(file);
  const keep = planImport(app, draft, TODAY, ALL).next;
  assert.equal(keep.installmentReceipts.length, 2, 'بدون این گزینه چیزی حذف نمی‌شود');
  const next = planImport(app, draft, TODAY, ALL, true).next;
  assert.equal(next.installmentReceipts.length, 1);
  assert.equal(next.expenses.length, 0);
  assert.equal(next.payments.filter((p) => p.review === 'pending').length, 1);
  assert.deepEqual(fundPosition(next, TODAY), fundPosition(file, TODAY));
});

test('معوق‌ها: فهرست جدا با قدیمی‌ترین سررسید در اول؛ جمعش با گزارش وام و شیت ۱۲ یکی است', () => {
  const report = loanReport(withReceiptPaidCounts(fund()), 1405, 10, TODAY);
  const rows = overdueList(report, TODAY);
  assert.deepEqual(rows.map((r) => [r.loan.id, r.installment.n, r.installment.remaining]), [
    ['وام-01', 2, 70 * M],
    ['وام-02', 1, 120 * M],
  ]);
  assert.ok(rows[0].daysLate >= rows[1].daysLate && rows[1].daysLate > 0);
  assert.equal(rows.reduce((s, r) => s + r.installment.remaining, 0), report.overdueTotal);

  const sheets = buildFundWorkbook(fund(), TODAY);
  assert.equal(sheets.length, 12);
  const sheet = sheets[11];
  assert.equal(sheet.name, '12-معوق‌ها');
  assert.equal(sheet.rows[1][5], report.overdueTotal);
  assert.deepEqual(sheet.rows.slice(4).map((r) => [r[2], r[3], r[8]]), rows.map((r) => [r.loan.id, r.installment.n, r.installment.remaining]));

  // شیت اضافه، ورود دوبارهٔ فایل را عوض نمی‌کند
  const withSheet = parseFundWorkbook(readXlsx(writeXlsx(sheets, '')));
  const without = parseFundWorkbook(readXlsx(writeXlsx(sheets.slice(0, 11), '')));
  assert.deepEqual(withSheet, without);
});
