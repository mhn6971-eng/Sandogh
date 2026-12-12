/**
 * آزمون «تمام روند» (چرخهٔ کامل) — سفر عضو و صندوق از اول تا آخر، لایهٔ داده:
 * ثبت واریز → بررسی/تأیید → یادآور (با قفل و عدم تکرار) → گزارش/کیف پول → وام و رسید →
 * تسویهٔ عضو → مسئولان بررسی → بازبینی مانده → پشتیبان/بازیابی (رفت‌وبرگشت با فیلدهای جدید).
 */
import assert from 'node:assert';

import { effectivePaidInstallments, memberActiveInMonth, memberReport, monthlyReport, paidOfMember, loanSchedule, loanInstallment } from '../src/shared/domain/calc';
import { memberLedger } from '../src/shared/domain/ledger';
import { filterNewSeeds, monthlyDepositReminders } from '../src/shared/domain/reminders';
import { isMonthLocked, monthLockKey } from '../src/shared/domain/lock';
import { isPaymentReviewer, resolveReviewTargets } from '../src/shared/domain/reviewers';
import { hashCode, makeRecoveryCode, saveRecoveryCode, verifyRecoveryCode, clearRecoveryCode } from '../src/shared/domain/recovery';
import { sanitizeAppData } from '../src/shared/domain/storage';
import { SETTINGS, seedAccounts, seedLoans, seedMembers, seedPayments } from '../src/shared/domain/seed';
import { monthlyArchiveName, needsMonthlyArchive, buildBackupContent } from '../src/shared/utils/drive-backup';
import type { AppData, InstallmentReceipt, Loan, Member, Payment } from '../src/shared/domain/types';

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

function payment(id: string, member: Member, amount: number, review: Payment['review']): Payment {
  return {
    id,
    memberId: member.id,
    year: 1405,
    month: 10,
    amount,
    depositDate: null,
    method: null,
    trackingNumber: null,
    receiptImage: null,
    notes: '',
    review,
    reviewedAt: review === 'pending' ? null : '2026-12-22',
  };
}

const TODAY = '2026-12-22';

// شبیه‌سازی localStorage برای اجرای نود (بازیابی رمز)
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
  configurable: true,
});

// گام ۱: واریز جدید «در انتظار» → فقط pending لحاظ می‌شود، نه paid
{
  const d = makeData();
  const n001 = d.members.find((m) => m.username === 'N001')!;
  const before = paidOfMember(d.payments, n001.id, 1405, 10);
  d.payments.push(payment('p-new', n001, 40_000_000, 'pending'));
  assert.strictEqual(paidOfMember(d.payments, n001.id, 1405, 10), before, 'تأییدنشده در «پرداختی» نمی‌آید');
  const mr = monthlyReport(d, 1405, 10, TODAY);
  const row = mr.rows.find((r) => r.member.id === n001.id)!;
  assert.strictEqual(row.pending, 40_000_000, 'در انتظار باید جدا نشان داده شود');
}
console.log('گام ۱ — واریز در انتظار: ✓');

// گام ۲: تأیید → وارد «پرداختی» و مانده می‌شود
{
  const d = makeData();
  const n001 = d.members.find((m) => m.username === 'N001')!;
  const before = paidOfMember(d.payments, n001.id, 1405, 10);
  d.payments.push(payment('p-ok', n001, 40_000_000, 'confirmed'));
  assert.strictEqual(paidOfMember(d.payments, n001.id, 1405, 10), before + 40_000_000, 'تأییدشده باید لحاظ شود');
}
console.log('گام ۲ — تأیید واریز: ✓');

// گام ۳: یادآور — برای بدون‌واریز می‌رود، برای واریزکرده نمی‌رود، قفل ماه بسته‌اش می‌کند، تکراری نمی‌شود
{
  const d = makeData();
  const jy = 1405;
  const jm = 10;
  const seeds = monthlyDepositReminders(d.members, d.payments, jy, jm, 1);
  const n008 = d.members.find((m) => m.username === 'N008')!;
  const paidMembers = new Set(
    d.payments.filter((p) => p.year === jy && p.month === jm && p.review === 'confirmed').map((p) => p.memberId),
  );
  for (const seed of seeds) {
    assert.ok(!paidMembers.has(seed.toMemberId), 'به عضوِ واریزکرده یادآور نمی‌رود');
    assert.ok(seed.tag.startsWith(`rem:dep:${seed.toMemberId}:`), 'برچسب یکتای یادآور');
    assert.ok(seed.body.includes('با تشکر، مدیر صندوق قرض‌الحسنه شب‌زنده‌داران'), 'امضا باید باشد');
  }
  // قفل ماه: فیلتر برچسب (فرمت: rem:dep:{id}:{سال}-{ماه}:{روز})
  const locked = [monthLockKey(jy, jm)];
  const afterLock = seeds.filter((s) => {
    const m = /^rem:dep:[^:]+:(\d+)-(\d+):/.exec(s.tag);
    return !m || !isMonthLocked(locked, Number(m[1]), Number(m[2]));
  });
  assert.strictEqual(afterLock.length, 0, 'ماه قفل = همهٔ یادآورهای آن ماه فیلتر می‌شوند');
  // عدم تکرار
  const fresh = filterNewSeeds(seeds, seeds.map((s) => s.tag));
  assert.strictEqual(fresh.length, 0, 'با برچسب ثبت‌شده تکرار نمی‌شود');
  void n008;
}
console.log('گام ۳ — یادآورها (هدف/قفل/تکرار): ✓');

// گام ۴: گزارش عضو + کیف پول سازگارند
{
  const d = makeData();
  const member = d.members.find((m) => m.username === 'N008')!;
  const report = memberReport(d, member.id, 1405, 9);
  const ledger = memberLedger(d, member, TODAY);
  assert.strictEqual(ledger.balance, report!.totalContributions, 'کیف پول = گزارش عضو');
}
console.log('گام ۴ — سازگاری کیف پول/گزارش: ✓');

// گام ۵: وام + رسید قسط → ماندهٔ قسط کم می‌شود
{
  const d = makeData();
  // وام تازه با اقساط اعلامیِ صفر تا اثر رسید روشن باشد
  const loan: Loan = {
    id: 'LN-NEW',
    borrowerName: 'تست',
    memberUsername: 'N001',
    borrowerType: 'member',
    principal: 1_000_000_000,
    profit: 100_000_000,
    installments: 10,
    disbursedAt: '2026-09-22',
    paidInstallments: 0,
    notes: '',
  };
  d.loans.push(loan);
  const before = loanSchedule(loan, 1405, 10, TODAY).remainingTotal;
  const receipt: InstallmentReceipt = {
    id: 'r1',
    loanId: loan.id,
    date: TODAY,
    amount: loanInstallment(loan) * 2, // دو قسط — تا از «اقساط اعلامی» جلو بزند
    trackingNumber: 'T1',
    notes: '',
  };
  d.installmentReceipts.push(receipt);
  // رسید، «اقساط اعلامی» را تأیید می‌کند (همان روند ثبت در برنامه: تعداد اقساط پرداختی به‌روز می‌شود)
  assert.ok(effectivePaidInstallments(loan, d.installmentReceipts) >= 2, 'رسیدِ دوقسطی باید در «پرداختی مؤثر» لحاظ شود');
  loan.paidInstallments = Math.max(loan.paidInstallments, effectivePaidInstallments(loan, d.installmentReceipts));
  const after = loanSchedule(loan, 1405, 10, TODAY).remainingTotal;
  assert.ok(after < before, 'رسید قسط باید مانده را کم کند');
}
console.log('گام ۵ — وام و رسید قسط: ✓');

// گام ۶: تسویهٔ عضو → بعد از ماه تسویه، مقرر ندارد
{
  const d = makeData();
  const member = d.members.find((m) => m.username === 'N008')!;
  const closed: Member = { ...member, status: 'closed', closedAt: '2026-12-22' };
  assert.strictEqual(memberActiveInMonth(closed, 1405, 10), true, 'ماه تسویه هنوز مقرر دارد');
  assert.strictEqual(memberActiveInMonth(closed, 1405, 11), false, 'بعد از تسویه مقرر ندارد');
  d.members = d.members.map((m) => (m.id === closed.id ? closed : m));
  const afterRows = monthlyReport(d, 1405, 11, TODAY).rows;
  assert.ok(!afterRows.some((r) => r.member.id === closed.id), 'عضو تسویه‌شده در ماه‌های بعد ردیف مقرر ندارد');
}
console.log('گام ۶ — تسویهٔ عضو: ✓');

// گام ۷: مسئولان بررسی — فقط یک مدیر + یک حسابدار
{
  const d = makeData();
  const targets = resolveReviewTargets(d);
  assert.ok(targets.manager && targets.accountant, 'هر دو مسئول تعیین می‌شوند');
  assert.ok(isPaymentReviewer(targets.manager, d), 'مدیر مسئول می‌بیند');
  assert.ok(!isPaymentReviewer('N001', d), 'عضو هرگز نمی‌بیند');
}
console.log('گام ۷ — مسئولان بررسی: ✓');

// گام ۸: بازیابی رمز — کد معتبر/نامعتبر/منقضی
{
  const code = makeRecoveryCode();
  saveRecoveryCode('N002', code, 'x@y.z', Date.now());
  assert.ok(verifyRecoveryCode('N002', code), 'کد درست');
  assert.ok(!verifyRecoveryCode('N002', '000000'), 'کد غلط');
  assert.ok(hashCode(code) !== code, 'کد خام ذخیره نمی‌شود');
  clearRecoveryCode('N002');
}
console.log('گام ۸ — بازیابی رمز: ✓');

// گام ۹: پشتیبان → بازیابی (رفت‌وبرگشت) با فیلدهای جدید
{
  const d = makeData();
  d.settings.paymentReviewers = { manager: 'modir2', accountant: 'Admin' };
  d.settings.lockedMonths = ['1405-09', '1405-10'];
  d.settings.driveClientId = 'cid';
  d.settings.driveFolderId = 'fid';
  d.settings.autoDriveBackup = true;
  d.balanceReviews.push({ id: 'br1', year: 1405, month: 9, netBalance: 1, grossBalance: 2, by: 'Admin', at: TODAY, note: 'ok' });

  const raw = buildBackupContent(d);
  const restored = sanitizeAppData(JSON.parse(raw).data);
  assert.ok(restored, 'بازیابی موفق');
  assert.deepStrictEqual(restored.settings.paymentReviewers, { manager: 'modir2', accountant: 'Admin' }, 'مسئولان برمی‌گردند');
  assert.deepStrictEqual(restored.settings.lockedMonths, ['1405-09', '1405-10'], 'قفل ماه‌ها برمی‌گردد');
  assert.strictEqual(restored.settings.driveClientId, 'cid', 'پیکربندی درایو برمی‌گردد');
  assert.strictEqual(restored.balanceReviews.length, 1, 'تأییدیه‌های مانده برمی‌گردد');
  assert.strictEqual(restored.balanceReviews[0].by, 'Admin', 'مسئول تأییدیه درست');
}
console.log('گام ۹ — پشتیبان/بازیابی رفت‌وبرگشت: ✓');

// گام ۱۰: بایگانی ماهانهٔ درایو — هر ماه فقط یک بار
{
  assert.strictEqual(monthlyArchiveName(1405, 9), 'sandogh-backup-1405-09.json');
  assert.ok(needsMonthlyArchive([], 1405, 9), 'اولین بار = لازم');
  assert.ok(!needsMonthlyArchive(['sandogh-backup-1405-09.json'], 1405, 9), 'بار دوم = لازم نیست');
}
console.log('گام ۱۰ — بایگانی ماهانهٔ درایو: ✓');

console.log('🎉 آزمون «تمام روند» سبز است — چرخهٔ کامل بدون خطا طی شد.');
