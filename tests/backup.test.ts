/**
 * آزمون پشتیبان‌گیری/بازیابی — رفت‌وبرگشت کامل داده‌ها بدون تغییر.
 * اجرا: npx tsx tests/backup.test.ts
 */

import { backupFilename, buildBackupJson, parseBackup } from '../src/shared/utils/backup';
import { baleSendOutcome } from '../src/shared/utils/bale';
import { seedData } from './fixtures/demo-seed';
import { sanitizeAppData } from '../src/shared/domain/storage';

let failures = 0;

function checkStr(name: string, actual: string, expected: string): void {
  const ok = actual === expected;
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✅' : '❌'} ${name}`);
}

function checkBool(name: string, ok: boolean): void {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✅' : '❌'} ${name}`);
}

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('آزمون پشتیبان‌گیری (JSON) — رفت‌وبرگشت بدون تغییر');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

const data = seedData();
// فیلدهای جدید (توضیحات، بله، پیام‌ها) تا رفت‌وبرگشت واقعاً سنجیده شود
data.payments[0].notes = 'کارت به کارت — تست';
data.settings.baleBotToken = 'TOKEN-TEST';
data.settings.baleChannelId = '@fund-test';
data.notifications.push({
  id: 'notif-test',
  kind: 'receipt',
  paymentId: data.payments[0].id,
  memberId: data.payments[0].memberId,
  memberName: 'تست',
  amount: 123,
  year: 1405,
  month: 9,
  notes: 'یادداشت تست',
  receiptImage: null,
  createdAt: '2026-12-06T10:00:00.000Z',
  read: false,
});
const json = buildBackupJson(data);
const parsed = parseBackup(json);
checkBool('فایل پشتیبان معتبر است', parsed.ok);
if (parsed.ok) {
  checkStr('تعداد اعضا حفظ می‌شود', String(parsed.data.members.length), String(data.members.length));
  checkStr('تعداد واریزها حفظ می‌شود', String(parsed.data.payments.length), String(data.payments.length));
  checkStr('تعداد وام‌ها حفظ می‌شود', String(parsed.data.loans.length), String(data.loans.length));
  checkBool('مبلغ‌ها بدون تغییر', parsed.data.settings.announcedAccountBalance === data.settings.announcedAccountBalance);
  checkBool('نام کاربری‌ها (کد) حفظ می‌شود', parsed.data.members.every((m, i) => m.code === data.members[i].code));
  checkStr('توضیحات واریز حفظ می‌شود', parsed.data.payments[0].notes, 'کارت به کارت — تست');
  checkStr('توکن بله حفظ می‌شود', parsed.data.settings.baleBotToken, 'TOKEN-TEST');
  checkStr('کانال بله حفظ می‌شود', parsed.data.settings.baleChannelId, '@fund-test');
  checkStr('تعداد پیام‌ها حفظ می‌شود', String(parsed.data.notifications.length), '1');
  checkStr('متن پیام حفظ می‌شود', parsed.data.notifications[0].notes, 'یادداشت تست');
  checkBool('پیام خوانده‌نشده می‌ماند', parsed.data.notifications[0].read === false);
  // رفت‌وبرگشت دوم: پایداری
  const again = parseBackup(buildBackupJson(parsed.data));
  checkBool('رفت‌وبرگشت دوم هم سالم است', again.ok);
}

// حساب بانک می‌تواند منفی باشد و با ذخیره/بازیابی صفر نشود
const overdrawn = parseBackup(buildBackupJson({ ...data, settings: { ...data.settings, announcedAccountBalance: -2_120_610_000 } }));
checkBool('ماندهٔ منفی بانک حفظ می‌شود', overdrawn.ok && overdrawn.data.settings.announcedAccountBalance === -2_120_610_000);

checkBool('فایل خراب رد می‌شود', !parseBackup('{not json').ok);
checkBool('فایل بیگانه رد می‌شود', !parseBackup(JSON.stringify({ app: 'other', version: 1, data: {} })).ok);
checkBool('نسخهٔ ناشناخته رد می‌شود', !parseBackup(JSON.stringify({ app: 'sandogh', version: 99, data: {} })).ok);
checkBool('دادهٔ ناقص رد می‌شود', !parseBackup(JSON.stringify({ app: 'sandogh', version: 1, data: { members: 'x' } })).ok);
checkStr('نام فایل پشتیبان', backupFilename().slice(0, 15), 'sandogh-backup-');

// ——— schema افزوده: syncedAt واریز (وضعیت ارسال به سرور) ———
{
  const d = seedData();
  d.payments = [
    {
      id: 'P1',
      memberId: 'N001',
      year: 1405,
      month: 9,
      amount: 1_000_000,
      depositDate: null,
      method: null,
      trackingNumber: null,
      receiptImage: null,
      notes: '',
      review: 'pending',
      reviewedAt: null,
      syncedAt: '2026-12-08T00:00:00.000Z',
    },
    {
      id: 'P2',
      memberId: 'N001',
      year: 1405,
      month: 10,
      amount: 2_000_000,
      depositDate: null,
      method: null,
      trackingNumber: null,
      receiptImage: null,
      notes: '',
      review: 'pending',
      reviewedAt: null,
    },
  ];
  const restored = parseBackup(buildBackupJson(d));
  checkBool('syncedAt در پشتیبان رفت‌وبرگشت حفظ می‌شود', restored.ok && restored.data.payments[0].syncedAt === '2026-12-08T00:00:00.000Z');
  const clean = sanitizeAppData(d);
  checkBool('syncedAt از sanitize عبور می‌کند و نبودش → null', clean !== null && clean.payments[0].syncedAt === '2026-12-08T00:00:00.000Z' && clean.payments[1].syncedAt === null);
}

// نتیجهٔ صادقانهٔ ارسال بله — «ناموفق» فقط وقتی قطعی باشد
{
  const ok = baleSendOutcome({ ok: true, confirmed: true });
  checkStr('بله: تأییدشده → ارسال شد ✓', ok.title, 'ارسال شد ✓');

  const beacon = baleSendOutcome({ ok: true, confirmed: false });
  checkStr('بله: بدون تأیید قطعی → ارسال شد', beacon.title, 'ارسال شد');

  const uncertain = baleSendOutcome({ ok: false, confirmed: false, uncertain: true, error: 'اینترنت' });
  checkBool('بله: نامشخص → هرگز «ناموفق» قطعی نیست', !uncertain.title.includes('ناموفق'));
  checkBool('بله: نامشخص → راهنمای بررسی کانال', uncertain.message.includes('بررسی'));

  const definite = baleSendOutcome({ ok: false, confirmed: true, error: 'توکن اشتباه' });
  checkStr('بله: خطای قطعی → ارسال ناموفق', definite.title, 'ارسال ناموفق');
}
console.log('نتیجهٔ صادقانهٔ ارسال بله: ✓');

console.log('');
if (failures === 0) {
  console.log('🎉 آزمون پشتیبان‌گیری سبز است.');
} else {
  console.log(`❌ ${failures} آزمون ناموفق بود.`);
  process.exitCode = 1;
}
