/**
 * آزمون‌های محاسباتی صندوق — طبق مشخصات:
 * ۱) آذر ۱۴۰۵: ۲۲ سهم، مقرر ۸۸۰,۰۰۰,۰۰۰، واریزی ۸۴۰,۰۰۰,۰۰۰، کسری ۴۰,۰۰۰,۰۰۰ (بهنام بیگی)
 * ۲) محمد صافی: ۲ سهم، کل واریزی ۱,۹۱۰,۰۰۰,۰۰۰، سود قراردادی ۸۵۸,۰۰۰,۰۰۰، جمع ۲,۷۶۸,۰۰۰,۰۰۰
 * ۳) چرخهٔ تأیید واریز و وضعیت‌های رنگی (پرداخت/در انتظار/معوق/در حال بررسی)
 *
 * اجرا: npx tsx tests/calc.test.ts
 */

import { memberReport, monthlyReport } from '../src/shared/domain/calc';
import { seedData } from '../src/shared/domain/seed';
import type { Payment } from '../src/shared/domain/types';

const data = seedData();
let failures = 0;

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

function check(name: string, actual: number, expected: number): void {
  const ok = actual === expected;
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✅' : '❌'} ${name}: ${fmt(actual)} ${ok ? '' : `(مورد انتظار: ${fmt(expected)})`}`);
}

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('آزمون ۱ — گزارش واریز آذر ۱۴۰۵');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const azar = monthlyReport(data, 1405, 9, '2026-12-06');
check('تعداد اعضا', azar.memberCount, 18);
check('تعداد سهم‌ها', azar.shareCount, 22);
check('نرخ ماهانهٔ هر سهم', azar.ratePerShare, 40_000_000);
check('جمع مبلغ مقرر', azar.totalDue, 880_000_000);
check('جمع واریزی ثبت‌شده', azar.totalPaid, 840_000_000);
check('جمع کسری', azar.totalShortage, 40_000_000);

const shortageRows = azar.rows.filter((r) => r.shortage > 0);
console.log(`  ${shortageRows.length === 1 ? '✅' : '❌'} اعضای دارای کسری فقط یک نفر: ${shortageRows.map((r) => r.member.fullName).join('، ') || '—'}`);
if (shortageRows.length !== 1) failures += 1;
if (shortageRows[0]) {
  check('کسری بهنام بیگی', shortageRows[0].shortage, 40_000_000);
  const okStatus = shortageRows[0].member.fullName === 'بهنام بیگی' && shortageRows[0].status === 'awaiting';
  console.log(`  ${okStatus ? '✅' : '❌'} نام و وضعیت: ${shortageRows[0].member.fullName} — ${shortageRows[0].status} (در ماه جاری: «در انتظار پرداخت»)`);
  if (!okStatus) failures += 1;
}
const completeCount = azar.rows.filter((r) => r.status === 'paid').length;
check('تعداد وضعیت «پرداخت شد»', completeCount, 17);
// بعد از پایان ماهِ بدون پرداخت → «معوق» (قرمز) — اول دی ۱۴۰۵ (۲۰۲۶-۱۲-۲۲ میلادی)
const azarLate = monthlyReport(data, 1405, 9, '2026-12-22');
const lateRow = azarLate.rows.find((r) => r.member.id === 'N008');
const okLate = lateRow?.status === 'overdue';
console.log(`  ${okLate ? '✅' : '❌'} بعد از موعد بدون پرداخت → وضعیت «معوق»`);
if (!okLate) failures += 1;

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('آزمون ۲ — گزارش محمد صافی (N014) تا آذر ۱۴۰۵');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const safavi = memberReport(data, 'N014', 1405, 9, '2026-12-06');
if (!safavi) {
  console.log('  ❌ عضو N014 پیدا نشد');
  failures += 1;
} else {
  check('تعداد سهم', safavi.shareCount, 2);
  check('ماندهٔ پایه تا پایان آبان (۲ × ۹۱۵,۰۰۰,۰۰۰)', safavi.baseUntilAban, 1_830_000_000);
  check('جمع واریزی‌های ماهانه (آذر)', safavi.monthlyPaidTotal, 80_000_000);
  check('کل واریزی تا آذر', safavi.totalContributions, 1_910_000_000);
  check('سود قراردادی هر سهم', safavi.profitPerShare, 429_000_000);
  check('سود قراردادی ۲ سهم', safavi.memberProfit, 858_000_000);
  check('جمع محاسباتی (کل واریزی + سود قراردادی)', safavi.combinedCalc, 2_768_000_000);
}

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('آزمون ۳ — بهنام بیگی (N008) تا آذر ۱۴۰۵');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const bahman = memberReport(data, 'N008', 1405, 9, '2026-12-06');
if (!bahman) {
  console.log('  ❌ عضو N008 پیدا نشد');
  failures += 1;
} else {
  check('تعداد سهم', bahman.shareCount, 1);
  check('واریزی ماهانهٔ آذر (ندارد)', bahman.monthlyPaidTotal, 0);
  check('کسری آذر', bahman.selectedShortage, 40_000_000);
  check('کل واریزی (فقط ماندهٔ پایه)', bahman.totalContributions, 915_000_000);
}

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('آزمون ۴ — چرخهٔ تأیید واریز (در حال بررسی → تأیید شد)');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const data2 = seedData();
const pendingPay: Payment = {
  id: 'pay-test-pending',
  memberId: 'N008',
  year: 1405,
  month: 9,
  amount: 40_000_000,
  depositDate: null,
  method: null,
  trackingNumber: null,
  receiptImage: null,
  review: 'pending',
  reviewedAt: null,
};
data2.payments.push(pendingPay);

const azarPending = monthlyReport(data2, 1405, 9, '2026-12-06');
check('واریز «در حال بررسی» در جمع واریزی شمرده نمی‌شود', azarPending.totalPaid, 840_000_000);
check('جمع «در انتظار تأیید»', azarPending.totalPending, 40_000_000);
check('کسری همچنان حساب می‌شود', azarPending.totalShortage, 40_000_000);
const n008PendingRow = azarPending.rows.find((r) => r.member.id === 'N008');
const okReview = n008PendingRow?.status === 'review';
console.log(`  ${okReview ? '✅' : '❌'} وضعیت N008 با واریز در انتظار → «در حال بررسی»`);
if (!okReview) failures += 1;

// حسابدار تأیید می‌کند → روی موجودی صندوق می‌نشیند
pendingPay.review = 'confirmed';
const azarConfirmed = monthlyReport(data2, 1405, 9, '2026-12-06');
check('بعد از تأیید: جمع واریزی', azarConfirmed.totalPaid, 880_000_000);
check('بعد از تأیید: جمع کسری', azarConfirmed.totalShortage, 0);
const n008PaidRow = azarConfirmed.rows.find((r) => r.member.id === 'N008');
const okPaid = n008PaidRow?.status === 'paid';
console.log(`  ${okPaid ? '✅' : '❌'} وضعیت N008 بعد از تأیید → «پرداخت شد» (سبز)`);
if (!okPaid) failures += 1;

// «برگشت‌خورده» در هیچ جمعی شمرده نمی‌شود
pendingPay.review = 'rejected';
const azarRejected = monthlyReport(data2, 1405, 9, '2026-12-06');
check('واریز «برگشت‌خورده» شمرده نمی‌شود', azarRejected.totalPaid, 840_000_000);
check('واریز «برگشت‌خورده» در انتظار هم نیست', azarRejected.totalPending, 0);

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
if (failures === 0) {
  console.log('🎉 همهٔ آزمون‌ها با موفقیت گذشتند.');
} else {
  console.log(`❌ ${failures} آزمون ناموفق بود.`);
  process.exitCode = 1;
}
