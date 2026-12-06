/**
 * آزمون پشتیبان‌گیری/بازیابی — رفت‌وبرگشت کامل داده‌ها بدون تغییر.
 * اجرا: npx tsx tests/backup.test.ts
 */

import { backupFilename, buildBackupJson, parseBackup } from '../src/shared/utils/backup';
import { seedData } from '../src/shared/domain/seed';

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

checkBool('فایل خراب رد می‌شود', !parseBackup('{not json').ok);
checkBool('فایل بیگانه رد می‌شود', !parseBackup(JSON.stringify({ app: 'other', version: 1, data: {} })).ok);
checkBool('نسخهٔ ناشناخته رد می‌شود', !parseBackup(JSON.stringify({ app: 'sandogh', version: 99, data: {} })).ok);
checkBool('دادهٔ ناقص رد می‌شود', !parseBackup(JSON.stringify({ app: 'sandogh', version: 1, data: { members: 'x' } })).ok);
checkStr('نام فایل پشتیبان', backupFilename().slice(0, 15), 'sandogh-backup-');

console.log('');
if (failures === 0) {
  console.log('🎉 آزمون پشتیبان‌گیری سبز است.');
} else {
  console.log(`❌ ${failures} آزمون ناموفق بود.`);
  process.exitCode = 1;
}
