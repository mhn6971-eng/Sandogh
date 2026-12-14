/**
 * آزمون‌های جامع (QA): پشتیبان/بازیابی با فیلدهای جدید، رمزها، و لبه‌های محاسباتی.
 * اجرا: npx tsx tests/qa.test.ts
 */

import { effectivePaidInstallments, installmentSchedule, loanPenalty } from '../src/shared/domain/calc';
import { seedAccounts, seedData } from '../src/shared/domain/seed';
import { sanitizeAppData } from '../src/shared/domain/storage';
import type { InstallmentReceipt, Loan, UserMessage } from '../src/shared/domain/types';
import { hashPassword, isValidPassword } from '../src/shared/utils/password';

let failures = 0;
function check(name: string, ok: boolean): void {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✅' : '❌'} ${name}`);
}

// ————— رمز عبور —————
{
  check('رمز ۶ رقمی معتبر', isValidPassword('123456'));
  check('رمز ۴ رقمی نامعتبر (قانون جدید ۶ تا ۸)', !isValidPassword('1234'));
  check('رمز ۸ رقمی معتبر', isValidPassword('12345678'));
  check('رمز ۳ رقمی نامعتبر', !isValidPassword('123'));
  check('رمز ۹ رقمی نامعتبر', !isValidPassword('123456789'));
  check('رمز با حرف نامعتبر', !isValidPassword('12ab'));
  check('رمز خالی نامعتبر', !isValidPassword(''));
  check('هش قطعی (ورودی یکسان → هش یکسان)', hashPassword('1234') === hashPassword('1234'));
  check('هش‌ها متفاوت‌اند', hashPassword('1234') !== hashPassword('1235'));
  check('هش متن ساده نیست', hashPassword('5597') !== '5597');
}

// ————— حساب‌های کاربری —————
{
  const data = seedData();
  const admins = data.accounts.filter((a) => a.role === 'accountant');
  const managers = data.accounts.filter((a) => a.role === 'manager');
  const members = data.accounts.filter((a) => a.role === 'member');
  check('یک حسابدار Admin', admins.length === 1 && admins[0].username === 'Admin');
  check('دو مدیر modir1/modir2', managers.length === 2 && managers.every((a) => a.mustChangePassword));
  check('حساب هر عضو = کد عضو', members.length === data.members.length && members.every((a) => a.memberId));
  check('رمز اولیهٔ اعضا ۱۲۳۴ (هش‌شده)', members.every((a) => a.passwordHash === hashPassword('1234')));
  check('Admin رمز ۵۵۹۷ و بدون تغییر اجباری', admins[0].passwordHash === hashPassword('5597') && !admins[0].mustChangePassword);
  check('seedAccounts مستقل هم کار می‌کند', seedAccounts(data.members).length === data.members.length + 3);
}

// ————— پشتیبان/بازیابی با فیلدهای جدید (round-trip) —————
{
  const data = seedData();
  const msg: UserMessage = {
    id: 'msg-1',
    fromUsername: 'Admin',
    fromRole: 'accountant',
    fromMemberId: null,
    fromName: 'حسابدار',
    to: 'member',
    toMemberId: null,
    kind: 'other',
    body: 'جلسهٔ صندوق پنجشنبه',
    createdAt: '2026-12-06T10:00:00.000Z',
    readBy: ['N001'],
    reply: null,
  };
  const rich = {
    ...data,
    messages: [msg],
    loanRequests: [
      { id: 'req-1', memberId: 'N002', memberName: 'x', amount: 100_000_000, installments: 12, purpose: 'درمان', createdAt: '2026-12-06T10:00:00.000Z', status: 'rejected' as const, reason: 'امکان‌پذیر نیست' },
    ],
    settings: { ...data.settings, profitMonths: 24, latePenaltyRialPerMonth: 2_500_000 },
  };
  const json = JSON.stringify(rich);
  const back = sanitizeAppData(JSON.parse(json));
  check('بازیابی: کل اطلاعات سالم', back !== null);
  if (back) {
    check('بازیابی: پیام با readBy', back.messages.length === 1 && back.messages[0].readBy.join(',') === 'N001');
    check('بازیابی: پیام همگانی به اعضا', back.messages[0].to === 'member' && back.messages[0].toMemberId === null);
    check('بازیابی: درخواست ردشده با دلیل', back.loanRequests.length === 1 && back.loanRequests[0].reason === 'امکان‌پذیر نیست' && back.loanRequests[0].status === 'rejected');
    check('بازیابی: profitMonths و latePenaltyRialPerMonth', back.settings.profitMonths === 24 && back.settings.latePenaltyRialPerMonth === 2_500_000);
    check('بازیابی: حساب‌ها', back.accounts.length === rich.accounts.length);
    // سازگاری با نسخه‌های قدیمی: read بدون readBy → همه‌خوانده
    const old = JSON.parse(json);
    old.messages[0] = { ...old.messages[0] };
    delete old.messages[0].readBy;
    old.messages[0].read = true;
    const backOld = sanitizeAppData(old)!;
    check('سازگاری: پیام قدیمی read=true → readBy=*', backOld.messages[0].readBy.includes('*'));
  }
}

// ————— لبه‌های محاسباتی وام —————
{
  const loan: Loan = {
    id: 'وام-E',
    borrowerName: 'تست',
    memberUsername: 'N001',
    borrowerType: 'member',
    principal: 40_000_000,
    profit: 0,
    installments: 2,
    disbursedAt: '2026-10-21', // سررسیدها ۱۴۰۵/۰۸/۳۰ و ۱۴۰۵/۰۹/۳۰
    paidInstallments: 0,
    notes: '',
  };
  // رسیدهای بیش از حد → بیش از تعداد اقساط شمرده نمی‌شود
  const receipts: InstallmentReceipt[] = [
    { id: 'r1', loanId: 'وام-E', date: '2026-12-01', amount: 100_000_000, trackingNumber: null, notes: '' },
  ];
  check('سقف اقساط پوشش‌داده‌شده', effectivePaidInstallments(loan, receipts) === 2);
  // بدون تاریخ واریز → جدول اقساط خالی ولی کرش نمی‌کند
  const noDate: Loan = { ...loan, disbursedAt: null };
  check('بدون تاریخ واریز → جدول خالی', installmentSchedule(noDate).length === 0);
  check('بدون تاریخ → جریمه صفر', loanPenalty(noDate, 5, '2026-12-22') === 0);
  // اقساط آینده جریمه نمی‌شوند
  check('اقساط آینده بدون جریمه', loanPenalty(loan, 5, '2026-10-01') === 0);
}

console.log('━━━━━━━━━━━━━━━━━━━━');
if (failures === 0) {
  console.log('🎉 آزمون جامع (QA) سبز است.');
} else {
  console.log(`❌ ${failures} آزمون ناموفق.`);
  process.exitCode = 1;
}
