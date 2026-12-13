/**
 * آزمون «تطبیق خط‌به‌خط با اکسل» — هر فرمول شیت‌های اکسل و مقدار ذخیره‌شدهٔ آن.
 *
 * مقادیر «مورد انتظار» در این فایل، عین مقادیر محاسبه‌شدهٔ فایل اکسل
 * «Shab_Zendedaran_Current_Month_No_Double_Count_Review.xlsx» (ماه بررسی: آذر ۱۴۰۵، روز بررسی: ۳۰) هستند.
 *
 * اجرا: npx tsx tests/excel-formulas.test.ts
 */

import {
  cashThisMonthReport,
  fundBalanceReport,
  loanInstallment,
  loanReport,
  loanSchedule,
  memberLoans,
  memberReport,
  monthlyReport,
  onLoanStatus,
} from '../src/shared/domain/calc';
import { seedData } from '../src/shared/domain/seed';
import type { Payment } from '../src/shared/domain/types';

const data = seedData();
// طبق اکسل: وام صندوق (بدهی خود صندوق) در شیت‌های اکسل نیست — برای تطبیق صفر می‌شود
data.settings.fundLoanMonthlyInstallment = 0;
let failures = 0;

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

function check(name: string, actual: number, expected: number): void {
  const ok = actual === expected;
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✅' : '❌'} ${name}: ${fmt(actual)} ${ok ? '' : `(اکسل: ${fmt(expected)})`}`);
}

function checkStr(name: string, actual: string, expected: string): void {
  const ok = actual === expected;
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✅' : '❌'} ${name}: ${actual} ${ok ? '' : `(اکسل: ${expected})`}`);
}

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('شیت ۰۲ «گزارش واریز ماهانه» — آذر ۱۴۰۵');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const azar = monthlyReport(data, 1405, 9, '2026-12-21');
check('F3: نرخ هر سهم', azar.ratePerShare, 40_000_000);
check('D24: جمع سهم‌ها', azar.shareCount, 22);
check('G3: جمع مقرر = سهم‌ها × نرخ', azar.totalDue, 880_000_000);
check('E5: واریز ثبت‌شده (جمع)', azar.totalPaid, 840_000_000);
check('F5: کسری (جمع)', azar.totalShortage, 40_000_000);
const n001 = azar.rows.find((r) => r.member.code === 'N001');
check('ردیف N001 — واریز ثبت‌شده', n001?.paid ?? -1, 40_000_000);
check('ردیف N001 — کسری', n001?.shortage ?? -1, 0);
checkStr('ردیف N001 — وضعیت (تکمیل)', n001?.status === 'paid' ? 'تکمیل' : String(n001?.status), 'تکمیل');
const n008 = azar.rows.find((r) => r.member.code === 'N008');
check('ردیف N008 — واریز ثبت‌شده', n008?.paid ?? -1, 0);
check('ردیف N008 — کسری', n008?.shortage ?? -1, 40_000_000);
checkStr('ردیف N008 — وضعیت (واریز نکرده)', n008?.status === 'awaiting' ? 'واریز نکرده' : String(n008?.status), 'واریز نکرده');

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('شیت ۰۶ «گزارش اعضا» — محمد صافی (N014) تا آذر ۱۴۰۵');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const safavi = memberReport(data, 'N014', 1405, 9, '2026-12-21');
if (!safavi) {
  console.log('  ❌ عضو N014 پیدا نشد');
  failures += 1;
} else {
  check('H4: تعداد سهم', safavi.shareCount, 2);
  check('B4: کل واریزی‌ها تا ماه انتخابی = H4×915M + SUMIFS', safavi.totalContributions, 1_910_000_000);
  check('D4: سود قراردادی هر سهم = 9,438M ÷ 22', safavi.profitPerShare, 429_000_000);
  check('F4: سود همهٔ سهم‌های عضو = D4×H4', safavi.memberProfit, 858_000_000);
  check('B5: جمع واریزی + سود = B4+F4', safavi.combinedCalc, 2_768_000_000);
}
const safaviLoans = memberLoans(data, 'N014');
check('D5: تعداد وام‌های عضو', safaviLoans.length, 4);
// پایان آذر = امروز ۱ دی (قاعدهٔ «معوق از روز بعد سررسید»)
const s9 = '2026-12-22';
const debt = safaviLoans.reduce((s, l) => s + loanSchedule(l, 1405, 9, s9).remainingTotal, 0);
const overdue = safaviLoans.reduce((s, l) => s + loanSchedule(l, 1405, 9, s9).overdueAmount, 0);
const future = safaviLoans.reduce((s, l) => s + Math.max(0, loanSchedule(l, 1405, 9, s9).remainingTotal - loanSchedule(l, 1405, 9, s9).overdueAmount), 0);
const principalSum = safaviLoans.reduce((s, l) => s + l.principal, 0);
check('F5: ماندهٔ بدهی وام‌ها = SUM(S)', debt, 6_524_000_000);
check('B6: اقساط عقب‌افتاده تا روز بررسی = SUM(Q)', overdue, 504_000_000);
check('D6: اقساط آینده = SUM(R)', future, 6_020_000_000);
check('F6: کل اصل وام‌های عضو', principalSum, 11_200_000_000);

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('شیت‌های ۰۳/۰۴/۰۵ — ردیف‌به‌ردیف هر ۱۸ وام (روز بررسی ۳۰ آذر)');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
// [id, قسط(=P شیت۰۶), سود پرداخت‌شده(O شیت۰۵), اصل پرداخت‌شده(P شیت۰۵), اصل باقی(Q شیت۰۵), قسط سررسید دی(M شیت۰۵), معوق تا ۳۰ آذر]
const EXCEL_LOANS: [string, number, number, number, number, number, number][] = [
  ['وام-01', 360_000_000, 540_000_000, 2_700_000_000, 300_000_000, 0, 360_000_000],
  ['وام-02', 144_000_000, 216_000_000, 1_080_000_000, 120_000_000, 0, 144_000_000],
  ['وام-03', 60_000_000, 80_000_000, 400_000_000, 100_000_000, 60_000_000, 60_000_000],
  ['وام-04', 375_000_000, 450_000_000, 1_800_000_000, 1_200_000_000, 375_000_000, 375_000_000],
  ['وام-05', 360_000_000, 360_000_000, 1_800_000_000, 1_200_000_000, 360_000_000, 360_000_000],
  ['وام-06', 180_000_000, 150_000_000, 750_000_000, 450_000_000, 180_000_000, 180_000_000],
  ['وام-07', 240_000_000, 200_000_000, 1_000_000_000, 1_000_000_000, 240_000_000, 240_000_000],
  ['وام-08', 300_000_000, 200_000_000, 1_000_000_000, 1_500_000_000, 300_000_000, 300_000_000],
  ['وام-09', 360_000_000, 180_000_000, 900_000_000, 2_100_000_000, 360_000_000, 0],
  ['وام-10', 500_000_000, 300_000_000, 1_200_000_000, 2_800_000_000, 500_000_000, 0],
  ['وام-11', 240_000_000, 120_000_000, 600_000_000, 1_400_000_000, 240_000_000, 0],
  ['وام-12', 240_000_000, 120_000_000, 600_000_000, 1_400_000_000, 240_000_000, 0],
  ['وام-13', 60_000_000, 20_000_000, 100_000_000, 400_000_000, 60_000_000, 60_000_000],
  ['وام-14', 212_400_000, 70_800_000, 354_000_000, 1_416_000_000, 212_400_000, 0],
  ['وام-15', 212_400_000, 70_800_000, 354_000_000, 1_416_000_000, 212_400_000, 0],
  ['وام-16', 600_000_000, 100_000_000, 500_000_000, 4_500_000_000, 600_000_000, 600_000_000],
  ['وام-17', 480_000_000, 80_000_000, 400_000_000, 3_600_000_000, 480_000_000, 480_000_000],
  ['وام-18', 600_000_000, 0, 0, 5_000_000_000, 600_000_000, 600_000_000],
];
for (const [id, ghest, sudPaid, principalPaid, principalLeft, deyDue, overdueAzar] of EXCEL_LOANS) {
  const loan = data.loans.find((l) => l.id === id);
  if (!loan) {
    console.log(`  ❌ ${id} در داده‌های برنامه نیست`);
    failures += 1;
    continue;
  }
  const s = loanSchedule(loan, 1405, 9, '2026-12-22');
  const sDey = loanSchedule(loan, 1405, 10, '2026-12-21');
  check(`${id} — قسط = (اصل+سود)÷اقساط`, loanInstallment(loan), ghest);
  check(`${id} — سود متناظر اقساط پرداخت‌شده (O)`, s.paidProfitPortion, sudPaid);
  check(`${id} — اصل پرداخت‌شده (P)`, loan.principal - s.unpaidPrincipal, principalPaid);
  check(`${id} — اصل باقی‌مانده (Q)`, s.unpaidPrincipal, principalLeft);
  check(`${id} — قسط سررسید دی (M)`, sDey.dueInMonth, deyDue);
  check(`${id} — معوق تا ۳۰ آذر`, s.overdueAmount, overdueAzar);
}

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('شیت ۰۴ «گزارش وام‌ها» — جمع‌ها');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const loans = loanReport(data, 1405, 9, '2026-12-22');
check('B4: اصل وام‌های پرداختی (بدون وامِ داده‌شده — همان وام ۱۹)', loans.principalTotal, 45_440_000_000);
check('D4: اصل + سود قرارداد (بدون وامِ داده‌شده)', loans.contractsTotal, 54_878_000_000);
check('F4: مانده تا پایان اقساط (بدون وامِ داده‌شده — همان وام ۱۹)', loans.remainingTotal, 42_082_400_000 - onLoanStatus(data.settings, '2026-12-21').remaining);
check('B5: قسط مقرر این ماه = SUM(F)', loans.dueInMonthTotal, 5_523_800_000);
check('F5: معوق تا روز بررسی = SUM(O)', loans.overdueTotal, 3_759_000_000);
checkStr('D5: وصول تاریخ‌دار ماه', loans.collectedThisMonth === null ? 'ثبت نشده' : String(loans.collectedThisMonth), 'ثبت نشده');

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('شیت ۰۵ «موجودی ماه بعد»');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const bal = fundBalanceReport(data, 1405, 9, '2026-12-21');
check('B5: پول در حساب‌ها (اعلامی)', bal.announcedBalance, 6_770_439_000);
check('D5: اقساط باقی‌مانده نزد مردم (بدون وامِ داده‌شده — همان وام ۱۹)', bal.remainingInstallmentsTotal, 42_082_400_000 - onLoanStatus(data.settings, '2026-12-21').remaining);
check('D6: سود کل قراردادهای وام (بدون وامِ داده‌شده)', bal.totalProfitContracts, 9_438_000_000);
check('F6: سود متناظر اقساط پرداخت‌شده', bal.paidProfitPortionTotal, 3_257_600_000);
check('F7: جمع هزینه‌ها', bal.expensesTotal, 0);
check('F5: حساب + اصل طلب بازپرداخت‌نشده − هزینه', bal.balancePlusReceivables, 36_672_439_000);
check('B10: واریز اعضا (انتظار) = 22×40M', bal.nextMonthDepositsExpected, 880_000_000);
check('C10: اقساط سررسید ماه بعد = SUM(M)', bal.nextMonthInstallmentsDue, 5_019_800_000);
check('F10: پول احتمالیِ آخر ماه بعد', bal.nextMonthExpectedEnd, 12_670_239_000);

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('شیت ۰۹ «پول همین ماه»');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
const cash = cashThisMonthReport(data, 1405, 9, '2026-12-21');
check('B5: ماندهٔ اعلامی حساب', cash.announcedBalance, 6_770_439_000);
check('D5: واریزی ثبت‌شدهٔ اعضا در ماه', cash.depositsThisMonth, 840_000_000);
checkStr('F5: وصول واقعی اقساط با فیش', cash.collectedWithReceipt === null ? 'ثبت نشده' : String(cash.collectedWithReceipt), 'ثبت نشده');
check('B6: وام‌های پرداختی همین ماه', cash.loansDisbursedThisMonth, 0);
check('D6: اقساط سررسید همین ماه = SUM(K شیت ۰۹)', cash.installmentsDueThisMonth, 5_523_800_000);
check('F6: هزینه‌های ثبت‌شدهٔ خارج از مانده', cash.expensesTotal, 0);
check('D9: اصل طلبِ هنوز بازپرداخت‌نشده', cash.unpaidPrincipalTotal, 29_902_000_000);
check('F9: حساب + اصل طلب − هزینه جدید', cash.balancePlusReceivables, 36_672_439_000);
check('B10: کل اقساط باقی‌مانده تا پایان قراردادها (بدون وامِ داده‌شده)', cash.remainingInstallmentsTotal, 42_082_400_000 - onLoanStatus(data.settings, '2026-12-21').remaining);
check('D10: حساب احتمالی اگر همه اقساط مانده برسند (بدون وامِ داده‌شده)', cash.accountIfAllRemainingArrive, 48_852_839_000 - onLoanStatus(data.settings, '2026-12-21').remaining);

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('لبه‌های فرمولی (مثل رفتار اکسل در حالت‌های خاص)');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

// ستون K شیت ۰۹ / ستون F شیت ۰۴: قسط مقرر ماه فقط به سررسید ماه مربوط است؛ به شمار اقساط پرداخت‌شده کاری ندارد
const dataK = seedData();
// طبق اکسل: وام صندوق (بدهی خود صندوق) در شیت‌های اکسل نیست — برای تطبیق صفر می‌شود
dataK.settings.fundLoanMonthlyInstallment = 0;
dataK.loans.find((l) => l.id === 'وام-18')!.paidInstallments = 5;
const loansK = loanReport(dataK, 1405, 9, '2026-12-21');
const loan18K = loansK.rows.find((r) => r.loan.id === 'وام-18')!;
check('وام-18 با ۵ قسط پرداخت‌شده — قسط مقرر ماه (K/F) هنوز 600M', loan18K.schedule.dueInMonth, 600_000_000);
check('وام-18 با ۵ قسط پرداخت‌شده — معوق (O شیت ۰۴) = 0', loan18K.schedule.overdueAmount, 0);

// سررسید ماهِ پس از پایان اقساط: وام-01 قسط دهمش ۱۴۰۵/۰۹/۲۵ است → در دی قسطی ندارد
const loan01Dey = loanSchedule(data.loans.find((l) => l.id === 'وام-01')!, 1405, 10, '2026-12-21');
check('وام-01 در دی (پایان اقساط ۱۴۰۵/۰۹) — قسط مقرر = 0', loan01Dey.dueInMonth, 0);

// خانهٔ زرد (E10 شیت ۰۵): هزینهٔ برنامه‌ایِ ثبت‌نشده از «پول احتمالیِ آخر ماه» کم می‌شود
const dataP = seedData();
// طبق اکسل: وام صندوق (بدهی خود صندوق) در شیت‌های اکسل نیست — برای تطبیق صفر می‌شود
dataP.settings.fundLoanMonthlyInstallment = 0;
check('E10: هزینهٔ برنامه‌ای پیش‌فرض', dataP.settings.plannedExpenseNextMonth, 0);
dataP.settings.plannedExpenseNextMonth = 200_000_000;
const balP = fundBalanceReport(dataP, 1405, 9, '2026-12-21');
check('F10 با هزینهٔ برنامه‌ای ۲۰۰M = 12,670.239M − 200M', balP.nextMonthExpectedEnd, 12_470_239_000);

// SUMIFS اکسل (B4 شیت ۰۶): واریزی هر ماهی با شمارهٔ ماه ≤ ماه انتخابی شمرده می‌شود
const dataS = seedData();
// طبق اکسل: وام صندوق (بدهی خود صندوق) در شیت‌های اکسل نیست — برای تطبیق صفر می‌شود
dataS.settings.fundLoanMonthlyInstallment = 0;
const oldPay: Payment = {
  id: 'pay-N014-1405-08',
  memberId: 'N014',
  year: 1405,
  month: 8,
  amount: 100_000_000,
  depositDate: null,
  method: null,
  trackingNumber: null,
  receiptImage: null,
      notes: '',
  review: 'confirmed',
  reviewedAt: null,
};
dataS.payments.push(oldPay);
const safaviS = memberReport(dataS, 'N014', 1405, 9, '2026-12-21');
check('SUMIFS: واریز آبان هم در «کل واریزی‌ها تا آذر» می‌نشیند', safaviS?.totalContributions ?? -1, 2_010_000_000);
const safaviSDey = memberReport(dataS, 'N014', 1405, 8, '2026-12-21');
check('SUMIFS تا ماه انتخابی = آبان: پایه + همان 100M', safaviSDey?.totalContributions ?? -1, 1_930_000_000);

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
if (failures === 0) {
  console.log('🎉 همهٔ فرمول‌ها با اکسل یکسان‌اند.');
} else {
  console.log(`❌ ${failures} مورد با اکسل فرق داشت.`);
  process.exitCode = 1;
}
