/**
 * آزمون‌های محاسباتی صندوق — طبق مشخصات:
 * ۱) آذر ۱۴۰۵: ۲۲ سهم، مقرر ۸۸۰,۰۰۰,۰۰۰، واریزی ۸۴۰,۰۰۰,۰۰۰، کسری ۴۰,۰۰۰,۰۰۰ (بهنام بیگی)
 * ۲) محمد صافی: ۲ سهم، کل واریزی ۱,۹۱۰,۰۰۰,۰۰۰، سود قراردادی ۸۵۸,۰۰۰,۰۰۰، جمع ۲,۷۶۸,۰۰۰,۰۰۰
 *
 * اجرا: npx tsx tests/calc.test.ts
 */

import { memberReport, monthlyReport } from '../src/shared/domain/calc';
import { seedData } from '../src/shared/domain/seed';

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
const azar = monthlyReport(data, 1405, 9);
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
  console.log(`  ${shortageRows[0].member.fullName === 'بهنام بیگی' && shortageRows[0].status === 'not_paid' ? '✅' : '❌'} نام و وضعیت: ${shortageRows[0].member.fullName} — ${shortageRows[0].status === 'not_paid' ? 'واریز نکرده' : shortageRows[0].status}`);
  if (!(shortageRows[0].member.fullName === 'بهنام بیگی' && shortageRows[0].status === 'not_paid')) failures += 1;
}
const completeCount = azar.rows.filter((r) => r.status === 'complete').length;
check('تعداد وضعیت «تکمیل»', completeCount, 17);

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('آزمون ۲ — گزارش محمد صافی (N014) تا آذر ۱۴۰۵');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const safavi = memberReport(data, 'N014', 1405, 9);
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
const bahman = memberReport(data, 'N008', 1405, 9);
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
if (failures === 0) {
  console.log('🎉 همهٔ آزمون‌ها با موفقیت گذشتند.');
} else {
  console.log(`❌ ${failures} آزمون ناموفق بود.`);
  process.exitCode = 1;
}
