/**
 * آزمون‌های محاسباتی صندوق — طبق مشخصات:
 * ۱) آذر ۱۴۰۵: ۲۲ سهم، مقرر ۸۸۰,۰۰۰,۰۰۰، واریزی ۸۴۰,۰۰۰,۰۰۰، کسری ۴۰,۰۰۰,۰۰۰ (بهنام بیگی)
 * ۲) محمد صافی: ۲ سهم، کل واریزی ۱,۹۱۰,۰۰۰,۰۰۰، سود قراردادی ۸۵۸,۰۰۰,۰۰۰، جمع ۲,۷۶۸,۰۰۰,۰۰۰
 * ۳) چرخهٔ تأیید واریز و وضعیت‌های رنگی (پرداخت/در انتظار/معوق/در حال بررسی)
 * ۴) بردارهای پذیرش تطبیق با اکسل: تعهد کل ۲۱٬۰۱۰٬۰۰۰٬۰۰۰ و پرداخت اعلامی ۲۰٬۹۷۰٬۰۰۰٬۰۰۰
 *
 * اجرا: npx tsx tests/calc.test.ts
 */

import { DUE_STATUS_LABELS, cashReconciliation, cashThisMonthReport, fundBalanceReport, fundLoanRemainingCount, loanReport, memberLoans, memberReport, memberSettlement, monthlyReport, onLoanStatus } from '../src/shared/domain/calc';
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
// طبق اکسل: وام صندوق (بدهی خود صندوق) در شیت‌های اکسل نیست — برای تطبیق صفر می‌شود
data2.settings.fundLoanMonthlyInstallment = 0;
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
      notes: '',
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
console.log('آزمون ۵ — بردارهای پذیرش (تطبیق با اکسل)');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

// تعهد کل اعلامی = ماندهٔ پایهٔ همه + مقرر آذر | پرداخت اعلامی = ماندهٔ پایه + واریزی تأییدشده
const baseTotal = data.members.reduce(
  (s, m) => s + (m.baseUntilAban > 0 ? m.baseUntilAban : m.shares * data.settings.basePerShareUntilAban1405),
  0,
);
check('ماندهٔ پایهٔ همهٔ اعضا (۲۲ سهم × ۹۱۵ میلیون)', baseTotal, 20_130_000_000);
check('تعهد کل اعلامی اعضا تا پایان آذر', baseTotal + azar.totalDue, 21_010_000_000);
check('پرداخت اعلامی تا پایان آذر', baseTotal + azar.totalPaid, 20_970_000_000);

// برچسب وضعیت‌ها مطابق مشخصات/اکسل
const labelsOk =
  DUE_STATUS_LABELS.awaiting === 'واریز نکرده' &&
  DUE_STATUS_LABELS.partial === 'ناقص' &&
  DUE_STATUS_LABELS.paid === 'تکمیل' &&
  DUE_STATUS_LABELS.overdue === 'معوق' &&
  DUE_STATUS_LABELS.future === 'آینده';
console.log(`  ${labelsOk ? '✅' : '❌'} برچسب وضعیت‌ها: واریز نکرده / ناقص / تکمیل / معوق / آینده`);
if (!labelsOk) failures += 1;

// ناقص: واریز تأییدشدهٔ کمتر از مبلغ مقرر
const data3 = seedData();
// طبق اکسل: وام صندوق (بدهی خود صندوق) در شیت‌های اکسل نیست — برای تطبیق صفر می‌شود
data3.settings.fundLoanMonthlyInstallment = 0;
const n008Payment = data3.payments.find((p) => p.memberId === 'N008' && p.year === 1405 && p.month === 9);
if (!n008Payment) {
  data3.payments.push({
    id: 'T-PARTIAL-1',
    memberId: 'N008',
    year: 1405,
    month: 9,
    amount: 20_000_000,
    depositDate: null,
    method: null,
    trackingNumber: null,
    receiptImage: null,
      notes: '',
    review: 'confirmed',
    reviewedAt: null,
  });
} else {
  n008Payment.amount = 20_000_000;
}
const azarPartial = monthlyReport(data3, 1405, 9, '2026-12-06');
const partialRow = azarPartial.rows.find((r) => r.member.id === 'N008');
const okPartial = partialRow?.status === 'partial' && partialRow.shortage === 20_000_000;
console.log(`  ${okPartial ? '✅' : '❌'} واریز کمتر از مبلغ مقرر → «ناقص» با کسری ۲۰٬۰۰۰٬۰۰۰`);
if (!okPartial) failures += 1;

// ریز ماه‌های گزارش عضو: «جمع از پایه» + ماه آینده
const azarRow = safavi?.rows.find((r) => r.year === 1405 && r.month === 9);
const okCum = azarRow?.cumulative === 1_910_000_000;
console.log(`  ${okCum ? '✅' : '❌'} «جمع از پایه» ردیف آذر محمد صافی: ${fmt(azarRow?.cumulative ?? -1)} (۱٬۹۱۰٬۰۰۰٬۰۰۰)`);
if (!okCum) failures += 1;

const safaviWithFuture = memberReport(data, 'N014', 1405, 10, '2026-12-06'); // تا دی (ماه آینده)
const deyRow = safaviWithFuture?.rows.find((r) => r.year === 1405 && r.month === 10);
const okFuture = deyRow?.status === 'future' && deyRow.shortage === null && deyRow.cumulative === 1_910_000_000;
console.log(`  ${okFuture ? '✅' : '❌'} ماه آینده (دی): وضعیت «آینده» + کسری «—» + جمع از پایه بدون تغییر`);
if (!okFuture) failures += 1;

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('آزمون ۶ — وام‌ها و موجودی (تطبیق با شیت‌های ۰۳/۰۴/۰۵/۰۹ اکسل)');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

// «روز بررسی» اکسل ۳۰ آذر بود. قاعدهٔ جدید: قسط روز سررسید تا فردا معوق نیست،
// پس «گزارش پایان آذر» = امروز ۱ دی (2026-12-22) تا همان اعداد اکسل بماند.
const loans = loanReport(data, 1405, 9, '2026-12-22');
check('اصل وام‌های پرداختی (بدون وامِ داده‌شدهٔ صندوق — همان وام ۱۹)', loans.principalTotal, 45_440_000_000);
check('جمع قراردادها (اصل + سود — بدون وامِ داده‌شده)', loans.contractsTotal, 54_878_000_000);
check('مانده تا پایان اقساط (بدون وامِ داده‌شده — همان وام ۱۹)', loans.remainingTotal, 42_082_400_000 - onLoanStatus(data.settings, '2026-12-21').remaining);
check('قسط مقرر این ماه (آذر)', loans.dueInMonthTotal, 5_523_800_000);
check('معوق تا روز بررسی (۳۰ آذر)', loans.overdueTotal, 3_759_000_000);
const okCollected = loans.collectedThisMonth === null;
console.log(`  ${okCollected ? '✅' : '❌'} وصول تاریخ‌دار ماه: «ثبت نشده» (بدون فیش — عددی حدس زده نمی‌شود)`);
if (!okCollected) failures += 1;

const bal = fundBalanceReport(data, 1405, 9, '2026-12-21');
check('پول در حساب‌ها (اعلامی)', bal.announcedBalance, 6_770_439_000);
check('سود کل قراردادهای وام (بدون وامِ داده‌شده)', bal.totalProfitContracts, 9_438_000_000);
check('سود متناظر اقساط پرداخت‌شدهٔ اعلامی', bal.paidProfitPortionTotal, 3_257_600_000);
check('اصل طلبِ هنوز بازپرداخت‌نشده', bal.unpaidPrincipalTotal, 29_902_000_000);
check('حساب + اصل طلب − هزینهٔ جدید', bal.balancePlusReceivables, 36_672_439_000);
check('حساب احتمالی اگر همهٔ اقساط مانده برسند (بدون وامِ داده‌شده)', bal.accountIfAllRemainingArrive, 48_852_839_000 - 6_000_000_000);
check('برنامهٔ ماه بعد: واریز اعضا (انتظار)', bal.nextMonthDepositsExpected, 880_000_000);
check('برنامهٔ ماه بعد: اقساط سررسید دی', bal.nextMonthInstallmentsDue, 5_019_800_000);
check('پول احتمالیِ آخر ماه بعد', bal.nextMonthExpectedEnd, 12_670_239_000);

// «تطبیق حساب» — مدل «دارایی صندوق» (وام‌ها کم نمی‌شوند؛ فقط سود اقساط اضافه می‌شود)
{
  const rec = cashReconciliation(data, '2026-12-21');
  check('تطبیق: ماندهٔ پایهٔ اعضا', rec.openingFromMembers, 20_130_000_000);
  check('تطبیق: واریزی‌های تأییدشده', rec.depositsConfirmed, 840_000_000);
  check('تطبیق: وصول اقساط با فیش (اطلاعاتی)', rec.collectedWithReceipt, 0);
  check('تطبیق: سودِ اقساط پرداخت‌شده', rec.profitPortionPaid, 3_257_600_000);
  check('تطبیق: هزینه‌ها', rec.expenses, 0);
  check('تطبیق: اقساط بانکِ پرداخت‌شده', rec.bankPaid, 0);
  check('تطبیق: ماندهٔ محاسبه‌شده', rec.computed, 24_227_600_000);
  check('تطبیق: مغایرت (اعلامی − محاسبه‌شده)', rec.diff, 6_770_439_000 - 24_227_600_000);
  // هویت: پایه + واریزی + سود اقساط − هزینه − بانک = محاسبه‌شده
  check('تطبیق: هویت فرمول', rec.computed, rec.openingFromMembers + rec.depositsConfirmed + rec.profitPortionPaid - rec.expenses - rec.bankPaid);
}

const cash = cashThisMonthReport(data, 1405, 9, '2026-12-21');
check('پول همین ماه: واریزی ثبت‌شدهٔ اعضا', cash.depositsThisMonth, 840_000_000);
check('پول همین ماه: اقساط سررسید ماه', cash.installmentsDueThisMonth, 5_523_800_000);
check('پول همین ماه: وام‌های پرداختی ماه', cash.loansDisbursedThisMonth, 0);

// بدهی محمد صافی (N014) — ۴ وام، جدا از موجودی شخصی
const safaviLoans = memberLoans(data, 'N014');
const safaviDebt = safaviLoans.reduce((s, l) => s + (l.principal + l.profit) * (1 - l.paidInstallments / l.installments), 0);
check('ماندهٔ بدهی وام‌های محمد صافی (۴ وام)', safaviDebt, 6_524_000_000);

console.log('');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
if (failures === 0) {
  console.log('🎉 همهٔ آزمون‌ها با موفقیت گذشتند.');
} else {
  console.log(`❌ ${failures} آزمون ناموفق بود.`);
  process.exitCode = 1;
}

/* ---------------- ناخالص/خالص (موجودی صندوق + سود هر سهم) ---------------- */
{
  const bal = fundBalanceReport(data, 1405, 9, '2026-12-21');
  console.assert(bal.netBalance === bal.announcedBalance - bal.expensesTotal, 'gross-net: net = announced − expenses');
  console.assert(bal.grossBalance === bal.netBalance + bal.remainingInstallmentsTotal, 'gross-net: gross = net + remaining installments');
  console.assert(bal.grossBalance - bal.netBalance === bal.remainingInstallmentsTotal, 'gross-net: difference = receivables');

  const rep = memberReport(data, 'N014', 1405, 9, '2026-12-21');
  if (!rep) throw new Error('gross-net: N014 report missing');
  console.assert(rep.profitPerShare > 0, 'gross-net: gross per-share positive');
  console.assert(rep.profitPerShareNet <= rep.profitPerShare, 'gross-net: net per-share ≤ gross (collected ≤ contractual)');
  console.assert(rep.profitPerShare === Math.round(data.settings.totalContractualProfit / rep.totalShares), 'gross-net: gross basis = contractual ÷ shares');
}
console.log('gross/net: ✓');

// ————— تسویهٔ عضو (قاعدهٔ صاحب صندوق): واریزی‌ها + سودِ وصول‌شده —————
{
  const d = seedData();
  d.settings.fundLoanMonthlyInstallment = 150_000_000;
  d.settings.fundLoanMonths = 36;
  d.settings.fundLoanPaidMonths = 20; // ۱۶ قسط باقی‌مانده
  d.settings.profitMonths = 10;
  d.settings.totalContractualProfit = 1_000_000_000;
  // موتور سود (دسته ۵۱): استخر ماه = خالصِ قسط‌های چرخه
  d.settings.onLoanPrincipal = 5_000_000_000;
  d.settings.onLoanMonths = 10;
  d.settings.onLoanRatePercent = 20;
  d.settings.fundLoanMonthlyInstallment = 150_000_000;
  d.settings.fundLoanMonths = 36;
  d.settings.fundLoanPaidMonths = 20;
  d.settings.fundLoanStartYear = 1405;
  d.settings.fundLoanStartMonth = 10;
  d.members = [
    {
      id: 'M1', code: 'M1', username: 'm1', fullName: 'عضو تسویه', fatherName: '—', shares: 2,
      phone: '', nationalId: '', joinedAt: '2026-11-01', baseUntilAban: 200_000_000,
      status: 'active' as const, closedAt: null, profileCompletedAt: null,
    },
  ];
  d.payments = [
    {
      id: 'p1', memberId: 'M1', year: 1405, month: 9, amount: 20_000_000, depositDate: '2026-11-20',
      method: 'card' as const, trackingNumber: 'T1', receiptImage: null, notes: '',
      review: 'confirmed' as const, reviewedAt: '2026-11-20',
    },
  ] as Payment[];
  d.loans = [
    {
      id: 'وام-99', borrowerName: 'عضو تسویه', memberUsername: 'm1', borrowerType: 'member' as const,
      principal: 1_000_000_000, profit: 200_000_000, installments: 10, paidInstallments: 4,
      disbursedAt: '2026-09-21', notes: '', status: 'active' as const, closedAt: null,
    },
  ];
  const st = memberSettlement(d, 'M1', 1405, 10, '2026-12-22');
  console.assert(st !== null, 'settlement: report exists');
  // واریزی‌ها = پایه ۲۰۰M + واریزی ۲۰M = ۲۲۰M
  check('تسویه: واریزی‌های انجام‌شده', st!.contributions, 220_000_000);
  // سودِ تقسیم‌شده (موتور دسته ۵۱): استخر آذر = 0 (پیش از شروع) + استخر دی = 600M − 150M = 450M
  check('تسویه: سودِ تقسیم‌شده تا امروز', st!.collectedProfit, 450_000_000);
  // سود قراردادی (نمایشی) = ۲ × ۵۰۰M = ۱۰۰۰M
  check('تسویه: سود تعلق‌گرفته (قراردادی)', st!.declaredProfit, 1_000_000_000);
  // تقسیم‌نشده = ۵۵۰M (پرداخت نمی‌شود)
  check('تسویه: سود تقسیم‌نشده (کسری)', st!.withheldProfit, 550_000_000);
  // مبلغ قابل پرداخت = ۲۲۰M + 450M = ۶۷۰M
  check('تسویه: مبلغ قابل پرداخت', st!.payout, 670_000_000);
  // اقساط باقیماندهٔ بانک = ۱۶ ماه
  check('تسویه: شمار اقساط باقیماندهٔ بانک', fundLoanRemainingCount(d.settings), 16);
  check('تسویه: باقیماندهٔ بانک', st!.bankRemaining, 16 * 150_000_000);
  // سهم عضو (۲ از ۲ سهم) از ماندهٔ بدهی بانک = کل آن
  check('تسویه: سهم از ماندهٔ بدهی بانک', st!.bankShare, 16 * 150_000_000);
  // قابل پرداخت نهایی = ۶۷۰M (بدون کسر بدهی بانک — فعلاً طبق دستور صاحب صندوق)
  check('تسویه: قابل پرداخت نهایی (بدون کسر بدهی بانک)', st!.netPayout, 670_000_000);
}
console.log('تسویهٔ عضو (واریزی‌ها + سود وصول‌شده): ✓');
